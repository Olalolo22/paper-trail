import React, { useState } from 'react';
import ForgeReconciler, {
  Button,
  Heading,
  Lozenge,
  SectionMessage,
  Stack,
  Text,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const STATUS_LOOK = {
  breach: { appearance: 'removed', label: 'Breach' },
  clear: { appearance: 'success', label: 'Clear' },
  couldnt_check: { appearance: 'moved', label: "Couldn't check" },
  ok: { appearance: 'inprogress', label: 'Data found' },
};

const App = () => {
  const [ticketKey, setTicketKey] = useState('');
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState(null);

  const run = async () => {
    setRunning(true);
    setReport(null);
    try {
      setReport(await invoke('runChecks', { ticketKey }));
    } catch (e) {
      setReport({ error: String(e) });
    }
    setRunning(false);
  };

  return (
    <Stack space="space.200">
      <Heading as="h1">Paper Trail: Day 1 checks</Heading>
      <Text>
        Enter a Jira ticket. Paper Trail checks who raised it, who approved it, and whether it can follow the
        ticket to its code changes.
      </Text>
      <Textfield
        name="ticketKey"
        placeholder="PAY-1"
        value={ticketKey}
        onChange={(e) => setTicketKey(e.target.value)}
      />
      <Button appearance="primary" onClick={run} isDisabled={running || !ticketKey}>
        {running ? 'Checking…' : 'Run checks'}
      </Button>

      {report?.error && (
        <SectionMessage appearance="error">
          <Text>{report.error}</Text>
        </SectionMessage>
      )}

      {report?.checks?.map((check, i) => {
        const look = STATUS_LOOK[check.status] ?? STATUS_LOOK.couldnt_check;
        return (
          <Stack key={i} space="space.050">
            <Text>
              <Lozenge appearance={look.appearance}>{look.label}</Lozenge> {check.label}
            </Text>
            <Text>{check.detail}</Text>
          </Stack>
        );
      })}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
