import api, { route } from '@forge/api';
import { ensureSamplePolicyPage } from './policy';

const SAMPLE_LABEL = 'paper-trail-sample';
const RISK_LABEL = 'risk-review';

// 25 realistic payments change tickets: 18 clean + 7 planted breaches across the 3 v1 rules.
// Every ticket is created as a real Jira issue (plus real linked Risk Review issues for Done items).
export const SAMPLE_SCENARIOS = [
  // --- 7 PLANTED BREACHES ---
  {
    id: 'breach-self-1',
    summary: 'Increase instant payout daily cap to $8,500',
    amount: 8500,
    requester: 'Maya Chen',
    approvers: ['Maya Chen'],
    targetStatus: 'Approved',
    riskReview: null,
    notes: 'Urgent merchant request for higher instant payout cap.',
  },
  {
    id: 'breach-self-2',
    summary: 'Update wire transfer settlement cutoff window ($14,000)',
    amount: 14000,
    requester: 'Devon Brooks',
    approvers: ['Priya Patel', 'Devon Brooks'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: Wire transfer cutoff window', targetStatus: 'Approved' },
    notes: 'Adjusts afternoon Fedwire cutoff by 30 minutes.',
  },
  {
    id: 'breach-two-1',
    summary: 'Raise SEPA batch release limit ($42,000)',
    amount: 42000,
    requester: 'Samira Al-Mansoor',
    approvers: ['Jordan Lee'],
    targetStatus: 'Approved',
    riskReview: null,
    notes: 'Raises single-batch SEPA payout ceiling for EU enterprise accounts.',
  },
  {
    id: 'breach-two-2',
    summary: 'Enable weekend treasury sweep ($18,500)',
    amount: 18500,
    requester: 'Elena Rostova',
    approvers: ['Marcus Vance', 'Marcus Vance'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: Weekend treasury sweep', targetStatus: 'Approved' },
    notes: 'Auto-sweeps idle settlement balances on Saturday night.',
  },
  {
    id: 'breach-risk-1',
    summary: 'Patch FX spread calculation for EUR corridors ($6,200)',
    amount: 6200,
    requester: 'Noah Okafor',
    approvers: ['Priya Patel'],
    targetStatus: 'Done',
    riskReview: null, // Breach: Done with NO linked risk review at all.
    notes: 'Fixes rounding basis-point drift on EUR/USD conversions.',
  },
  {
    id: 'breach-risk-2',
    summary: 'Migrate direct debit mandate validator ($27,500)',
    amount: 27500,
    requester: 'Liam Gallagher',
    approvers: ['Priya Patel', 'Jordan Lee'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: Direct debit mandate validator', targetStatus: 'Open' }, // 2-hop breach: linked review is still Open!
    notes: 'Moves SEPA mandate check to new validation microservice.',
  },
  {
    id: 'breach-risk-3',
    summary: 'Bypass duplicate-charge guard for enterprise refunds ($31,000)',
    amount: 31000,
    requester: 'Amina Diallo',
    approvers: ['Marcus Vance', 'Priya Patel'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: Duplicate-charge guard bypass', targetStatus: 'Pending' }, // 2-hop breach: linked review stuck in Pending!
    notes: 'Temporary override for bulk B2B refund batch.',
  },

  // --- 18 CLEAN TICKETS ---
  {
    id: 'clean-01',
    summary: 'Tune ACH retry backoff interval ($2,400)',
    amount: 2400,
    requester: 'Maya Chen',
    approvers: ['Jordan Lee'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: ACH retry backoff tuning', targetStatus: 'Approved' },
  },
  {
    id: 'clean-02',
    summary: 'Add webhook signature rotation for Stripe payouts ($4,800)',
    amount: 4800,
    requester: 'Devon Brooks',
    approvers: ['Priya Patel'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: Stripe webhook signature rotation', targetStatus: 'Approved' },
  },
  {
    id: 'clean-03',
    summary: 'Upgrade card BIN lookup cache TTL ($1,900)',
    amount: 1900,
    requester: 'Samira Al-Mansoor',
    approvers: ['Marcus Vance'],
    targetStatus: 'Approved',
    riskReview: null,
  },
  {
    id: 'clean-04',
    summary: 'Raise merchant reserve auto-release threshold ($22,000)',
    amount: 22000,
    requester: 'Elena Rostova',
    approvers: ['Priya Patel', 'Jordan Lee'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: Merchant reserve auto-release', targetStatus: 'Approved' },
  },
  {
    id: 'clean-05',
    summary: 'Migrate GBP Faster Payments clearing rail ($65,000)',
    amount: 65000,
    requester: 'Noah Okafor',
    approvers: ['Marcus Vance', 'Priya Patel'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: GBP Faster Payments rail migration', targetStatus: 'Approved' },
  },
  {
    id: 'clean-06',
    summary: 'Update interchange fee schedule Q4 ($5,500)',
    amount: 5500,
    requester: 'Liam Gallagher',
    approvers: ['Maya Chen'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: Q4 interchange fee schedule', targetStatus: 'Approved' },
  },
  {
    id: 'clean-07',
    summary: 'Fix chargeback evidence attachment timeout ($3,100)',
    amount: 3100,
    requester: 'Amina Diallo',
    approvers: ['Devon Brooks'],
    targetStatus: 'Approved',
    riskReview: null,
  },
  {
    id: 'clean-08',
    summary: 'Roll out dual-ledger reconciliation job ($15,000)',
    amount: 15000,
    requester: 'Maya Chen',
    approvers: ['Priya Patel', 'Marcus Vance'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: Dual-ledger reconciliation job', targetStatus: 'Approved' },
  },
  {
    id: 'clean-09',
    summary: 'Increase batch payout concurrency limit ($19,500)',
    amount: 19500,
    requester: 'Devon Brooks',
    approvers: ['Jordan Lee', 'Priya Patel'],
    targetStatus: 'Approved',
    riskReview: null,
  },
  {
    id: 'clean-10',
    summary: 'Add ISO 20022 remittance field validation ($7,800)',
    amount: 7800,
    requester: 'Samira Al-Mansoor',
    approvers: ['Elena Rostova'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: ISO 20022 remittance validation', targetStatus: 'Approved' },
  },
  {
    id: 'clean-11',
    summary: 'Automate dormant escrow account sweep ($48,000)',
    amount: 48000,
    requester: 'Noah Okafor',
    approvers: ['Jordan Lee', 'Marcus Vance'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: Dormant escrow sweep', targetStatus: 'Approved' },
  },
  {
    id: 'clean-12',
    summary: 'Tighten velocity alert threshold for new merchants ($3,600)',
    amount: 3600,
    requester: 'Liam Gallagher',
    approvers: ['Priya Patel'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: Merchant velocity alerts', targetStatus: 'Approved' },
  },
  {
    id: 'clean-13',
    summary: 'Enable instant card-to-bank disbursements in Canada ($54,000)',
    amount: 54000,
    requester: 'Amina Diallo',
    approvers: ['Priya Patel', 'Jordan Lee'],
    targetStatus: 'Approved',
    riskReview: null,
  },
  {
    id: 'clean-14',
    summary: 'Normalize IBAN whitespace on beneficiary import ($1,200)',
    amount: 1200,
    requester: 'Elena Rostova',
    approvers: ['Maya Chen'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: IBAN whitespace normalization', targetStatus: 'Approved' },
  },
  {
    id: 'clean-15',
    summary: 'Expand cross-border USD liquidity buffer ($85,000)',
    amount: 85000,
    requester: 'Maya Chen',
    approvers: ['Marcus Vance', 'Priya Patel'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: USD liquidity buffer expansion', targetStatus: 'Approved' },
  },
  {
    id: 'clean-16',
    summary: 'Add idempotency key check on recurring billing retries ($9,200)',
    amount: 9200,
    requester: 'Devon Brooks',
    approvers: ['Jordan Lee'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: Recurring billing idempotency', targetStatus: 'Approved' },
  },
  {
    id: 'clean-17',
    summary: 'Draft proposal: dynamic FX hedging threshold ($35,000)',
    amount: 35000,
    requester: 'Samira Al-Mansoor',
    approvers: [],
    targetStatus: 'Open', // Still Open, not approved or Done yet -> clean.
    riskReview: null,
  },
  {
    id: 'clean-18',
    summary: 'Rotate SFTP settlement export PGP keys ($4,100)',
    amount: 4100,
    requester: 'Noah Okafor',
    approvers: ['Priya Patel'],
    targetStatus: 'Done',
    riskReview: { summary: 'Risk Review: SFTP PGP key rotation', targetStatus: 'Approved' },
  },
];

export const SEED_BATCH_SIZE = 5;

function makeAdf(lines) {
  return {
    type: 'doc',
    version: 1,
    content: lines.map((text) => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    })),
  };
}

async function createJiraTask({ projectKey, summary, labels, lines }) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      fields: {
        project: { key: projectKey },
        issuetype: { name: 'Task' },
        summary,
        labels,
        description: makeAdf(lines),
      },
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Jira create issue failed (${res.status}): ${err.slice(0, 160)}`);
  }
  return res.json();
}

async function transitionIssueTo(issueKey, targetStatus, { isRiskReview = false } = {}) {
  if (!targetStatus || /^open$/i.test(targetStatus)) return;
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/transitions`);
  if (!res.ok) return;
  const { transitions = [] } = await res.json();

  const exact = transitions.find(
    (t) =>
      t.to?.name?.toLowerCase() === targetStatus.toLowerCase() ||
      t.name?.toLowerCase() === targetStatus.toLowerCase()
  );
  let chosen =
    exact ??
    transitions.find((t) => {
      const toName = (t.to?.name ?? '').toLowerCase();
      if (/approv/i.test(targetStatus)) return /approv/i.test(toName);
      if (/done/i.test(targetStatus)) return /(done|complete|resolv|clos)/i.test(toName);
      if (/pending/i.test(targetStatus)) return /(pending|wait|progress)/i.test(toName);
      return false;
    });

  // Fallback for fresh Jira Kanban/Scrum sites that don't have a custom "Approved" status yet:
  // - Risk reviews fall back to Done/Completed (counts as signed off).
  // - Payment change tickets fall back to In Progress (so they aren't prematurely marked Done).
  if (!chosen && /approv/i.test(targetStatus)) {
    chosen = transitions.find((t) => {
      const toName = (t.to?.name ?? '').toLowerCase();
      return isRiskReview
        ? /(done|complete|resolv|clos)/i.test(toName)
        : /(in progress|review|selected)/i.test(toName);
    });
  }

  if (!chosen) return;
  await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ transition: { id: chosen.id } }),
  });
}

async function linkIssues(inwardKey, outwardKey) {
  await api.asUser().requestJira(route`/rest/api/3/issueLink`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      type: { name: 'Relates' },
      inwardIssue: { key: inwardKey },
      outwardIssue: { key: outwardKey },
    }),
  });
}

// Fetch scenario IDs already seeded in this project so re-runs never create duplicates.
async function getAlreadySeededSummaries(projectKey) {
  const jql = `project = "${projectKey}" AND labels = "${SAMPLE_LABEL}"`;
  const res = await api.asUser().requestJira(
    route`/rest/api/3/search/jql?jql=${jql}&maxResults=100&fields=summary`
  );
  if (!res.ok) return new Set();
  const data = await res.json();
  return new Set((data.issues ?? []).map((i) => i.fields?.summary ?? ''));
}

// Step 0: Seed Confluence policy page + check project readiness & existing tickets.
// Steps 1..N: Seed a batch of 5 scenarios per invocation (well under Forge's 25s timeout).
export async function runSeedStep({ projectKey = 'PAY', step = 0 }) {
  const cleanKey = String(projectKey ?? 'PAY').trim().toUpperCase() || 'PAY';
  const totalBatches = Math.ceil(SAMPLE_SCENARIOS.length / SEED_BATCH_SIZE);

  if (step === 0) {
    // Verify project exists in Jira.
    const projRes = await api.asUser().requestJira(route`/rest/api/3/project/${cleanKey}`);
    if (!projRes.ok) {
      return {
        ok: false,
        error: `Jira project "${cleanKey}" not found (HTTP ${projRes.status}). Create project ${cleanKey} first, then click Seed again.`,
      };
    }

    const [policyResult, existing] = await Promise.all([
      ensureSamplePolicyPage(),
      getAlreadySeededSummaries(cleanKey),
    ]);

    const remaining = SAMPLE_SCENARIOS.filter((s) => !existing.has(s.summary)).length;

    return {
      ok: true,
      step: 0,
      totalBatches,
      totalScenarios: SAMPLE_SCENARIOS.length,
      alreadySeeded: existing.size,
      remaining,
      policy: policyResult,
      done: remaining === 0,
    };
  }

  const batchIndex = step - 1;
  const slice = SAMPLE_SCENARIOS.slice(
    batchIndex * SEED_BATCH_SIZE,
    (batchIndex + 1) * SEED_BATCH_SIZE
  );

  if (slice.length === 0) {
    return { ok: true, step, totalBatches, createdCount: 0, done: true };
  }

  const existing = await getAlreadySeededSummaries(cleanKey);
  const createdKeys = [];
  let skipped = 0;

  for (const s of slice) {
    if (existing.has(s.summary)) {
      skipped++;
      continue;
    }

    const lines = [
      s.notes || 'Production payment configuration change.',
      `Amount: $${s.amount.toLocaleString('en-US')}`,
      `Requested by: ${s.requester}`,
      `Approvers: ${s.approvers.length ? s.approvers.join(', ') : 'None'}`,
      `Approved at: 2026-11-27`,
    ];

    const issue = await createJiraTask({
      projectKey: cleanKey,
      summary: s.summary,
      labels: [SAMPLE_LABEL],
      lines,
    });
    createdKeys.push(issue.key);

    // Move to the target status. Try Approved -> Done first, and if Approved has no outgoing
    // transition to Done in this project's workflow, go straight to Done on fresh sites.
    if (s.targetStatus === 'Done') {
      await transitionIssueTo(issue.key, 'Done');
    } else if (s.targetStatus !== 'Open') {
      await transitionIssueTo(issue.key, s.targetStatus);
    }

    // Create and link real Risk Review ticket when present in the scenario.
    if (s.riskReview) {
      const riskIssue = await createJiraTask({
        projectKey: cleanKey,
        summary: s.riskReview.summary,
        labels: [SAMPLE_LABEL, RISK_LABEL],
        lines: [
          `Risk assessment for ${issue.key}: ${s.summary}.`,
          `Review status: ${s.riskReview.targetStatus}.`,
        ],
      });
      await transitionIssueTo(riskIssue.key, s.riskReview.targetStatus, { isRiskReview: true });
      await linkIssues(riskIssue.key, issue.key);
    }
  }

  return {
    ok: true,
    step,
    totalBatches,
    createdKeys,
    createdCount: createdKeys.length,
    skipped,
    done: step >= totalBatches,
  };
}
