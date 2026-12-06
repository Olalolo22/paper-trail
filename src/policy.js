import api, { route } from '@forge/api';

export const POLICY_PAGE_TITLE = 'Payments Change Policy';

export const DEFAULT_THRESHOLD = 10000;

export const SAMPLE_POLICY_STORAGE_HTML = [
  '<h1>Payments Change Policy</h1>',
  '<p>Every production payment change tracked in Jira (project PAY) must follow these four controls. Paper Trail compares this policy directly against Jira change history, linked Risk Reviews, and Teamwork Graph code commits.</p>',
  '<h2>1. No self-approval</h2>',
  '<p>Anyone who raises a payment change cannot approve it. The person who creates or requests a ticket must not be one of its approvers.</p>',
  '<h2>2. Big changes need two sign-offs</h2>',
  '<p>Any payment change above <strong>$10,000</strong> requires approval from at least <strong>two different approvers</strong> before release.</p>',
  '<h2>3. No finishing without risk sign-off</h2>',
  '<p>No payment change may be marked <strong>Done</strong> without a linked <strong>Risk Review</strong> ticket that is itself in an <strong>Approved</strong> or <strong>Done</strong> status beforehand.</p>',
  '<h2>4. No code commits after approval</h2>',
  '<p>Once a payment change is approved in Jira, no new <strong>code commits</strong> may be pushed to its linked pull requests without fresh sign-off (checked via Teamwork Graph when GitHub or Bitbucket is connected).</p>',
].join('');

export function stripHtml(html) {
  return String(html ?? '')
    .replace(/<\/(p|h[1-6]|li|tr|div|br)\s*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

const DOLLAR_AMOUNT_RE = /\$\s*([\d,]+(?:\.\d+)?)\s*(k)?\b/i;
const TWO_SIGNOFFS_RE =
  /two\s+(different\s+)?(sign[- ]?offs?|approvers?|reviews?)|dual\s+approv|second\s+sign[- ]?off/i;
const TWO_SIGNOFFS_HEADING_RE =
  /two\s+(different\s+)?(sign[- ]?offs?|approvers?|reviews?)|dual\s+approv|second\s+sign[- ]?off|big\s+changes/i;
const POST_APPROVAL_COMMIT_RE =
  /(code\s+)?commits?\s+(pushed\s+)?after\s+approv|code\s+(changes?|modif\w+|pushed)\s+after\s+approv|no\s+(new\s+)?(code\s+)?commits?\b/i;

function parseDollarValue(match) {
  if (!match) return null;
  const num = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(num) || num <= 0) return null;
  return match[2] ? num * 1000 : num;
}

// Extract the two-sign-offs dollar threshold from the relevant sentence or section
// instead of blindly grabbing the first "$" anywhere on the Confluence page.
export function extractPolicyThreshold(text) {
  const clean = String(text ?? '').trim();
  if (!clean) return DEFAULT_THRESHOLD;

  const segments = clean
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // 1. Prefer a sentence that explicitly mentions both two sign-offs and a dollar figure.
  for (const seg of segments) {
    if (TWO_SIGNOFFS_RE.test(seg)) {
      const val = parseDollarValue(seg.match(DOLLAR_AMOUNT_RE));
      if (val !== null) return val;
    }
  }

  // 2. Otherwise check the sentence immediately after a two-sign-offs / "big changes" heading.
  for (let i = 0; i < segments.length - 1; i++) {
    if (TWO_SIGNOFFS_HEADING_RE.test(segments[i])) {
      const val = parseDollarValue(segments[i + 1].match(DOLLAR_AMOUNT_RE));
      if (val !== null) return val;
    }
  }

  // 3. Fallback: first dollar amount on the page (or default).
  const fallback = parseDollarValue(clean.match(DOLLAR_AMOUNT_RE));
  return fallback ?? DEFAULT_THRESHOLD;
}

// Parse built-in rules and dollar threshold from a Confluence policy page using keyword matching.
export function parsePolicyText(text) {
  const clean = String(text ?? '').trim();
  const lower = clean.toLowerCase();

  // Rule 1: No self-approval
  const selfApprovalEnabled =
    !clean ||
    /self[- ]approv|cannot approve|must not.*approv|different person.*approv|who raises.*approv/.test(lower);

  // Rule 2: Two sign-offs above a dollar threshold
  const twoSignoffsEnabled = !clean || TWO_SIGNOFFS_RE.test(lower);
  const threshold = extractPolicyThreshold(clean);

  // Rule 3: No finishing without risk sign-off
  const riskSignoffEnabled =
    !clean ||
    /risk\s+(sign[- ]?off|review)|linked\s+risk/.test(lower);

  // Rule 4: No code commits after approval (via Teamwork Graph PR -> Commit traversal)
  const postApprovalCommitsEnabled = !clean || POST_APPROVAL_COMMIT_RE.test(clean);

  const formattedThreshold = `$${threshold.toLocaleString('en-US')}`;

  return {
    threshold,
    rules: [
      {
        id: 'no-self-approval',
        name: 'No self-approval',
        enabled: selfApprovalEnabled,
        description: 'The person who raised a change cannot also be the one who approved it.',
      },
      {
        id: 'two-signoffs',
        name: `Big changes need two sign-offs (> ${formattedThreshold})`,
        enabled: twoSignoffsEnabled,
        threshold,
        description: `Changes above ${formattedThreshold} require approval from two different approvers.`,
      },
      {
        id: 'risk-signoff',
        name: 'No finishing without risk sign-off',
        enabled: riskSignoffEnabled,
        description: 'A change cannot be marked Done without a linked Risk Review approved before it was finished.',
      },
      {
        id: 'no-commits-after-approval',
        name: 'No code commits after approval (Teamwork Graph)',
        enabled: postApprovalCommitsEnabled,
        description:
          'No non-merge code commits may be created on linked pull requests after the Jira ticket was approved.',
      },
    ],
  };
}

function defaultPolicy(warning) {
  const parsed = parsePolicyText(stripHtml(SAMPLE_POLICY_STORAGE_HTML));
  return {
    source: 'fallback',
    pageId: null,
    pageTitle: POLICY_PAGE_TITLE,
    pageUrl: null,
    spaceId: null,
    threshold: parsed.threshold,
    rules: parsed.rules,
    warning,
  };
}

// Reads the written Payments Change Policy page from Confluence (v2 REST API).
// Falls back honestly with a visible warning if Confluence isn't connected or no policy page exists yet.
export async function loadPolicy(preferredTitle = POLICY_PAGE_TITLE) {
  try {
    // 1. Try exact title match first.
    let res = await api.asUser().requestConfluence(
      route`/wiki/api/v2/pages?title=${preferredTitle}&body-format=storage&limit=5`
    );

    if (res.status === 401 || res.status === 403 || res.status === 404) {
      return defaultPolicy(
        `Confluence is not connected to Paper Trail yet (HTTP ${res.status}). Using built-in default rules until Confluence is linked.`
      );
    }
    if (!res.ok) {
      return defaultPolicy(`Couldn't read Confluence policy (HTTP ${res.status}). Using built-in default rules.`);
    }

    let data = await res.json();
    let page = data.results?.[0];

    // 2. If exact title wasn't found, scan recent pages for anything titled *policy* or *payment*.
    if (!page) {
      res = await api.asUser().requestConfluence(
        route`/wiki/api/v2/pages?body-format=storage&limit=50&sort=-modified-date`
      );
      if (res.ok) {
        data = await res.json();
        page = (data.results ?? []).find((p) =>
          /policy|payment|change\s+control|approval/i.test(p.title ?? '')
        );
      }
    }

    if (!page) {
      return defaultPolicy(
        `No "${preferredTitle}" page found in Confluence yet. Click "Seed sample payments team" to create one, or create a page with "Policy" in the title.`
      );
    }

    const storageHtml = page.body?.storage?.value ?? '';
    const plainText = stripHtml(storageHtml);
    const parsed = parsePolicyText(plainText);

    return {
      source: 'confluence',
      pageId: page.id,
      pageTitle: page.title,
      pageUrl: page._links?.webui ? `/wiki${page._links.webui}` : null,
      spaceId: page.spaceId ?? null,
      threshold: parsed.threshold,
      rules: parsed.rules,
      excerpt: plainText.slice(0, 400),
      warning: null,
    };
  } catch (e) {
    return defaultPolicy(
      `Couldn't reach Confluence (${String(e?.message ?? e)}). Using built-in default rules.`
    );
  }
}

// Creates (or reuses) the sample Payments Change Policy page in Confluence.
export async function ensureSamplePolicyPage() {
  try {
    // Check if it already exists.
    const existingRes = await api.asUser().requestConfluence(
      route`/wiki/api/v2/pages?title=${POLICY_PAGE_TITLE}&limit=5`
    );
    if (existingRes.status === 401 || existingRes.status === 403) {
      return {
        ok: false,
        skipped: true,
        reason: `Confluence is not connected on this site (HTTP ${existingRes.status}). Seeded Jira tickets will still run against the default rules.`,
      };
    }
    if (existingRes.ok) {
      const existingData = await existingRes.json();
      if (existingData.results?.length) {
        const page = existingData.results[0];
        return {
          ok: true,
          created: false,
          pageId: page.id,
          pageTitle: page.title,
          pageUrl: page._links?.webui ? `/wiki${page._links.webui}` : null,
        };
      }
    }

    // Pick a space: prefer a global space, fall back to any space (e.g. personal space on fresh dev sites).
    const spacesRes = await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=25`);
    if (!spacesRes.ok) {
      return { ok: false, skipped: true, reason: `Couldn't list Confluence spaces (HTTP ${spacesRes.status}).` };
    }
    const spacesData = await spacesRes.json();
    const spaces = spacesData.results ?? [];
    if (spaces.length === 0) {
      return { ok: false, skipped: true, reason: 'No Confluence spaces found on this site.' };
    }
    const targetSpace = spaces.find((s) => s.type === 'global') ?? spaces[0];

    const createRes = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        spaceId: targetSpace.id,
        status: 'current',
        title: POLICY_PAGE_TITLE,
        body: {
          representation: 'storage',
          value: SAMPLE_POLICY_STORAGE_HTML,
        },
      }),
    });

    if (!createRes.ok) {
      const errText = await createRes.text();
      return {
        ok: false,
        skipped: true,
        reason: `Couldn't create Confluence policy page (HTTP ${createRes.status}): ${errText.slice(0, 160)}`,
      };
    }

    const created = await createRes.json();
    return {
      ok: true,
      created: true,
      pageId: created.id,
      pageTitle: created.title,
      spaceName: targetSpace.name,
      pageUrl: created._links?.webui ? `/wiki${created._links.webui}` : null,
    };
  } catch (e) {
    return {
      ok: false,
      skipped: true,
      reason: `Confluence unavailable (${String(e?.message ?? e)}).`,
    };
  }
}
