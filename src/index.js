import Resolver from '@forge/resolver';
import { runDayOneChecks } from './checks';

const resolver = new Resolver();

// Called by the Paper Trail page in Jira.
resolver.define('runChecks', async ({ payload, context }) => {
  const ticketKey = String(payload?.ticketKey ?? '').trim().toUpperCase();
  if (!ticketKey) return { error: 'Enter a ticket key, for example PAY-1.' };
  return runDayOneChecks(ticketKey, context?.cloudId);
});

export const handler = resolver.getDefinitions();

// Called by the Paper Trail agent in Rovo. Keep the reply small: Rovo gives up
// on large or slow responses.
export async function checkTicketAction(payload, requestContext) {
  const ticketKey = String(payload?.ticketKey ?? '').trim().toUpperCase();
  if (!ticketKey) return { error: 'No ticket key given.' };
  const { checks } = await runDayOneChecks(ticketKey, requestContext?.cloudId ?? payload?.context?.cloudId);
  return {
    ticketKey,
    checks: checks.map(({ status, label, detail }) => ({ status, label, detail })),
  };
}
