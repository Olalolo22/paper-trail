import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  Heading,
  Inline,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  Textfield,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const STATUS_LOOK = {
  breach: { appearance: 'removed', label: 'Breach' },
  clear: { appearance: 'success', label: 'Clear' },
  couldnt_check: { appearance: 'moved', label: "Couldn't check" },
  ok: { appearance: 'inprogress', label: 'Data found' },
};

const cardStyle = xcss({
  backgroundColor: 'elevation.surface.raised',
  padding: 'space.200',
  borderRadius: 'border.radius.200',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
});

const subCardStyle = xcss({
  backgroundColor: 'elevation.surface',
  padding: 'space.150',
  borderRadius: 'border.radius.100',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
});

const statBoxStyle = xcss({
  backgroundColor: 'elevation.surface.sunken',
  padding: 'space.150',
  borderRadius: 'border.radius.100',
});

const formatMoney = (amount) =>
  typeof amount === 'number' ? `$${amount.toLocaleString('en-US')}` : 'No amount';

const plural = (n, word, pluralWord = `${word}s`) => `${n} ${n === 1 ? word : pluralWord}`;

const StatusPill = ({ status }) => {
  const look = STATUS_LOOK[status] ?? STATUS_LOOK.couldnt_check;
  return <Lozenge appearance={look.appearance}>{look.label}</Lozenge>;
};

const IdentityBadge = ({ source }) =>
  source === 'sample_change_record' ? (
    <Lozenge appearance="default">Names from sample change record (1-user demo site)</Lozenge>
  ) : null;

const App = () => {
  const [projectKey, setProjectKey] = useState('PAY');
  const [loading, setLoading] = useState(false);
  const [audit, setAudit] = useState(null);

  // Seeder state
  const [seeding, setSeeding] = useState(false);
  const [seedProgress, setSeedProgress] = useState(0);
  const [seedMessage, setSeedMessage] = useState(null);
  const [seedError, setSeedError] = useState(null);

  // Remediation creation state (keyed by `${ruleId}:${ticketKey}`)
  const [creatingFix, setCreatingFix] = useState({});
  const [createdFixes, setCreatedFixes] = useState({});

  // Ticket list filter
  const [ticketFilter, setTicketFilter] = useState('all');

  // Single-ticket inspector state
  const [singleKey, setSingleKey] = useState('PAY-1');
  const [singleRunning, setSingleRunning] = useState(false);
  const [singleReport, setSingleReport] = useState(null);

  const runDriftCheck = async (targetProject = projectKey) => {
    setLoading(true);
    try {
      const res = await invoke('runDriftCheck', { projectKey: targetProject });
      setAudit(res);
    } catch (e) {
      setAudit({ error: String(e) });
    }
    setLoading(false);
  };

  useEffect(() => {
    runDriftCheck('PAY');
  }, []);

  const seedSampleTeam = async () => {
    setSeeding(true);
    setSeedError(null);
    setSeedProgress(0.05);
    setSeedMessage('Checking Confluence policy and Jira project…');

    try {
      const init = await invoke('seedSampleStep', { projectKey, step: 0 });
      if (!init?.ok) {
        setSeedError(init?.error || 'Could not start seeding.');
        setSeeding(false);
        return;
      }

      const policyNote = init.policy?.ok
        ? init.policy.created
          ? `Created Confluence page "${init.policy.pageTitle}". `
          : `Found Confluence page "${init.policy.pageTitle}". `
        : `${init.policy?.reason ?? 'Confluence skipped.'} `;

      if (init.done) {
        setSeedProgress(1);
        setSeedMessage(`${policyNote}Sample payments team already seeded (${init.alreadySeeded} tickets).`);
        setSeeding(false);
        await runDriftCheck(projectKey);
        return;
      }

      const totalBatches = init.totalBatches || 5;
      let totalCreated = 0;

      for (let step = 1; step <= totalBatches; step++) {
        setSeedMessage(
          `${policyNote}Creating sample Jira tickets & Risk Reviews (batch ${step}/${totalBatches})…`
        );
        const batchRes = await invoke('seedSampleStep', { projectKey, step });
        if (!batchRes?.ok) {
          setSeedError(batchRes?.error || `Seeding stopped at batch ${step}.`);
          setSeeding(false);
          return;
        }
        totalCreated += batchRes.createdCount ?? 0;
        setSeedProgress(step / totalBatches);
      }

      setSeedMessage(
        `${policyNote}Seeded ${totalCreated} payment change tickets (+ linked Risk Reviews) into ${projectKey}. Running drift check…`
      );
      setSeeding(false);
      await runDriftCheck(projectKey);
    } catch (e) {
      setSeedError(String(e));
      setSeeding(false);
    }
  };

  const handleCreateFix = async (rule, breach) => {
    const rowId = `${rule.id}:${breach.key}`;
    setCreatingFix((prev) => ({ ...prev, [rowId]: true }));
    try {
      const res = await invoke('createRemediationTask', {
        projectKey: audit?.projectKey || projectKey,
        breachedKey: breach.key,
        ruleName: rule.name,
        detail: breach.detail,
        requester: breach.requester,
        approvers: breach.approvers,
      });
      if (res?.ok) {
        setCreatedFixes((prev) => ({ ...prev, [breach.key]: res }));
      }
    } finally {
      setCreatingFix((prev) => ({ ...prev, [rowId]: false }));
    }
  };

  const runSingleCheck = async () => {
    setSingleRunning(true);
    setSingleReport(null);
    try {
      setSingleReport(await invoke('runChecks', { ticketKey: singleKey }));
    } catch (e) {
      setSingleReport({ error: String(e) });
    }
    setSingleRunning(false);
  };

  const filteredTickets = (audit?.tickets ?? []).filter((t) => {
    if (ticketFilter === 'all') return true;
    return t.overallStatus === ticketFilter;
  });

  const ruleNamesById = Object.fromEntries((audit?.policy?.rules ?? []).map((r) => [r.id, r.name]));
  const singleRuleNamesById = Object.fromEntries(
    (singleReport?.policy?.rules ?? []).map((r) => [r.id, r.name])
  );

  return (
    <Stack space="space.250">
      {/* Header */}
      <Stack space="space.100">
        <Heading as="h1">Paper Trail</Heading>
        <Text>
          Your policy says one thing. Your tickets show another. Paper Trail compares your written Confluence
          policy against real Jira change history, linked Risk Reviews, and Teamwork Graph code links.
        </Text>
      </Stack>

      {/* Controls */}
      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Inline space="space.150" alignBlock="center" shouldWrap>
            <Textfield
              name="projectKey"
              placeholder="Any Jira project key (e.g. PAY)"
              value={projectKey}
              onChange={(e) => setProjectKey(e.target.value)}
            />
            <Button
              appearance="primary"
              onClick={() => runDriftCheck(projectKey)}
              isDisabled={loading || seeding || !projectKey.trim()}
            >
              {loading ? 'Checking…' : 'Run drift check'}
            </Button>
            <Button
              appearance="default"
              onClick={seedSampleTeam}
              isDisabled={seeding || loading || !projectKey.trim()}
            >
              {seeding ? 'Seeding…' : 'Seed sample payments team'}
            </Button>
          </Inline>
          <Text>
            Works with any Jira project key (defaults to PAY). Audits up to 100 tickets per run, including linked Risk
            Reviews and fix tasks.
          </Text>

          {seeding && (
            <Stack space="space.050">
              <ProgressBar value={seedProgress} />
              <Text>{seedMessage}</Text>
            </Stack>
          )}

          {!seeding && seedMessage && (
            <SectionMessage appearance="success" title="Sample payments team ready">
              <Text>{seedMessage}</Text>
            </SectionMessage>
          )}

          {seedError && (
            <SectionMessage appearance="error" title="Seeding error">
              <Text>{seedError}</Text>
            </SectionMessage>
          )}
        </Stack>
      </Box>

      {/* Loading indicator */}
      {loading && (
        <Inline space="space.100" alignBlock="center">
          <Spinner />
          <Text>Reading Confluence policy, Jira change history, Risk Reviews, and Teamwork Graph…</Text>
        </Inline>
      )}

      {/* Error banner */}
      {audit?.error && (
        <SectionMessage appearance="error" title="Could not run drift check">
          <Text>{audit.error}</Text>
        </SectionMessage>
      )}

      {/* Policy source banner */}
      {audit && !audit.error && (
        <Stack space="space.200">
          {audit.policy?.source === 'confluence' ? (
            <SectionMessage
              appearance="information"
              title={`Active policy: ${audit.policy.pageTitle} (read live from Confluence)`}
            >
              <Text>
                Matched {plural(audit.policy.rules.filter((r) => r.enabled).length, 'rule')} from Confluence · Two-sign-off
                threshold: {formatMoney(audit.policy.threshold)} · Teamwork Graph:{' '}
                {audit.graph?.connected
                  ? `Connected (${plural(audit.graph.linkedPrCount, 'linked PR')}, ${plural(audit.graph.linkedCommitCount ?? 0, 'commit')} found)`
                  : 'Unavailable'}
              </Text>
            </SectionMessage>
          ) : (
            <SectionMessage appearance="warning" title="Using built-in policy defaults">
              <Text>{audit.policy?.warning}</Text>
            </SectionMessage>
          )}

          {audit.counts?.sampleRecordTickets > 0 && (
            <SectionMessage appearance="information" title="Single-user demo mode active for sample tickets">
              <Text>
                {plural(audit.counts.sampleRecordTickets, 'seeded sample ticket')} read requester and approver names
                from each ticket's Change Record block because this site has only one Atlassian user on these tickets.
                Non-sample tickets and multi-user sites always use native Jira reporters and change history.
              </Text>
            </SectionMessage>
          )}

          {/* Summary strip */}
          <Inline space="space.150" shouldWrap>
            <Box xcss={statBoxStyle}>
              <Stack space="space.050">
                <Text>Changes checked</Text>
                <Heading as="h2">{audit.counts.totalChanges}</Heading>
              </Stack>
            </Box>
            <Box xcss={statBoxStyle}>
              <Stack space="space.050">
                <Lozenge appearance="removed">Breach</Lozenge>
                <Heading as="h2">{plural(audit.counts.breachTickets, 'ticket')}</Heading>
              </Stack>
            </Box>
            <Box xcss={statBoxStyle}>
              <Stack space="space.050">
                <Lozenge appearance="success">Clear</Lozenge>
                <Heading as="h2">{plural(audit.counts.clearTickets, 'ticket')}</Heading>
              </Stack>
            </Box>
            <Box xcss={statBoxStyle}>
              <Stack space="space.050">
                <Lozenge appearance="moved">Couldn't check</Lozenge>
                <Heading as="h2">{plural(audit.counts.couldntCheckTickets, 'ticket')}</Heading>
              </Stack>
            </Box>
            <Box xcss={statBoxStyle}>
              <Stack space="space.050">
                <Lozenge appearance="inprogress">Risk reviews</Lozenge>
                <Heading as="h2">{audit.counts.riskReviews} linked</Heading>
              </Stack>
            </Box>
          </Inline>

          {/* Main Tabs */}
          <Tabs id="paper-trail-tabs">
            <TabList>
              <Tab>Drift board ({plural(audit.counts.totalRuleBreaches, 'breach', 'breaches')})</Tab>
              <Tab>All tickets ({audit.counts.totalChanges})</Tab>
              <Tab>Single ticket inspector</Tab>
            </TabList>

            {/* Tab 1: Drift Board by Rule */}
            <TabPanel>
              <Stack space="space.200">
                {audit.ruleBoards.map((rule) => (
                  <Box key={rule.id} xcss={cardStyle}>
                    <Stack space="space.150">
                      <Inline space="space.100" alignBlock="center" shouldWrap>
                        <StatusPill status={rule.status} />
                        <Heading as="h3">{rule.name}</Heading>
                        <Badge appearance={rule.breachCount > 0 ? 'removed' : 'added'}>
                          {rule.breachCount} breach{rule.breachCount === 1 ? '' : 'es'}
                        </Badge>
                      </Inline>
                      <Text>
                        {rule.description} — {rule.clearCount} clear
                        {rule.couldntCheckCount > 0 ? `, ${rule.couldntCheckCount} couldn't check` : ''}.
                      </Text>

                      {rule.breaches.length === 0 ? (
                        <Text>No breaches found for this rule.</Text>
                      ) : (
                        <Stack space="space.100">
                          {rule.breaches.map((b) => {
                            const rowId = `${rule.id}:${b.key}`;
                            const fixTask = createdFixes[b.key] || b.remediationTask;
                            return (
                              <Box key={rowId} xcss={subCardStyle}>
                                <Stack space="space.100">
                                  <Inline space="space.100" alignBlock="center" shouldWrap>
                                    <Lozenge appearance="removed">{b.key}</Lozenge>
                                    <Text>{b.summary}</Text>
                                    <Lozenge>{b.statusName}</Lozenge>
                                    {typeof b.amount === 'number' && (
                                      <Lozenge appearance="default">{formatMoney(b.amount)}</Lozenge>
                                    )}
                                    <IdentityBadge source={b.identitySource} />
                                  </Inline>

                                  <Text>{b.detail}</Text>

                                  <Text>
                                    Raised by: {b.requester} · Approvers:{' '}
                                    {b.approvers.length ? b.approvers.join(', ') : 'None'}
                                    {b.linkedPrs?.length
                                      ? ` · Linked PRs: ${b.linkedPrs.map((p) => p.displayId || p.displayName).join(', ')}`
                                      : ''}
                                  </Text>

                                  <Inline space="space.100" alignBlock="center">
                                    {fixTask ? (
                                      <Lozenge appearance="success">
                                        Fix task created: {fixTask.key}
                                      </Lozenge>
                                    ) : (
                                      <Button
                                        appearance="warning"
                                        isDisabled={Boolean(creatingFix[rowId])}
                                        onClick={() => handleCreateFix(rule, b)}
                                      >
                                        {creatingFix[rowId]
                                          ? 'Creating Jira task…'
                                          : 'Create Jira fix task'}
                                      </Button>
                                    )}
                                  </Inline>
                                </Stack>
                              </Box>
                            );
                          })}
                        </Stack>
                      )}
                    </Stack>
                  </Box>
                ))}
              </Stack>
            </TabPanel>

            {/* Tab 2: All Tickets */}
            <TabPanel>
              <Stack space="space.150">
                <Inline space="space.100" shouldWrap>
                  {[
                    { id: 'all', label: `All (${audit.counts.totalChanges})` },
                    { id: 'breach', label: `Breach (${audit.counts.breachTickets})` },
                    { id: 'clear', label: `Clear (${audit.counts.clearTickets})` },
                    { id: 'couldnt_check', label: `Couldn't check (${audit.counts.couldntCheckTickets})` },
                  ].map((f) => (
                    <Button
                      key={f.id}
                      appearance={ticketFilter === f.id ? 'primary' : 'default'}
                      onClick={() => setTicketFilter(f.id)}
                    >
                      {f.label}
                    </Button>
                  ))}
                </Inline>

                {filteredTickets.map((t) => (
                  <Box key={t.key} xcss={subCardStyle}>
                    <Stack space="space.075">
                      <Inline space="space.100" alignBlock="center" shouldWrap>
                        <StatusPill status={t.overallStatus} />
                        <Lozenge>{t.key}</Lozenge>
                        <Text>{t.summary}</Text>
                        <Lozenge appearance="default">{t.statusName}</Lozenge>
                        <Lozenge appearance="default">{formatMoney(t.amount)}</Lozenge>
                        <IdentityBadge source={t.identitySource} />
                      </Inline>
                      <Text>
                        Raised by: {t.requester} · Approvers:{' '}
                        {t.approvers.length ? t.approvers.join(', ') : 'None'}
                        {t.riskReviews.length
                          ? ` · Risk review: ${t.riskReviews.map((r) => `${r.key} (${r.status})`).join(', ')}`
                          : ''}
                        {t.linkedPrs.length ? ` · PRs: ${t.linkedPrs.length}` : ''}
                      </Text>
                      <Inline space="space.100" shouldWrap>
                        {Object.entries(t.ruleResults).map(([ruleId, r]) => (
                          <Inline key={ruleId} space="space.050" alignBlock="center">
                            <StatusPill status={r.status} />
                            <Text>{ruleNamesById[ruleId] ?? ruleId}</Text>
                          </Inline>
                        ))}
                      </Inline>
                    </Stack>
                  </Box>
                ))}
              </Stack>
            </TabPanel>

            {/* Tab 3: Single Ticket Inspector */}
            <TabPanel>
              <Stack space="space.150">
                <Text>
                  Inspect one ticket against your active Confluence policy, Jira change history, linked Risk Reviews,
                  and Teamwork Graph pull requests.
                </Text>
                <Inline space="space.100" alignBlock="center" shouldWrap>
                  <Textfield
                    name="singleKey"
                    placeholder={`${projectKey.trim().toUpperCase() || 'PAY'}-1`}
                    value={singleKey}
                    onChange={(e) => setSingleKey(e.target.value)}
                  />
                  <Button
                    appearance="primary"
                    onClick={runSingleCheck}
                    isDisabled={singleRunning || !singleKey.trim()}
                  >
                    {singleRunning ? 'Checking…' : 'Inspect ticket'}
                  </Button>
                </Inline>

                {singleReport?.error && (
                  <SectionMessage appearance="error">
                    <Text>{singleReport.error}</Text>
                  </SectionMessage>
                )}

                {singleReport?.ticketAudit && (
                  <Box xcss={cardStyle}>
                    <Stack space="space.150">
                      <Inline space="space.100" alignBlock="center" shouldWrap>
                        <StatusPill status={singleReport.ticketAudit.overallStatus} />
                        <Heading as="h3">
                          {singleReport.ticketAudit.key}: {singleReport.ticketAudit.summary}
                        </Heading>
                        <Lozenge appearance="default">{singleReport.ticketAudit.statusName}</Lozenge>
                        <Lozenge appearance="default">{formatMoney(singleReport.ticketAudit.amount)}</Lozenge>
                        <IdentityBadge source={singleReport.ticketAudit.identitySource} />
                      </Inline>

                      <Text>
                        Raised by: {singleReport.ticketAudit.requester} · Approvers:{' '}
                        {singleReport.ticketAudit.approvers.length
                          ? singleReport.ticketAudit.approvers.join(', ')
                          : 'None'}
                        {singleReport.ticketAudit.riskReviews.length
                          ? ` · Risk review: ${singleReport.ticketAudit.riskReviews
                              .map((r) => `${r.key} (${r.status})`)
                              .join(', ')}`
                          : ' · Risk review: None linked'}
                      </Text>

                      <Stack space="space.100">
                        {Object.entries(singleReport.ticketAudit.ruleResults).map(([id, r]) => (
                          <Box key={id} xcss={subCardStyle}>
                            <Stack space="space.050">
                              <Inline space="space.100" alignBlock="center" shouldWrap>
                                <StatusPill status={r.status} />
                                <Text>{singleRuleNamesById[id] ?? id}</Text>
                              </Inline>
                              <Text>{r.detail}</Text>
                            </Stack>
                          </Box>
                        ))}

                        <Box xcss={subCardStyle}>
                          <Stack space="space.050">
                            <Inline space="space.100" alignBlock="center" shouldWrap>
                              <StatusPill status={singleReport.ticketAudit.graphStatus} />
                              <Text>Linked code changes (Teamwork Graph)</Text>
                            </Inline>
                            <Text>
                              {singleReport.ticketAudit.linkedPrs?.length
                                ? `Found ${plural(singleReport.ticketAudit.linkedPrs.length, 'linked PR')}: ${singleReport.ticketAudit.linkedPrs
                                    .map((p) => p.displayId || p.displayName)
                                    .join(', ')}${
                                    singleReport.ticketAudit.linkedCommits?.length
                                      ? ` · ${plural(singleReport.ticketAudit.linkedCommits.length, 'commit')}: ${singleReport.ticketAudit.linkedCommits
                                          .map((c) => `${c.displayId} ("${c.message}")`)
                                          .join(', ')}`
                                      : ''
                                  }`
                                : singleReport.ticketAudit.graphDetail}
                            </Text>
                          </Stack>
                        </Box>
                      </Stack>
                    </Stack>
                  </Box>
                )}
              </Stack>
            </TabPanel>
          </Tabs>
        </Stack>
      )}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
