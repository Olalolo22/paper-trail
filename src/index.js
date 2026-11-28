import Resolver from '@forge/resolver';
import { runDayOneChecks } from './checks';
import { loadPolicy } from './policy';
import { createRemediationTask, evaluateTicket, runProjectDriftAudit } from './rules';
import { runSeedStep } from './seeder';
import api, { route } from '@forge/api';

const resolver = new Resolver();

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

// Single-ticket deep check (Day 1 inspector + full 3-rule policy check).
resolver.define('runChecks', async ({ payload, context }) => {
  const ticketKey = String(payload?.ticketKey ?? '').trim().toUpperCase();
  if (!ticketKey) return { error: 'Enter a ticket key, for example PAY-1.' };

  const [dayOne, policy, issueRes] = await Promise.all([
    runDayOneChecks(ticketKey, context?.cloudId),
    loadPolicy(),
    api.asUser().requestJira(
      route`/rest/api/3/issue/${ticketKey}?fields=summary,description,reporter,status,created,labels,issuelinks,issuetype`
    ),
  ]);

  let ticketAudit = null;
  if (issueRes.ok) {
    const issue = await issueRes.json();
    ticketAudit = await evaluateTicket(issue, policy, {
      cloudId: context?.cloudId,
      includeGraph: false, // already fetched in dayOne
    });
  }

  return {
    ...dayOne,
    policy: {
      source: policy.source,
      pageTitle: policy.pageTitle,
      threshold: policy.threshold,
    },
    ticketAudit,
  };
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
        suggestedOwnerToFix: b.suggestedOwner,
        remediationTask: b.remediationTask?.key ?? null,
        linkedPrCount: b.linkedPrs?.length ?? 0,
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
    breaches,
  };
}

// Rovo action 2: Single-ticket check.
export async function checkTicketAction(payload, requestContext) {
  const ticketKey = String(payload?.ticketKey ?? '').trim().toUpperCase();
  if (!ticketKey) return { error: 'No ticket key given.' };
  const cloudId = requestContext?.cloudId ?? payload?.context?.cloudId;
  const [dayOne, policy, issueRes] = await Promise.all([
    runDayOneChecks(ticketKey, cloudId),
    loadPolicy(),
    api.asUser().requestJira(
      route`/rest/api/3/issue/${ticketKey}?fields=summary,description,reporter,status,created,labels,issuelinks,issuetype`
    ),
  ]);

  let rules = null;
  if (issueRes.ok) {
    const issue = await issueRes.json();
    const ev = await evaluateTicket(issue, policy, { cloudId, includeGraph: false });
    rules = {
      overallStatus: ev.overallStatus,
      requester: ev.requester,
      approvers: ev.approvers,
      amountUsd: ev.amount,
      riskReviews: ev.riskReviews,
      ruleResults: ev.ruleResults,
    };
  }

  return {
    ticketKey,
    policyPage: policy.pageTitle,
    policySource: policy.source,
    rules,
    checks: dayOne.checks.map(({ status, label, detail }) => ({ status, label, detail })),
  };
}
