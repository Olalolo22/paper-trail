import api, { route } from '@forge/api';
import {
  BREACH,
  CLEAR,
  COULDNT_CHECK,
  checkGraphConnection,
  checkLinkedPrCommits,
  checkLinkedPullRequests,
} from './checks';
import { loadPolicy } from './policy';

const DONE_STATUS_RE = /^(done|completed|resolved|closed)$/i;
const APPROVED_STATUS_RE = /approv/i;
const RISK_APPROVED_RE = /(approv|done|completed|resolved|closed)/i;
const MERGE_COMMIT_RE = /^merge\s+(pull\s+request|branch|remote-tracking\s+branch)\b/i;
const SAMPLE_LABEL = 'paper-trail-sample';
const RISK_LABEL = 'risk-review';
const REMEDIATION_LABEL = 'paper-trail-remediation';

// Recursively extract plain text from Jira Atlassian Document Format (ADF).
export function extractAdfText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return '\n';
  const children = Array.isArray(node.content) ? node.content.map(extractAdfText) : [];
  if (['paragraph', 'heading', 'listItem', 'tableRow', 'bulletList', 'orderedList'].includes(node.type)) {
    return children.join('') + '\n';
  }
  return children.join('');
}

// Parse dollar amount from text (prefers explicit "Amount: $..." line, falls back to first $ amount).
export function parseAmount(text) {
  const s = String(text ?? '');
  const explicit = s.match(/amount\s*:\s*\$\s*([\d,]+(?:\.\d+)?)\s*(k)?/i);
  const match = explicit ?? s.match(/\$\s*([\d,]+(?:\.\d+)?)\s*(k)?\b/i);
  if (!match) return null;
  const val = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(val)) return null;
  return match[2] ? val * 1000 : val;
}

// Parse visible Change Record fields from seeded sample tickets on single-user demo sites.
export function parseChangeRecord(text) {
  const s = String(text ?? '');
  const reqMatch = s.match(/requested\s+by\s*:\s*([^\n|]+)/i);
  const appMatch = s.match(/approvers?\s*:\s*([^\n|]+)/i);
  const dateMatch = s.match(/approved\s+at\s*:\s*([^\n|]+)/i);

  const requester = reqMatch ? reqMatch[1].trim() : null;
  let approvers = [];
  if (appMatch) {
    const raw = appMatch[1].trim();
    if (raw && !/^none$/i.test(raw)) {
      approvers = raw
        .split(/[,;&]+/)
        .map((name) => name.replace(/\(.*?\)/g, '').trim())
        .filter(Boolean);
    }
  }
  return {
    requester,
    approvers,
    approvedAt: dateMatch ? dateMatch[1].trim() : null,
  };
}

function normalizePerson(name) {
  return String(name ?? '').trim().toLowerCase();
}

function isRiskReviewIssue(issue) {
  const labels = issue.fields?.labels ?? [];
  const summary = issue.fields?.summary ?? '';
  return labels.includes(RISK_LABEL) || /^risk\s+review\b/i.test(summary);
}

function isRemediationIssue(issue) {
  const labels = issue.fields?.labels ?? [];
  return labels.includes(REMEDIATION_LABEL);
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current], current);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function getCloudId(contextCloudId) {
  if (contextCloudId) return contextCloudId;
  const res = await api.asUser().requestJira(route`/_edge/tenant_info`);
  const json = await res.json();
  return json.cloudId;
}

function toTime(value) {
  const t = Date.parse(value ?? '');
  return Number.isFinite(t) ? t : null;
}

function formatTime(value) {
  const t = toTime(value);
  return t === null ? 'unknown time' : new Date(t).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
}

function formatGap(ms) {
  const sec = Math.max(1, Math.round(ms / 1000));
  if (sec < 120) return `${sec} second${sec === 1 ? '' : 's'}`;
  const min = Math.round(sec / 60);
  if (min < 120) return `${min} minutes`;
  const hrs = Math.round(min / 60);
  if (hrs < 48) return `${hrs} hours`;
  return `${Math.round(hrs / 24)} days`;
}

// Read Jira changelog for one ticket to extract real status transitions to Approved/Done.
// Also records when the ticket was (most recently) marked Done, for the risk sign-off order check.
async function fetchApprovalsFromChangelog(issueKey) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/changelog?maxResults=100`);
  if (!res.ok) {
    return { ok: false, reason: `Jira returned ${res.status}`, approvals: [], doneAt: null };
  }
  const json = await res.json();
  const approvals = [];
  let doneAt = null;
  for (const entry of json.values ?? []) {
    for (const item of entry.items ?? []) {
      if (item.field !== 'status') continue;
      if (APPROVED_STATUS_RE.test(item.toString ?? '')) {
        approvals.push({
          by: entry.author?.displayName ?? 'Unknown',
          byId: entry.author?.accountId ?? null,
          at: entry.created ?? null,
          to: item.toString,
        });
      }
      if (DONE_STATUS_RE.test(item.toString ?? '')) {
        const t = toTime(entry.created);
        if (t !== null && (doneAt === null || t > toTime(doneAt))) doneAt = entry.created;
      }
    }
  }
  return { ok: true, approvals, doneAt };
}

// Read when a linked Risk Review was first moved into an approved/done status.
// Cached per audit so a Risk Review shared by several changes is only read once.
async function fetchRiskApprovalTime(riskKey, cache) {
  if (cache?.has(riskKey)) return cache.get(riskKey);
  const promise = (async () => {
    const res = await api.asUser().requestJira(route`/rest/api/3/issue/${riskKey}/changelog?maxResults=100`);
    if (!res.ok) return { ok: false, reason: `Jira returned ${res.status}`, approvedAt: null };
    const json = await res.json();
    let approvedAt = null;
    for (const entry of json.values ?? []) {
      for (const item of entry.items ?? []) {
        if (item.field === 'status' && RISK_APPROVED_RE.test(item.toString ?? '')) {
          const t = toTime(entry.created);
          if (t !== null && (approvedAt === null || t < toTime(approvedAt))) approvedAt = entry.created;
        }
      }
    }
    return { ok: true, approvedAt };
  })();
  cache?.set(riskKey, promise);
  return promise;
}

// Collect linked Risk Review issues and existing Paper Trail remediation tasks from issue.fields.issuelinks.
function inspectIssueLinks(issue, issuesByKey) {
  const riskReviews = [];
  const remediationTasks = [];

  for (const link of issue.fields?.issuelinks ?? []) {
    const linked = link.outwardIssue ?? link.inwardIssue;
    if (!linked?.key) continue;

    const full = issuesByKey.get(linked.key);
    const summary = full?.fields?.summary ?? linked.fields?.summary ?? '';
    const status = full?.fields?.status?.name ?? linked.fields?.status?.name ?? 'Unknown';
    const labels = full?.fields?.labels ?? [];

    if (labels.includes(REMEDIATION_LABEL) || /^\[paper trail\]/i.test(summary)) {
      remediationTasks.push({ key: linked.key, summary, status });
    } else if (labels.includes(RISK_LABEL) || /risk\s+review|risk\s+sign[- ]?off/i.test(summary)) {
      riskReviews.push({
        key: linked.key,
        summary,
        status,
        approved: RISK_APPROVED_RE.test(status),
      });
    }
  }
  return { riskReviews, remediationTasks };
}

// Evaluate one Jira payment change ticket against the active Confluence policy.
export async function evaluateTicket(
  issue,
  policy,
  { cloudId, issuesByKey = new Map(), includeGraph = true, riskCache = new Map() } = {}
) {
  const key = issue.key;
  const summary = issue.fields?.summary ?? '(No summary)';
  const statusName = issue.fields?.status?.name ?? 'Unknown';
  const labels = issue.fields?.labels ?? [];
  const isSample = labels.includes(SAMPLE_LABEL);
  const createdAt = issue.fields?.created ?? null;
  const descriptionText = extractAdfText(issue.fields?.description);
  const combinedText = `${summary}\n${descriptionText}`;
  const amount = parseAmount(combinedText);

  // 1. Read real Jira changelog + native reporter.
  const changelog = await fetchApprovalsFromChangelog(key);
  const nativeReporterName = issue.fields?.reporter?.displayName ?? 'Unknown';
  const nativeReporterId = issue.fields?.reporter?.accountId ?? null;
  const nativeApprovals = changelog.approvals ?? [];

  // Determine whether real multi-user Jira activity exists on this ticket.
  const distinctNativeAccountIds = new Set(
    [nativeReporterId, ...nativeApprovals.map((a) => a.byId)].filter(Boolean)
  );

  // Use native Jira reporter + changelog by default.
  // On single-user demo sites, seeded `paper-trail-sample` tickets carry a visible Change Record in
  // their Jira description so judges can test multi-person scenarios without creating fake Atlassian users.
  let requesterName = nativeReporterName;
  let requesterKey = nativeReporterId || normalizePerson(nativeReporterName);
  let approverEntries = nativeApprovals.map((a) => ({
    name: a.by,
    id: a.byId || normalizePerson(a.by),
    at: a.at,
    to: a.to,
  }));
  let identitySource = 'jira_changelog';

  if (isSample && distinctNativeAccountIds.size <= 1) {
    const record = parseChangeRecord(descriptionText);
    if (record.requester) {
      requesterName = record.requester;
      requesterKey = normalizePerson(record.requester);
      approverEntries = record.approvers.map((name) => ({
        name,
        id: normalizePerson(name),
        at: record.approvedAt ?? createdAt,
        to: statusName,
      }));
      identitySource = 'sample_change_record';
    }
  }

  // Deduplicate approvers to count distinct sign-offs.
  const distinctApproverMap = new Map();
  for (const a of approverEntries) {
    if (!distinctApproverMap.has(a.id)) distinctApproverMap.set(a.id, a);
  }
  const distinctApprovers = [...distinctApproverMap.values()];
  const approverNames = distinctApprovers.map((a) => a.name);
  const lastApprovedAt = approverEntries.at(-1)?.at ?? null;

  // 2. Inspect linked Risk Reviews & existing remediation tasks.
  const { riskReviews, remediationTasks } = inspectIssueLinks(issue, issuesByKey);

  // 3. Teamwork Graph layer: linked PRs + 2-hop PR -> Commit traversal (Persisted Cypher).
  let linkedPrs = [];
  let linkedCommits = [];
  let graphStatus = COULDNT_CHECK;
  let graphDetail = includeGraph
    ? 'Site cloud ID unavailable; skipped Teamwork Graph lookup.'
    : 'Teamwork Graph unavailable; skipped linked code check.';
  let commitGraphStatus = COULDNT_CHECK;
  let commitGraphDetail = 'No linked pull requests found to inspect commits.';
  if (includeGraph && cloudId) {
    const prCheck = await checkLinkedPullRequests(issue, cloudId);
    graphStatus = prCheck.status;
    graphDetail = prCheck.detail;
    if (Array.isArray(prCheck.raw)) {
      linkedPrs = prCheck.raw.map((pr) => ({
        id: pr.id,
        displayId: pr.displayId,
        displayName: pr.displayName,
        lastUpdatedAt: pr.lastUpdatedAt,
      }));
    }
    if (linkedPrs.length > 0) {
      const commitCheck = await checkLinkedPrCommits(issue, cloudId);
      commitGraphStatus = commitCheck.status;
      commitGraphDetail = commitCheck.detail;
      if (Array.isArray(commitCheck.raw)) {
        linkedCommits = commitCheck.raw;
      }
    }
  }

  // 4. Evaluate each enabled rule honestly: breach | clear | couldnt_check.
  const ruleResults = {};
  const rulesById = Object.fromEntries(policy.rules.map((r) => [r.id, r]));

  // Rule 1: No self-approval
  if (rulesById['no-self-approval']?.enabled) {
    if (!changelog.ok && identitySource === 'jira_changelog') {
      ruleResults['no-self-approval'] = {
        status: COULDNT_CHECK,
        detail: `Couldn't read Jira change history (${changelog.reason}).`,
      };
    } else if (approverEntries.length === 0) {
      ruleResults['no-self-approval'] = {
        status: CLEAR,
        detail: 'No approval recorded on this ticket yet.',
      };
    } else {
      const selfHit = approverEntries.find((a) => a.id === requesterKey);
      if (selfHit) {
        ruleResults['no-self-approval'] = {
          status: BREACH,
          detail: `${requesterName} raised this ticket and also approved it${selfHit.to ? ` ("${selfHit.to}")` : ''}.`,
        };
      } else {
        ruleResults['no-self-approval'] = {
          status: CLEAR,
          detail: `Approved by ${approverNames.join(', ')}, not ${requesterName}.`,
        };
      }
    }
  }

  // Rule 2: Big changes need two sign-offs
  if (rulesById['two-signoffs']?.enabled) {
    const threshold = policy.threshold;
    const fmtThreshold = `$${threshold.toLocaleString('en-US')}`;
    const isApprovedOrDone =
      APPROVED_STATUS_RE.test(statusName) || DONE_STATUS_RE.test(statusName) || approverEntries.length > 0;

    if (amount === null) {
      ruleResults['two-signoffs'] = {
        status: COULDNT_CHECK,
        detail: `No dollar amount found on ${key} to compare against the ${fmtThreshold} threshold.`,
      };
    } else if (amount <= threshold) {
      ruleResults['two-signoffs'] = {
        status: CLEAR,
        detail: `$${amount.toLocaleString('en-US')} is at or below the ${fmtThreshold} threshold (1 sign-off sufficient).`,
      };
    } else if (!isApprovedOrDone) {
      ruleResults['two-signoffs'] = {
        status: CLEAR,
        detail: `$${amount.toLocaleString('en-US')} change is still in "${statusName}" (not yet approved/released).`,
      };
    } else if (distinctApprovers.length < 2) {
      const duplicateNote =
        approverEntries.length >= 2 && distinctApprovers.length === 1
          ? ` (${approverEntries[0].name} signed off ${approverEntries.length} times — still only 1 distinct approver)`
          : '';
      ruleResults['two-signoffs'] = {
        status: BREACH,
        detail: `$${amount.toLocaleString('en-US')} exceeds ${fmtThreshold}, but only has ${distinctApprovers.length} distinct approver${distinctApprovers.length === 1 ? ` (${approverNames[0]})` : ''}${duplicateNote}.`,
      };
    } else {
      ruleResults['two-signoffs'] = {
        status: CLEAR,
        detail: `$${amount.toLocaleString('en-US')} change has ${distinctApprovers.length} distinct approvers (${approverNames.join(', ')}).`,
      };
    }
  }

  // Rule 3: No finishing without risk sign-off
  if (rulesById['risk-signoff']?.enabled) {
    const isDone = DONE_STATUS_RE.test(statusName);
    if (!isDone) {
      ruleResults['risk-signoff'] = {
        status: CLEAR,
        detail: `Ticket is in "${statusName}" (not marked Done yet).`,
      };
    } else if (riskReviews.length === 0) {
      ruleResults['risk-signoff'] = {
        status: BREACH,
        detail: `Marked "${statusName}" with no linked Risk Review ticket.`,
      };
    } else {
      const approvedRisks = riskReviews.filter((r) => r.approved);
      if (approvedRisks.length === 0) {
        const list = riskReviews.map((r) => `${r.key} ("${r.status}")`).join(', ');
        ruleResults['risk-signoff'] = {
          status: BREACH,
          detail: `Marked "${statusName}", but linked Risk Review ${list} is not approved/done.`,
        };
      } else {
        // Sign-off only counts if it existed before the change was marked Done.
        const timings = await Promise.all(
          approvedRisks.map(async (r) => ({ ...r, ...(await fetchRiskApprovalTime(r.key, riskCache)) }))
        );
        for (const t of timings) {
          const match = riskReviews.find((r) => r.key === t.key);
          if (match) match.approvedAt = t.approvedAt;
        }
        const doneTime = toTime(changelog.doneAt);
        const known = timings.filter((t) => t.ok && toTime(t.approvedAt) !== null);
        const inTime = known.find((t) => doneTime !== null && toTime(t.approvedAt) <= doneTime);

        if (inTime) {
          ruleResults['risk-signoff'] = {
            status: CLEAR,
            detail: `Linked Risk Review ${inTime.key} was approved (${formatTime(inTime.approvedAt)}) before this change was marked Done (${formatTime(changelog.doneAt)}).`,
          };
        } else if (doneTime === null || known.length < timings.length) {
          const why = !changelog.ok
            ? `couldn't read this ticket's history (${changelog.reason})`
            : doneTime === null
              ? `couldn't find when this ticket was marked Done in its history`
              : `couldn't read when ${timings.filter((t) => !known.includes(t)).map((t) => t.key).join(', ')} was approved`;
          ruleResults['risk-signoff'] = {
            status: COULDNT_CHECK,
            detail: `A linked Risk Review is approved, but we ${why}, so we can't confirm sign-off came before Done.`,
          };
        } else {
          const first = known.reduce((a, b) => (toTime(a.approvedAt) <= toTime(b.approvedAt) ? a : b));
          const gap = formatGap(toTime(first.approvedAt) - doneTime);
          ruleResults['risk-signoff'] = {
            status: BREACH,
            detail: `Marked "${statusName}" at ${formatTime(changelog.doneAt)}, but Risk Review ${first.key} was only approved ${gap} later (${formatTime(first.approvedAt)}). Sign-off came after the change was finished.`,
          };
        }
      }
    }
  }

  // Rule 4: No code commits after approval (via Teamwork Graph Jira -> PR -> Commit traversal)
  if (rulesById['no-commits-after-approval']?.enabled) {
    const approvalAt = nativeApprovals.at(-1)?.at ?? lastApprovedAt;
    const approvalTime = toTime(approvalAt);

    if (approverEntries.length === 0) {
      ruleResults['no-commits-after-approval'] = {
        status: CLEAR,
        detail: 'No approval recorded on this ticket yet.',
      };
    } else if (!includeGraph || !cloudId) {
      ruleResults['no-commits-after-approval'] = {
        status: COULDNT_CHECK,
        detail: graphDetail,
      };
    } else if (linkedPrs.length === 0) {
      ruleResults['no-commits-after-approval'] = {
        status: COULDNT_CHECK,
        detail:
          'No linked pull requests came back from Teamwork Graph (either no GitHub/Bitbucket repo is connected or no PR is linked to this ticket).',
      };
    } else if (commitGraphStatus !== 'ok' || linkedCommits.length === 0) {
      ruleResults['no-commits-after-approval'] = {
        status: COULDNT_CHECK,
        detail: `Found linked PR(s), but couldn't read PR commits from Teamwork Graph (${commitGraphDetail}).`,
      };
    } else if (approvalTime === null) {
      ruleResults['no-commits-after-approval'] = {
        status: COULDNT_CHECK,
        detail: `Found ${linkedCommits.length} linked commit(s), but couldn't determine when this ticket was approved.`,
      };
    } else {
      const mergeCommits = linkedCommits.filter((c) => MERGE_COMMIT_RE.test(c.message ?? ''));
      const codeCommits = linkedCommits.filter((c) => !MERGE_COMMIT_RE.test(c.message ?? ''));
      const lateCommits = codeCommits
        .filter((c) => toTime(c.createdAt) !== null && toTime(c.createdAt) > approvalTime)
        .sort((a, b) => toTime(a.createdAt) - toTime(b.createdAt));
      const missingTimestamp = codeCommits.some((c) => toTime(c.createdAt) === null);

      if (lateCommits.length > 0) {
        const first = lateCommits[0];
        const gap = formatGap(toTime(first.createdAt) - approvalTime);
        const extra =
          lateCommits.length > 1
            ? ` (+${lateCommits.length - 1} more post-approval commit${lateCommits.length - 1 === 1 ? '' : 's'})`
            : '';
        ruleResults['no-commits-after-approval'] = {
          status: BREACH,
          detail: `Commit ${first.displayId} ("${first.message}") by ${first.author}${first.prDisplayId ? ` on PR ${first.prDisplayId}` : ''} was created ${gap} after approval (${formatTime(first.createdAt)} vs approved ${formatTime(approvalAt)}).${extra}`,
        };
      } else if (missingTimestamp) {
        ruleResults['no-commits-after-approval'] = {
          status: COULDNT_CHECK,
          detail: 'One or more linked commits had no timestamp in Teamwork Graph, so commit order could not be confirmed.',
        };
      } else {
        const mergeNote = mergeCommits.length
          ? ` (${mergeCommits.length} PR merge commit${mergeCommits.length === 1 ? '' : 's'} excluded.)`
          : '';
        ruleResults['no-commits-after-approval'] = {
          status: CLEAR,
          detail: `All ${codeCommits.length} linked code commit${codeCommits.length === 1 ? '' : 's'} were created before approval (${formatTime(approvalAt)}).${mergeNote}`,
        };
      }
    }
  }

  const statuses = Object.values(ruleResults).map((r) => r.status);
  const overallStatus = statuses.includes(BREACH)
    ? BREACH
    : statuses.includes(COULDNT_CHECK)
      ? COULDNT_CHECK
      : CLEAR;

  return {
    key,
    id: issue.id,
    summary,
    statusName,
    amount,
    requester: requesterName,
    approvers: approverNames,
    approvedAt: lastApprovedAt,
    createdAt,
    isSample,
    identitySource,
    riskReviews,
    linkedPrs,
    linkedCommits,
    graphStatus,
    graphDetail,
    remediationTask: remediationTasks[0] ?? null,
    ruleResults,
    overallStatus,
  };
}

// Run a full project drift audit: read Confluence policy, scan Jira issues + links + Teamwork Graph.
export async function runProjectDriftAudit(projectKey = 'PAY', contextCloudId) {
  const cleanKey = String(projectKey ?? 'PAY').trim().toUpperCase() || 'PAY';
  const [policy, graphConn, cloudId] = await Promise.all([
    loadPolicy(),
    checkGraphConnection(),
    getCloudId(contextCloudId).catch(() => null),
  ]);

  // Fetch up to 100 tickets in the project (includes change tickets, risk reviews, and remediation tasks).
  const jql = `project = "${cleanKey}" ORDER BY key ASC`;
  const fields = 'summary,description,reporter,status,created,labels,issuelinks,issuetype';
  const searchRes = await api.asUser().requestJira(
    route`/rest/api/3/search/jql?jql=${jql}&maxResults=100&fields=${fields}`
  );

  if (!searchRes.ok) {
    const errBody = await searchRes.text();
    return {
      error: `Couldn't read tickets from Jira project ${cleanKey} (HTTP ${searchRes.status}). Make sure the project exists.`,
      detail: errBody.slice(0, 200),
      policy,
    };
  }

  const searchJson = await searchRes.json();
  const allIssues = searchJson.issues ?? [];
  const issuesByKey = new Map(allIssues.map((i) => [i.key, i]));
  const riskCache = new Map();

  const changeIssues = allIssues.filter((i) => !isRiskReviewIssue(i) && !isRemediationIssue(i));
  const riskIssueCount = allIssues.filter(isRiskReviewIssue).length;
  const remediationCount = allIssues.filter(isRemediationIssue).length;

  // Evaluate change tickets in parallel batches to stay fast inside Forge's 25s limit.
  const evaluated = await mapWithConcurrency(changeIssues, 6, (issue) =>
    evaluateTicket(issue, policy, {
      cloudId,
      issuesByKey,
      riskCache,
      includeGraph: graphConn.status === 'ok',
    })
  );

  // Build per-rule drift board rows.
  const ruleBoards = policy.rules
    .filter((r) => r.enabled)
    .map((rule) => {
      const breaches = [];
      let clearCount = 0;
      let couldntCheckCount = 0;

      for (const ticket of evaluated) {
        const res = ticket.ruleResults[rule.id];
        if (!res) continue;
        if (res.status === BREACH) {
          breaches.push({
            key: ticket.key,
            summary: ticket.summary,
            statusName: ticket.statusName,
            amount: ticket.amount,
            requester: ticket.requester,
            approvers: ticket.approvers,
            approvedAt: ticket.approvedAt,
            identitySource: ticket.identitySource,
            detail: res.detail,
            linkedPrs: ticket.linkedPrs,
            linkedCommits: ticket.linkedCommits,
            remediationTask: ticket.remediationTask,
            suggestedOwner: ticket.approvers.find((a) => a !== ticket.requester) ?? ticket.requester,
          });
        } else if (res.status === CLEAR) {
          clearCount++;
        } else {
          couldntCheckCount++;
        }
      }

      const ruleStatus =
        breaches.length > 0 ? BREACH : couldntCheckCount > 0 ? COULDNT_CHECK : CLEAR;

      return {
        id: rule.id,
        name: rule.name,
        description: rule.description,
        status: ruleStatus,
        breachCount: breaches.length,
        clearCount,
        couldntCheckCount,
        breaches,
      };
    });

  const breachTickets = evaluated.filter((t) => t.overallStatus === BREACH);
  const clearTickets = evaluated.filter((t) => t.overallStatus === CLEAR);
  const couldntCheckTickets = evaluated.filter((t) => t.overallStatus === COULDNT_CHECK);
  const sampleRecordTickets = evaluated.filter((t) => t.identitySource === 'sample_change_record').length;
  const totalLinkedPrs = evaluated.reduce((acc, t) => acc + t.linkedPrs.length, 0);
  const totalLinkedCommits = evaluated.reduce((acc, t) => acc + (t.linkedCommits?.length ?? 0), 0);

  return {
    projectKey: cleanKey,
    checkedAt: new Date().toISOString(),
    policy,
    graph: {
      connected: graphConn.status === 'ok',
      detail: graphConn.detail,
      linkedPrCount: totalLinkedPrs,
      linkedCommitCount: totalLinkedCommits,
    },
    counts: {
      totalChanges: evaluated.length,
      riskReviews: riskIssueCount,
      remediationTasks: remediationCount,
      breachTickets: breachTickets.length,
      clearTickets: clearTickets.length,
      couldntCheckTickets: couldntCheckTickets.length,
      sampleRecordTickets,
      totalRuleBreaches: ruleBoards.reduce((sum, r) => sum + r.breachCount, 0),
    },
    ruleBoards,
    tickets: evaluated,
  };
}

// One-click remediation task creation in Jira + linking back to the breached ticket.
export async function createRemediationTask({
  projectKey = 'PAY',
  breachedKey,
  ruleName,
  detail,
  requester,
  approvers = [],
}) {
  const cleanProject = String(projectKey || breachedKey?.split('-')[0] || 'PAY').trim().toUpperCase();
  const cleanBreached = String(breachedKey ?? '').trim().toUpperCase();
  if (!cleanBreached) return { ok: false, error: 'Missing breached ticket key.' };

  const summary = `[Paper Trail] Fix ${ruleName || 'policy'} breach on ${cleanBreached}`;
  const descriptionLines = [
    `Paper Trail detected a policy breach on ${cleanBreached}.`,
    `Rule broken: ${ruleName || 'Payments Change Policy'}`,
    `Finding: ${detail || 'See Paper Trail drift board.'}`,
    `Raised by: ${requester || 'Unknown'}`,
    `Approvers recorded: ${approvers.length ? approvers.join(', ') : 'None'}`,
    `Action needed: Obtain independent retrospective sign-off or complete the missing risk review, then close this remediation task.`,
  ];

  const createRes = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      fields: {
        project: { key: cleanProject },
        issuetype: { name: 'Task' },
        summary,
        labels: [REMEDIATION_LABEL],
        description: {
          type: 'doc',
          version: 1,
          content: descriptionLines.map((text) => ({
            type: 'paragraph',
            content: [{ type: 'text', text }],
          })),
        },
      },
    }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    return { ok: false, error: `Couldn't create remediation task (HTTP ${createRes.status}): ${errText.slice(0, 160)}` };
  }

  const created = await createRes.json();

  // Link the remediation task to the breached ticket using "Relates".
  await api.asUser().requestJira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      type: { name: 'Relates' },
      inwardIssue: { key: created.key },
      outwardIssue: { key: cleanBreached },
    }),
  });

  return {
    ok: true,
    key: created.key,
    summary,
    status: 'Open',
  };
}
