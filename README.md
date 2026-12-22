# Paper Trail

**Your policy says one thing. Your tickets show another. Paper Trail finds the gap before the auditor does.**

A Forge app for Jira and Confluence, built for Codegeist 2026.

[**Demo video**](https://youtu.be/0I97T80hRKs) · [**Install Paper Trail**](https://developer.atlassian.com/console/install/b97b905a-11a9-4f81-91bf-f9c6b3248615?signature=AYABeBuaZLj1YsY2%2BcYxMw8Ocw8AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB9tY49y8qakxHx0t8vxjAhQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDO2VNQEAo2fq6CDJaQIBEIA7XaUqX6%2Bgkcc3QkhDNHewPWE32gt7U2HImzL0r07cFcF%2FB0q1kIz2vwtNXWATJRp4uxgOGssbeD3yyl0AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHu8MWS%2B4hmvNhungUwKq7NAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM3YWlyqxSOqfHfoKAAgEQgDvfs%2FN4IuzC8EeEW9%2BlrYZY0Cch8vWjNWaoDa3s2LLBkD9%2FSgzxCsbAk14C9tIsj2ApsbvMPjN%2BV5EO9gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEASlOj0CfQxxYVFFyw%2BwGQ74AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAx1GNhH0oFGUcjHeI8CARCAO1zUyi83i7mh0%2BxKKCeYfz1ZppxNPV4jUuxYXQu2d2o3EvMigGkmKuIjd5x2a%2F11B7fH2QJ1VsB%2B4Xh4AgAAAAAMAAAQAAAAAAAAAAAAAAAAAIMfG3NeTnDolH4mlvYh3gb%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIsZVSUIE0E%2Fz1JvPs3ewq7tnQ5OehoznpFY6r13sDAcQEkaNcbIlvRr%2FYrSULQJj06SsK4T0K0m9MNYo6xIG983pA%3D&product=jira&product=confluence) · [The claim we're testing](#does-it-actually-work) · [Limitations](#limitations)

---

## The problem

Picture a payments team at a fintech or bank — led by a head of payments ops or compliance lead the week before a **SOX 404**, **PCI-DSS**, or **SOC 2** audit. Their Confluence policy page says: *"Anyone who raises a payment change cannot approve it."*

Six months later, an auditor pulls the history. Seven changes were raised and approved by the same person, or shipped before Risk signed off. Nobody lied. The rule just lived on a page, and the work happened in Jira, and nothing ever compared the two.

This gets worse with AI. Rovo and other agents read your Confluence pages as the truth. If the page and the real work have drifted apart, the agent will confidently tell you everything is fine.

## What Paper Trail does

1. **Reads your live Confluence policy.** It fetches your `Payments Change Policy` page from Confluence, toggles its three built-in rules on or off via keyword matching, and extracts the dollar limit directly from the two-sign-offs rule sentence.
2. **Checks what actually happened.** It looks at each Jira change's real history: who raised it, who approved it, how much it was for, and whether any linked Risk Review was approved *before* the change was marked Done.
3. **Shows you the gap.** A drift board lists every rule, every change that broke it, who was involved, and when. One click creates a linked Jira task to fix it.

**How this is different from audit-log apps:** plenty of apps already record who changed what in Jira. Paper Trail goes a step further. It compares that history with the rules your team wrote down and tells you where they don't match.

You can also ask the **Paper Trail agent in Rovo** things like *"Which changes in PAY broke our payments policy, and who should fix them?"* — and because both policy checks are exposed org-wide via Forge's **`rovo:mcp`** module, any custom agent built in Rovo Studio (or approved MCP client) can run Paper Trail's check before marking work Done.

## The rules it checks (version 1)

- **No self-approval.** The person who raised a change can't be the one who approved it.
- **Big changes need two sign-offs.** Changes above the dollar limit in your Confluence policy need two different approvers.
- **No finishing without risk sign-off.** A change can't be marked Done without a linked Risk Review approved *before* the change was finished.
- **No code commits after approval (Teamwork Graph).** Once a Jira ticket is approved, no new non-merge code commits may be created on its linked GitHub/Bitbucket pull requests without fresh sign-off. *(Checked via a registered Teamwork Graph Persisted Cypher query traversing `JiraWorkItem → ExternalPullRequest → ExternalCommit`; returns **Couldn't check** on sites without a connected repo.)*

## Three honest answers

Every rule check ends in one of three results:

- **Breach.** We found a change that broke the rule, and here it is.
- **Clear.** We checked everything and found nothing.
- **Couldn't check.** We didn't get the data we needed, so we won't pretend it's fine.

A compliance tool that says "all clear" when it actually saw nothing is worse than no tool. So Paper Trail always tells you which one it is.

## Try it in two minutes (for judges)

1. Install Paper Trail from the install link above onto your Atlassian test site.
2. Open Paper Trail, enter any Jira project key (defaults to `PAY`), and click **Seed sample payments team**. This creates a real Confluence policy page, 25 real Jira change tickets, and 17 real linked Risk Review tickets on your site that you can open and inspect. *(Note: because a fresh test site only has one Atlassian user, seeded `paper-trail-sample` tickets store simulated team requester/approver names in a visible `Change Record` block and clearly badge them on screen. Non-sample tickets and multi-user sites always use native Jira reporters and change history.)*
3. Click **Run drift check** and inspect the drift board, all-tickets view, and single-ticket inspector. *(On sites without GitHub or Bitbucket connected, Rule 4 honestly shows **Couldn't check** rather than faking Clear.)*
4. Open Rovo, pick the **Paper Trail** agent (or attach Paper Trail's MCP tools to your own custom agent in Rovo Studio), and ask: *"Which changes broke our payments policy, and who should fix them?"*

**Permissions the app asks for** (all declared in [`manifest.yml`](manifest.yml); the app runs on Atlassian and sends no data anywhere else):
- **Jira:** read tickets and users (`read:jira-work`, `read:jira-user`), and create tickets and links (`write:jira-work`), used by the sample seeder and the "Create Jira fix task" button.
- **Confluence:** read spaces and pages (`read:space:confluence`, `read:page:confluence`), and create pages (`write:page:confluence`), used only to seed the sample policy page.
- **Teamwork Graph:** read Jira issues, external pull requests, external commits, repositories, and Atlassian users (`read:graph:issue:jira`, `read:graph:pull-request:external`, `read:graph:commit:external`, `read:graph:repository:external`, `read:graph:user:atlassian`), used to follow Jira tickets to linked pull requests and inspect commit timestamps against Jira approval timestamps.

Paper Trail must be installed in Jira. Installing it in Confluence too is optional but recommended: without Confluence it falls back to the built-in sample rules and says so on screen.

## How it works, simply

- **The policy** comes live from your Confluence `Payments Change Policy` page (using keyword matching for the four built-in rules and sentence-scoped dollar-threshold extraction).
- **What happened** comes from each Jira ticket's real changelog history — who moved it to `Approved`, when it was marked `Done`, and when linked Risk Reviews were approved.
- **Ticket-to-risk links** come from Jira issue links (2-hop status + timestamp checks).
- **Ticket-to-code-commit verification** comes from **Atlassian's Teamwork Graph**: curated query `jiraWorkItemLinkedExternalPullRequests` finds linked GitHub/Bitbucket PRs, and a registered **Persisted Cypher query** (`86169d2b-e59e-4610-aca6-bb151f40d829`) traverses `JiraWorkItem → ExternalPullRequest → ExternalCommit` to compare actual commit `createdAt` timestamps against Jira's approval timestamp (excluding normal PR merge commits to prevent false alarms).
- **The explaining & org-wide tools** run through **Rovo**: a dedicated Paper Trail Rovo agent plus **`rovo:mcp`** tool exposure so any custom agent in Rovo Studio can call Paper Trail's deterministic checks.

The core Jira/Confluence rules work on every site. When a repository is connected, Rule 4 enforces code-commit integrity across Confluence → Jira → GitHub/Bitbucket via Teamwork Graph.

## Does it actually work?

We wrote our claim down before running a single test, so we can't quietly move the goalposts later.

**Claim (written 27 November 2026, before any test):**
If you ask plain Rovo, with no Paper Trail, which changes broke the payments policy, it will miss most of the planted breaches that you can only spot by following two or more links. Paper Trail will catch at least 6 of the 7 planted breaches, with no false alarms on the clean tickets.

**How we'd know we were wrong:** if plain Rovo catches 4 or more of the 7 breaches, the claim has failed, and we'll say so here.

**The control test:** we also run plain Rovo a second way, handing it the linked tickets directly instead of making it find them. If it suddenly does much better, the problem was never intelligence. It was finding the right context, which is exactly what Paper Trail's deterministic context assembly fixes. If it doesn't improve, we'll report that too.

**Results — 21 December 2026 clean 3-way run on `PAY2` (fixed seeder: Risk Reviews approved *before* `Done`; 25 changes + 17 linked Risk Reviews + live Confluence policy):**

| Setup | Breaches caught (of 7) | False alarms (of 18 clean) | Work / notes |
|---|---:|---:|---|
| Plain Rovo, finds context itself | **6 / 7** | **0 / 18** | 21 reasoning steps; missed `PAY2-4` (`$42,000`, 1 approver, *Selected for Development*) |
| Plain Rovo, handed the links (control) | **6 / 7** | **0 / 18** | 18 reasoning steps; also excluded `PAY2-4` by treating `Done` as the only release gate |
| **Paper Trail (Drift Board + Rovo Agent)** | **7 / 7** | **0 / 18** | Single deterministic tool call; flags `PAY2-4`, names fixers, discloses sample records, one-click Jira fix tasks |

**Honest verdict on our pre-registered claim:**
- **Our original recall claim failed — and we report it openly.** We predicted Plain Rovo would catch fewer than 4 of 7 breaches; on the clean `PAY2` dataset it caught **6 / 7 with 0 / 18 false alarms** on its own.
- **What the test actually proved instead:** Plain Rovo is capable, but it required **18–21 search/reasoning steps** and made a **subjective judgment call** on `PAY2-4` (excluding a `$42,000` single-approver change because it wasn't `Done` yet). Paper Trail turns the team's Confluence policy into a **repeatable, deterministic audit** in a single call (**7 / 7, 0 false alarms**), adds one-click Jira remediation tasks, exposes both checks to any Rovo Studio agent via `rovo:mcp`, and checks **post-approval GitHub commits via Teamwork Graph Persisted Cypher** (verified live on `paper-trail-dev` `PAY-1`).

<details>
<summary><strong>Earlier run history (1 December 2026 on <code>PAY</code> — and the Rule 3 timing fix it triggered)</strong></summary>

On our first run (`PAY`, 1 December 2026), the original seeder had approved and linked each Risk Review ~2 seconds *after* marking the change `Done`:
- **Plain Rovo (finds context itself):** `6 / 7` planted breaches caught, plus flagged **13 of the 18** clean `Done` tickets as timing breaches.
- **Plain Rovo (handed the links):** `7 / 7` caught, `0 / 18` flagged.
- **Paper Trail v1 (before 6 Dec fix):** `7 / 7` caught, `0 / 18` flagged — because v1 only checked whether an approved Risk Review was linked *now*, not *before* `Done`.

An outside review pointed out that Plain Rovo's 13 flags were arguably right under a strict reading of Rule 3. On 6 December 2026 we upgraded Rule 3 in [`src/rules.js`](src/rules.js) to compare Jira changelog timestamps (requiring Risk Review approval *before* `Done`, returning `Couldn't check` if history is missing). Re-running Paper Trail on `PAY` immediately flagged **20 of 25 tickets** (the 7 planted + the exact 13 post-hoc sign-offs), and we fixed the seeder before running the clean `PAY2` benchmark above. Full timeline in [`docs/DECISIONS.md`](docs/DECISIONS.md).

</details>

## Automated tests

Run `npm test` (uses Node's built-in `node:test` runner with zero external test dependencies) to verify Confluence policy parsing, sentence-scoped dollar-threshold extraction, all 4 rule checks (including Risk Review timestamp ordering, Teamwork Graph post-approval commit detection with merge-commit exclusion, and `Couldn't check` fallbacks), and single-user sample change-record gating.

## Limitations

- **The test cases are planted.** They're realistic, but they're not a real company's history. Real teams will have messier data.
- **The test is small.** Seven breaches is enough to show a pattern, not to prove a percentage.
- **Two-sign-off recording format.** Rule 2 counts distinct users who moved a ticket into an `Approved` status in Jira history. Teams that record second approvals in Jira Service Management approvals, an `Approvers` custom field, or comments would need those sources added.
- **100-ticket cap per audit.** Each run fetches up to 100 Jira issues in the project (which includes change tickets, linked Risk Reviews, and remediation tasks), and checks the whole project without a date-range filter.
- **It checks when you ask.** Atlassian only lets this kind of app read Teamwork Graph and user-scoped data on behalf of the active user, so Paper Trail checks when someone opens it or asks Rovo. It doesn't scan overnight on its own.
- **Four built-in rule types.** Policy reading toggles four built-in rules via keyword matching plus a sentence-scoped dollar threshold; rules written in unusual phrasing may not match yet.
- **Teamwork Graph access is still in Preview.** Rule 4 requires a connected GitHub or Bitbucket repository linked to Jira tickets. On sites without a connected repo, Rule 4 reports "Couldn't check", not a false "Clear".

## Built for Codegeist 2026

- **Category:** Apps for Specialized Industries (finance)
- **Built with:** Forge (`Runs on Atlassian` eligible, zero external egress), Jira, Confluence, Rovo Agent + `rovo:mcp` org-wide tools, Teamwork Graph (Curated Queries + Persisted Cypher), and GitHub/Bitbucket when connected

## Status

- [x] [Day 1 test](docs/DAY-1.md): can we follow a ticket to its code reviews and reviewers?
- [x] Sample payments team seeder (chunked, idempotent, chronological Risk Review order)
- [x] 4 deterministic rule checks (including Risk Review timestamp order & Teamwork Graph Persisted Cypher post-approval commit check)
- [x] Paper Trail agent in Rovo + `rovo:mcp` org-wide reusable tools
- [x] Automated unit test suite (`npm test`, 9/9 passing) and pinned Forge dependency versions
- [x] Initial 3-way Rovo test (`PAY`) + live Rule 3 timing verification (`PAY` & `PAY2`)
- [x] Full 3-way Rovo benchmark re-run on `PAY2` (21 Dec 2026)
- [x] Fresh install tested on a second site (`one-atlas-hpul.atlassian.net`)
- [x] Public install link added above
- [x] Demo video (https://youtu.be/0I97T80hRKs)
