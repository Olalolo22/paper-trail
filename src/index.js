import Resolver from '@forge/resolver';
import { checkGraphConnection } from './checks';
import { loadPolicy } from './policy';
import { createRemediationTask, evaluateTicket, getCloudId, runProjectDriftAudit } from './rules';
import { runSeedStep } from './seeder';
import api, { route } from '@forge/api';

const resolver = new Resolver();

// Shared helper to inspect one ticket using the exact same policy + rule + graph engine as the Drift Board.
async function inspectSingleTicket(ticketKey, contextCloudId) {
  const cleanKey = String(ticketKey ?? '').trim().toUpperCase();
  if (!cleanKey) return { error: 'Enter a ticket key, for example PAY-1.' };

  const [policy, graphConn, cloudId, issueRes] = await Promise.all([
    loadPolicy(),
    checkGraphConnection(),
    getCloudId(contextCloudId).catch(() => null),
    api.asUser().requestJira(
      route`/rest/api/3/issue/${cleanKey}?fields=summary,description,reporter,status,created,labels,issuelinks,issuetype`
    ),
  ]);

  if (!issueRes.ok) {
    return {
      error: `Couldn't read ticket ${cleanKey} from Jira (HTTP ${issueRes.status}). Check that the key exists.`,
    };
  }

  const issue = await issueRes.json();
  const ticketAudit = await evaluateTicket(issue, policy, {
    cloudId,
    includeGraph: graphConn.status === 'ok',
  });

  return {
    ticketKey: cleanKey,
    policy: {
      source: policy.source,
      pageTitle: policy.pageTitle,
      threshold: policy.threshold,
      warning: policy.warning,
      rules: policy.rules.map(({ id, name, enabled }) => ({ id, name, enabled })),
    },
    graph: {
      connected: graphConn.status === 'ok',
      detail: graphConn.detail,
    },
    ticketAudit,
  };
}

// Full project drift audit (Drift Board main action).
resolver.define('runDriftCheck', async ({ payload, context }) => {
  const projectKey = String(payload?.projectKey ?? 'PAY').trim().toUpperCase() || 'PAY';
  return runProjectDriftAudit(projectKey, context?.cloudId);
});

// Chunked sample payments team seeder (called step 0..N by the UI with a progress bar).
resolver.define('seedSampleStep', async ({ payload }) => {
  const projectKey = String(payload?.projectKey ?? 'PAY').trim().toUpperCase() || 'PAY';
  const step = Number(payload?.step ?? 0);
  return runSeedStep({ projectKey, step });
});

// One-click remediation task creation from any breached row on the Drift Board.
resolver.define('createRemediationTask', async ({ payload }) => {
  return createRemediationTask(payload ?? {});
});

// Single-ticket inspector (uses the same 3-rule engine and Teamwork Graph PR check as the Drift Board).
resolver.define('runChecks', async ({ payload, context }) => {
  return inspectSingleTicket(payload?.ticketKey, context?.cloudId);
});

export const handler = resolver.getDefinitions();

// Rovo action 1: Project-wide policy drift audit.
// Kept compact so Rovo responds quickly and reliably with exact ticket keys.
export async function checkProjectDriftAction(payload, requestContext) {
  const projectKey = String(payload?.projectKey ?? 'PAY').trim().toUpperCase() || 'PAY';
  const audit = await runProjectDriftAudit(
    projectKey,
    requestContext?.cloudId ?? payload?.context?.cloudId
  );

  if (audit.error) return { error: audit.error };

  const breaches = [];
  for (const board of audit.ruleBoards) {
    for (const b of board.breaches) {
      breaches.push({
        ticketKey: b.key,
        summary: b.summary,
        rule: board.name,
        finding: b.detail,
        raisedBy: b.requester,
        approvers: b.approvers,
        identitySource: b.identitySource,
        suggestedOwnerToFix: b.suggestedOwner,
        remediationTask: b.remediationTask?.key ?? null,
        linkedPrCount: b.linkedPrs?.length ?? 0,
        linkedCommitCount: b.linkedCommits?.length ?? 0,
      });
    }
  }

  return {
    projectKey: audit.projectKey,
    policySource: audit.policy.source,
    policyPage: audit.policy.pageTitle,
    policyWarning: audit.policy.warning,
    twoSignoffThresholdUsd: audit.policy.threshold,
    counts: audit.counts,
    teamworkGraphConnected: audit.graph.connected,
    teamworkGraphLinkedPrs: audit.graph.linkedPrCount,
    teamworkGraphLinkedCommits: audit.graph.linkedCommitCount ?? 0,
    breaches,
  };
}

// Rovo action 2: Single-ticket check (consistent with Drift Board — no legacy Day 1 contradictions).
export async function checkTicketAction(payload, requestContext) {
  const cloudId = requestContext?.cloudId ?? payload?.context?.cloudId;
  const result = await inspectSingleTicket(payload?.ticketKey, cloudId);
  if (result.error) return { error: result.error };

  const { ticketKey, policy, graph, ticketAudit: ev } = result;
  const ruleNames = Object.fromEntries(policy.rules.map((r) => [r.id, r.name]));
  const ruleResults = Object.entries(ev.ruleResults).map(([id, r]) => ({
    rule: ruleNames[id] ?? id,
    status: r.status,
    detail: r.detail,
  }));

  return {
    ticketKey,
    summary: ev.summary,
    statusName: ev.statusName,
    policyPage: policy.pageTitle,
    policySource: policy.source,
    overallStatus: ev.overallStatus,
    identitySource: ev.identitySource,
    requester: ev.requester,
    approvers: ev.approvers,
    amountUsd: ev.amount,
    riskReviews: ev.riskReviews,
    ruleResults,
    linkedCodeChanges: {
      teamworkGraphConnected: graph.connected,
      status: ev.graphStatus,
      detail: ev.graphDetail,
      linkedPrs: ev.linkedPrs,
      linkedCommits: ev.linkedCommits ?? [],
    },
  };
}
