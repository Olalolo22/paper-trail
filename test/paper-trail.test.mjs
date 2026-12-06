import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mockChangelogs,
  mockCustomGraphResponses,
  mockGraphResponses,
  resetMocks,
} from './mock-forge-api.mjs';
import {
  DEFAULT_THRESHOLD,
  SAMPLE_POLICY_STORAGE_HTML,
  extractPolicyThreshold,
  parsePolicyText,
  stripHtml,
} from '../src/policy.js';
import {
  evaluateTicket,
  parseAmount,
  parseChangeRecord,
} from '../src/rules.js';

const statusTransition = (to, at, { id = 'acct-1', name = 'Alex' } = {}) => ({
  created: at,
  author: { accountId: id, displayName: name },
  items: [{ field: 'status', toString: to }],
});

const adf = (text) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

const defaultPolicy = parsePolicyText(stripHtml(SAMPLE_POLICY_STORAGE_HTML));

test('parsePolicyText parses default Confluence policy HTML with 4 rules', () => {
  assert.equal(defaultPolicy.threshold, 10000);
  assert.equal(defaultPolicy.rules.length, 4);
  assert.ok(defaultPolicy.rules.every((r) => r.enabled));
});

test('extractPolicyThreshold ignores unrelated dollar amounts before the two-sign-off rule', () => {
  const text = [
    'Payments Change Policy',
    'Our payments team handles over $500,000,000 in annual volume and $250,000 daily caps.',
    '1. No self-approval. The requester cannot approve their own ticket.',
    '2. Big changes need two sign-offs. Any change above $25,000 requires two different approvers.',
    '3. No finishing without risk sign-off.',
  ].join('\n');

  assert.equal(extractPolicyThreshold(text), 25000);
  const parsed = parsePolicyText(text);
  assert.equal(parsed.threshold, 25000);
  assert.match(parsed.rules[1].name, /\$25,000/);
  assert.equal(parsed.rules[3].enabled, false);
});

test('extractPolicyThreshold handles heading followed by amount sentence and $k shorthand', () => {
  const text = [
    'We process $5,000,000 per month.',
    'Big changes need two sign-offs',
    'Changes exceeding $15k require senior dual review.',
  ].join('\n');

  assert.equal(extractPolicyThreshold(text), 15000);
  assert.equal(extractPolicyThreshold('No amounts mentioned here.'), DEFAULT_THRESHOLD);
});

test('parseAmount and parseChangeRecord handle explicit amounts, $k shorthand, and None', () => {
  assert.equal(parseAmount('Increase cap\nAmount: $42,000'), 42000);
  assert.equal(parseAmount('Bump limit to $12.5k'), 12500);
  assert.equal(parseAmount('Rotate API keys'), null);

  const rec = parseChangeRecord('Requested by: Maya Chen\nApprovers: Priya Patel, David Kim\nApproved at: 2026-12-01');
  assert.equal(rec.requester, 'Maya Chen');
  assert.deepEqual(rec.approvers, ['Priya Patel', 'David Kim']);

  const noneRec = parseChangeRecord('Requested by: Maya Chen\nApprovers: None');
  assert.deepEqual(noneRec.approvers, []);
});

test('Rule 1: catches real Jira self-approval and clears independent approval', async () => {
  resetMocks();
  mockChangelogs.set('PAY-101', [
    statusTransition('Approved', '2026-12-01T10:00:00.000Z', { id: 'u-maya', name: 'Maya Chen' }),
  ]);
  const selfIssue = {
    key: 'PAY-101',
    id: '101',
    fields: {
      summary: 'Raise cap ($5,000)',
      status: { name: 'Approved' },
      reporter: { accountId: 'u-maya', displayName: 'Maya Chen' },
      labels: [],
      issuelinks: [],
    },
  };
  const selfRes = await evaluateTicket(selfIssue, defaultPolicy, { includeGraph: false });
  assert.equal(selfRes.identitySource, 'jira_changelog');
  assert.equal(selfRes.ruleResults['no-self-approval'].status, 'breach');

  mockChangelogs.set('PAY-102', [
    statusTransition('Approved', '2026-12-01T10:00:00.000Z', { id: 'u-priya', name: 'Priya Patel' }),
  ]);
  const cleanIssue = {
    key: 'PAY-102',
    id: '102',
    fields: {
      summary: 'Raise cap ($5,000)',
      status: { name: 'Approved' },
      reporter: { accountId: 'u-maya', displayName: 'Maya Chen' },
      labels: [],
      issuelinks: [],
    },
  };
  const cleanRes = await evaluateTicket(cleanIssue, defaultPolicy, { includeGraph: false });
  assert.equal(cleanRes.ruleResults['no-self-approval'].status, 'clear');
});

test('Rule 2: flags >$10,000 with 1 distinct approver, returns couldnt_check when no amount exists', async () => {
  resetMocks();
  mockChangelogs.set('PAY-201', [
    statusTransition('Approved', '2026-12-01T10:00:00.000Z', { id: 'u-priya', name: 'Priya Patel' }),
    statusTransition('Approved', '2026-12-01T10:05:00.000Z', { id: 'u-priya', name: 'Priya Patel' }),
  ]);
  const dupApprover = {
    key: 'PAY-201',
    id: '201',
    fields: {
      summary: 'High-value transfer ($42,000)',
      status: { name: 'Approved' },
      reporter: { accountId: 'u-maya', displayName: 'Maya Chen' },
      labels: [],
      issuelinks: [],
    },
  };
  const dupRes = await evaluateTicket(dupApprover, defaultPolicy, { includeGraph: false });
  assert.equal(dupRes.ruleResults['two-signoffs'].status, 'breach');
  assert.match(dupRes.ruleResults['two-signoffs'].detail, /only 1 distinct approver/);

  mockChangelogs.set('PAY-202', []);
  const noAmount = {
    key: 'PAY-202',
    id: '202',
    fields: {
      summary: 'Update settlement text',
      status: { name: 'Approved' },
      reporter: { accountId: 'u-maya', displayName: 'Maya Chen' },
      labels: [],
      issuelinks: [],
    },
  };
  const noAmountRes = await evaluateTicket(noAmount, defaultPolicy, { includeGraph: false });
  assert.equal(noAmountRes.ruleResults['two-signoffs'].status, 'couldnt_check');
});

test('Rule 3: requires Risk Review approval BEFORE Done and returns couldnt_check if history is missing', async () => {
  resetMocks();
  const makeDoneIssue = (key, rrKey, rrStatus = 'Done') => ({
    key,
    id: key,
    fields: {
      summary: 'Payment change ($5,000)',
      status: { name: 'Done' },
      reporter: { accountId: 'u-maya', displayName: 'Maya Chen' },
      labels: [],
      issuelinks: rrKey
        ? [{ outwardIssue: { key: rrKey, fields: { summary: 'Risk Review: x', status: { name: rrStatus } } } }]
        : [],
    },
  });

  // Approved 4s before Done -> Clear
  mockChangelogs.set('PAY-301', [statusTransition('Done', '2026-12-01T10:00:05.000Z')]);
  mockChangelogs.set('PAY-302', [statusTransition('Done', '2026-12-01T10:00:01.000Z')]);
  const before = await evaluateTicket(makeDoneIssue('PAY-301', 'PAY-302'), defaultPolicy, { includeGraph: false });
  assert.equal(before.ruleResults['risk-signoff'].status, 'clear');

  // Approved 2s AFTER Done -> Breach
  mockChangelogs.set('PAY-303', [statusTransition('Done', '2026-12-01T10:00:00.000Z')]);
  mockChangelogs.set('PAY-304', [statusTransition('Done', '2026-12-01T10:00:02.000Z')]);
  const after = await evaluateTicket(makeDoneIssue('PAY-303', 'PAY-304'), defaultPolicy, { includeGraph: false });
  assert.equal(after.ruleResults['risk-signoff'].status, 'breach');
  assert.match(after.ruleResults['risk-signoff'].detail, /2 seconds later/);

  // Risk Review still Open -> Breach
  mockChangelogs.set('PAY-305', [statusTransition('Done', '2026-12-01T10:00:00.000Z')]);
  const openRr = await evaluateTicket(makeDoneIssue('PAY-305', 'PAY-306', 'Open'), defaultPolicy, { includeGraph: false });
  assert.equal(openRr.ruleResults['risk-signoff'].status, 'breach');

  // Risk Review changelog unavailable (HTTP 404) -> Couldn't check
  mockChangelogs.set('PAY-307', [statusTransition('Done', '2026-12-01T10:00:00.000Z')]);
  mockChangelogs.set('PAY-308', 404);
  const missingHistory = await evaluateTicket(makeDoneIssue('PAY-307', 'PAY-308'), defaultPolicy, { includeGraph: false });
  assert.equal(missingHistory.ruleResults['risk-signoff'].status, 'couldnt_check');
});

test('Rule 4 (Teamwork Graph): catches post-approval commit, ignores PR merge commit, returns couldnt_check if unlinked', async () => {
  resetMocks();
  const cloudId = 'cloud-1';
  const makePrAndCommits = (issueId, commits) => {
    const ari = `ari:cloud:jira:${cloudId}:issue/${issueId}`;
    mockGraphResponses.set(ari, {
      data: {
        jiraWorkItemLinkedExternalPullRequests: {
          edges: [{ node: { id: 'pr-1', displayId: '#1', displayName: 'PR #1', lastUpdatedAt: '2026-11-28T10:46:11.000Z' } }],
        },
      },
    });
    mockCustomGraphResponses.set(ari, {
      data: {
        customQuery: {
          edges: commits.map((c) => ({
            node: {
              columns: [
                { key: 'pr', value: { __typename: 'CypherQueryResultNode', data: { id: 'pr-1', displayId: '#1', displayName: 'PR #1', status: 'MERGED' } } },
                { key: 'commit', value: { __typename: 'CypherQueryResultNode', data: c } },
              ],
            },
          })),
        },
      },
    });
  };

  // Case A: Non-merge commit created 29 minutes AFTER Jira Approved -> Breach
  mockChangelogs.set('PAY-501', [
    statusTransition('Approved', '2026-11-28T04:15:10.000Z', { id: 'u-priya', name: 'Priya Patel' }),
  ]);
  makePrAndCommits('501', [
    { id: 'c1', displayId: '49471ac', hash: '49471ac', message: 'PAY-1: Test change', createdAt: '2026-11-28T04:44:26.000Z', author: { name: null, email: 'dev@example.com' } },
    { id: 'c2', displayId: '962266f', hash: '962266f', message: 'Merge pull request #1 from branch', createdAt: '2026-11-28T10:46:11.000Z', author: { name: 'Dev', email: 'dev@example.com' } },
  ]);
  const breachIssue = {
    key: 'PAY-501',
    id: '501',
    fields: { summary: 'Change ($5,000)', status: { name: 'Approved' }, reporter: { accountId: 'u-maya', displayName: 'Maya' }, labels: [], issuelinks: [] },
  };
  const breachRes = await evaluateTicket(breachIssue, defaultPolicy, { cloudId, includeGraph: true });
  assert.equal(breachRes.ruleResults['no-commits-after-approval'].status, 'breach');
  assert.match(breachRes.ruleResults['no-commits-after-approval'].detail, /49471ac.*29 minutes after approval/);

  // Case B: Code commit BEFORE approval, only PR merge commit AFTER approval -> Clear
  mockChangelogs.set('PAY-502', [
    statusTransition('Approved', '2026-11-28T05:00:00.000Z', { id: 'u-priya', name: 'Priya Patel' }),
  ]);
  makePrAndCommits('502', [
    { id: 'c1', displayId: '49471ac', hash: '49471ac', message: 'PAY-2: Safe code', createdAt: '2026-11-28T04:44:26.000Z', author: { name: 'Maya', email: 'maya@example.com' } },
    { id: 'c2', displayId: '962266f', hash: '962266f', message: 'Merge pull request #1 from branch', createdAt: '2026-11-28T10:46:11.000Z', author: { name: 'Priya', email: 'priya@example.com' } },
  ]);
  const cleanIssue = { ...breachIssue, key: 'PAY-502', id: '502' };
  const cleanRes = await evaluateTicket(cleanIssue, defaultPolicy, { cloudId, includeGraph: true });
  assert.equal(cleanRes.ruleResults['no-commits-after-approval'].status, 'clear');
  assert.match(cleanRes.ruleResults['no-commits-after-approval'].detail, /1 PR merge commit excluded/);

  // Case C: Approved ticket with no linked PRs returned by Teamwork Graph -> Couldn't check
  mockChangelogs.set('PAY-503', [
    statusTransition('Approved', '2026-11-28T05:00:00.000Z', { id: 'u-priya', name: 'Priya Patel' }),
  ]);
  const unlinkedIssue = { ...breachIssue, key: 'PAY-503', id: '503' };
  const unlinkedRes = await evaluateTicket(unlinkedIssue, defaultPolicy, { cloudId, includeGraph: true });
  assert.equal(unlinkedRes.ruleResults['no-commits-after-approval'].status, 'couldnt_check');
});

test('Sample change record fallback activates ONLY for paper-trail-sample tickets on 1-user sites', async () => {
  resetMocks();
  mockChangelogs.set('PAY-401', []);
  const sampleIssue = {
    key: 'PAY-401',
    id: '401',
    fields: {
      summary: 'Sample payment ($5,000)',
      description: adf('Amount: $5,000\nRequested by: Maya Chen\nApprovers: Maya Chen'),
      status: { name: 'In Progress' },
      reporter: { accountId: 'single-user', displayName: 'Judge' },
      labels: ['paper-trail-sample'],
      issuelinks: [],
    },
  };
  const res = await evaluateTicket(sampleIssue, defaultPolicy, { includeGraph: false });
  assert.equal(res.identitySource, 'sample_change_record');
  assert.equal(res.ruleResults['no-self-approval'].status, 'breach');

  // Without paper-trail-sample label, description text is NEVER used for identity.
  mockChangelogs.set('PAY-402', []);
  const realIssue = {
    ...sampleIssue,
    key: 'PAY-402',
    fields: { ...sampleIssue.fields, labels: [] },
  };
  const realRes = await evaluateTicket(realIssue, defaultPolicy, { includeGraph: false });
  assert.equal(realRes.identitySource, 'jira_changelog');
  assert.equal(realRes.requester, 'Judge');
  assert.equal(realRes.ruleResults['no-self-approval'].status, 'clear');
});
