import api, { route } from '@forge/api';

// Every check returns one of three honest results.
export const BREACH = 'breach';
export const CLEAR = 'clear';
export const COULDNT_CHECK = 'couldnt_check';
// Day 1 spike checks don't judge rules yet; they just report what came back.
export const OK = 'ok';

const result = (status, label, detail, raw) => ({ status, label, detail, raw });

// Teamwork Graph calls can come back "successful" with errors inside, or with
// empty rows when a scope is missing. Only call it a success when there is data
// and no errors.
async function graph(query, variables) {
  const res = await api.asUser().requestTeamworkGraph(query, variables);
  const json = await res.json();
  if (!res.ok || json.errors?.length) {
    return { ok: false, json, reason: json.errors?.[0]?.message ?? `HTTP ${res.status}` };
  }
  if (!json.data) return { ok: false, json, reason: 'No data in response' };
  return { ok: true, json };
}

async function getCloudId(contextCloudId) {
  if (contextCloudId) return contextCloudId;
  const res = await api.asUser().requestJira(route`/_edge/tenant_info`);
  const json = await res.json();
  return json.cloudId;
}

// Check 1: can we talk to Teamwork Graph at all?
export async function checkGraphConnection() {
  try {
    const r = await graph(`query papertrail_echo { echo(myString: "paper trail") }`);
    return r.ok
      ? result(OK, 'Teamwork Graph connection', 'Connected.', r.json)
      : result(COULDNT_CHECK, 'Teamwork Graph connection', r.reason, r.json);
  } catch (e) {
    return result(COULDNT_CHECK, 'Teamwork Graph connection', String(e));
  }
}

// Check 2: the ticket itself, straight from Jira (works on every site).
export async function getTicket(ticketKey) {
  const res = await api.asUser().requestJira(
    route`/rest/api/3/issue/${ticketKey}?fields=summary,reporter,status,created`
  );
  if (!res.ok) return { ok: false, reason: `Jira returned ${res.status}` };
  return { ok: true, issue: await res.json() };
}

// Check 3: who moved the ticket into an "approved" status, from its history.
export async function checkApprovalHistory(ticketKey, issue) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${ticketKey}/changelog?maxResults=100`);
  if (!res.ok) {
    return result(COULDNT_CHECK, 'Approval history', `Couldn't read change history (Jira returned ${res.status}).`);
  }
  const json = await res.json();
  const approvals = [];
  for (const entry of json.values ?? []) {
    for (const item of entry.items ?? []) {
      if (item.field === 'status' && /approv/i.test(item.toString ?? '')) {
        approvals.push({ by: entry.author?.displayName, byId: entry.author?.accountId, at: entry.created, to: item.toString });
      }
    }
  }
  if (approvals.length === 0) {
    return result(CLEAR, 'Approval history', 'This ticket has never been moved to an approved status.', approvals);
  }
  const reporterId = issue.fields?.reporter?.accountId;
  const selfApproved = approvals.filter((a) => a.byId && a.byId === reporterId);
  if (selfApproved.length) {
    return result(
      BREACH,
      'No self-approval',
      `${selfApproved[0].by} raised this ticket and also moved it to "${selfApproved[0].to}".`,
      approvals
    );
  }
  return result(CLEAR, 'No self-approval', `Approved by ${approvals.map((a) => a.by).join(', ')}, not the person who raised it.`, approvals);
}

// Check 4 (Day 1 question): can we follow the ticket to its linked code changes?
export async function checkLinkedPullRequests(issue, cloudId) {
  const ari = `ari:cloud:jira:${cloudId}:issue/${issue.id}`;
  const query = `
    query papertrail_ticketPullRequests($id: ID!) {
      jiraWorkItemLinkedExternalPullRequests(id: $id, first: 25) {
        edges { node { __typename ... on ExternalPullRequest { id displayId displayName lastUpdatedAt } } }
        pageInfo { hasNextPage endCursor }
      }
    }`;
  try {
    const r = await graph(query, { id: ari });
    if (!r.ok) return result(COULDNT_CHECK, 'Linked code changes', r.reason, r.json);
    const edges = r.json.data.jiraWorkItemLinkedExternalPullRequests?.edges ?? [];
    // Empty can mean "none linked" OR "scope missing". Say so honestly.
    if (edges.length === 0) {
      return result(
        COULDNT_CHECK,
        'Linked code changes',
        'No linked code changes came back. Either none are linked, or the site has no repo connected or the app is missing a permission.',
        r.json
      );
    }
    return result(OK, 'Linked code changes', `Found ${edges.length} linked code change(s).`, edges.map((e) => e.node));
  } catch (e) {
    return result(COULDNT_CHECK, 'Linked code changes', String(e));
  }
}

// Registered Persisted Cypher query owned by Paper Trail:
// MATCH (item:JiraWorkItem {ari: $id})
//   -[:jira_work_item_links_external_pull_request]->(pr:ExternalPullRequest)
//   -[:external_pull_request_has_external_commit]->(commit:ExternalCommit)
// RETURN pr, commit
export const ISSUE_PR_COMMITS_QUERY_KEY = '86169d2b-e59e-4610-aca6-bb151f40d829';

// Follow a Jira ticket -> linked PR -> commits in Teamwork Graph via Persisted Cypher.
export async function checkLinkedPrCommits(issue, cloudId) {
  const ari = `ari:cloud:jira:${cloudId}:issue/${issue.id}`;
  const query = `
    query papertrail_issuePrCommits($queryKey: String!, $queryParams: CypherRequestParams) {
      customQuery(queryKey: $queryKey, queryParams: $queryParams, first: 25) {
        edges {
          node {
            columns {
              key
              value {
                __typename
                ... on CypherQueryResultNode {
                  id
                  data {
                    __typename
                    ... on ExternalPullRequest {
                      id
                      displayId
                      displayName
                      url
                      status
                    }
                    ... on ExternalCommit {
                      id
                      displayId
                      hash
                      message
                      createdAt
                      url
                      author {
                        __typename
                        ... on ThirdPartyUser {
                          name
                          email
                          externalId
                        }
                        ... on AtlassianUser {
                          name
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }`;
  try {
    const r = await graph(query, {
      queryKey: ISSUE_PR_COMMITS_QUERY_KEY,
      queryParams: { id: ari },
    });
    if (!r.ok) return result(COULDNT_CHECK, 'Linked PR commits', r.reason, r.json);
    const edges = r.json.data.customQuery?.edges ?? [];
    const byKey = new Map();
    for (const edge of edges) {
      const cols = edge?.node?.columns ?? [];
      const pr = cols.find((c) => c.key === 'pr')?.value?.data ?? null;
      const commit = cols.find((c) => c.key === 'commit')?.value?.data ?? null;
      if (!commit) continue;
      const dedupeKey = commit.hash || commit.id || commit.displayId;
      if (!dedupeKey || byKey.has(dedupeKey)) continue;
      const authorLabel =
        commit.author?.name ||
        (commit.author?.email && commit.author.email !== 'noreply@github.com' ? commit.author.email : null) ||
        commit.author?.email ||
        commit.author?.externalId ||
        'Unknown author';
      byKey.set(dedupeKey, {
        id: commit.id ?? null,
        displayId: commit.displayId ?? (commit.hash ? commit.hash.slice(0, 7) : 'commit'),
        hash: commit.hash ?? null,
        message: String(commit.message ?? '').split('\n')[0].trim(),
        createdAt: commit.createdAt ?? null,
        url: commit.url ?? null,
        author: authorLabel,
        prDisplayId: pr?.displayId ?? null,
        prDisplayName: pr?.displayName ?? null,
        prUrl: pr?.url ?? null,
        prStatus: pr?.status ?? null,
      });
    }
    const commits = [...byKey.values()];
    if (commits.length === 0) {
      return result(
        COULDNT_CHECK,
        'Linked PR commits',
        'Teamwork Graph returned 0 commits for linked pull requests.',
        commits
      );
    }
    return result(OK, 'Linked PR commits', `Found ${commits.length} linked commit(s) across PRs.`, commits);
  } catch (e) {
    return result(COULDNT_CHECK, 'Linked PR commits', String(e));
  }
}

// Check 5 (Day 1 question): what does the graph know about the approver's code reviews?
// The docs don't list the role values, so this asks without a role filter and
// returns the raw shape so we can see what's there.
export async function checkApproverReviews(approverAccountId) {
  if (!approverAccountId) {
    return result(COULDNT_CHECK, "Approver's code reviews", 'No approver found on the ticket, so nothing to look up.');
  }
  const userAri = `ari:cloud:identity::user/${approverAccountId}`;
  const query = `
    query papertrail_userPullRequests($userId: ID!) {
      atlassianUserPullRequests(userId: $userId, first: 25) {
        edges { node { __typename ... on ExternalPullRequest { id displayId displayName } } }
        pageInfo { hasNextPage endCursor }
      }
    }`;
  try {
    const r = await graph(query, { userId: userAri });
    if (!r.ok) return result(COULDNT_CHECK, "Approver's code reviews", r.reason, r.json);
    const edges = r.json.data.atlassianUserPullRequests?.edges ?? [];
    return result(OK, "Approver's code reviews", `Graph returned ${edges.length} pull request(s) this person created or reviewed.`, r.json);
  } catch (e) {
    return result(COULDNT_CHECK, "Approver's code reviews", String(e));
  }
}

// Runs every Day 1 check for one ticket.
export async function runDayOneChecks(ticketKey, contextCloudId) {
  const checks = [await checkGraphConnection()];
  const ticket = await getTicket(ticketKey);
  if (!ticket.ok) {
    checks.push(result(COULDNT_CHECK, 'Read the ticket', ticket.reason));
    return { ticketKey, checks };
  }
  const { issue } = ticket;
  checks.push(result(OK, 'Read the ticket', `"${issue.fields.summary}", raised by ${issue.fields.reporter?.displayName ?? 'unknown'}.`));

  const approval = await checkApprovalHistory(ticketKey, issue);
  checks.push(approval);

  let cloudId;
  try {
    cloudId = await getCloudId(contextCloudId);
  } catch (e) {
    checks.push(result(COULDNT_CHECK, 'Find site ID', String(e)));
    return { ticketKey, checks };
  }
  checks.push(await checkLinkedPullRequests(issue, cloudId));

  const approverId = Array.isArray(approval.raw) ? approval.raw.at(-1)?.byId : undefined;
  checks.push(await checkApproverReviews(approverId));
  return { ticketKey, checks };
}
