# Decisions log

Every change to the plan goes here, with the date and the reason. This is how we keep the claim in the README honest: if we move the goalposts, it shows up here.

## 27 November 2026

- **Claim written before any testing.** See "Does it actually work?" in the README.
- **Core checks use Jira directly, not Teamwork Graph.** Judges may install on a site with no code repository connected, so the main rule checks have to work with Jira and Confluence alone. The graph adds code-review links when they're available.
- **Three results, always.** Every check ends as Breach, Clear, or Couldn't check. An empty or failed answer is never shown as Clear.
- **Rovo explains, the app checks.** Rovo gives up on slow or large replies, so the heavy checking happens in the app and the agent gets a short summary.
- **Approvals come from each ticket's change history.** Plain Jira has no built-in approvals, so "approved" means "someone moved the ticket into an approved status".

### Day 1 test results (`paper-trail-dev.atlassian.net`, ticket `PAY-1`, PR `Olalolo22/paper-trail#1`)

| Question | What happened | What we'll do |
|---|---|---|
| 1. Graph connection | **Connected.** Both Teamwork Graph queries ran cleanly with no permission errors. Core Jira checks also worked and caught the self-approval breach on `PAY-1` (*"Olamide Suleiman raised this ticket and also moved it to 'Approved'"*). | Keep Teamwork Graph enabled as the code-review layer. |
| 2. Ticket to code changes | **Worked!** After connecting GitHub (`GitHub for Atlassian`), `jiraWorkItemLinkedExternalPullRequests` returned **1 linked code change** for `PAY-1` (`Olalolo22/paper-trail#1`). | Use `jiraWorkItemLinkedExternalPullRequests` to follow tickets to linked PRs when a repo is connected. |
| 3. Reviewers and approvals | **Returned 0 PRs.** `atlassianUserPullRequests` returned `0` pull requests for the Jira approver even though the same person opened PR #1 on GitHub (likely because the GitHub account `Olalolo22` and Atlassian account aren't identity-mapped in Teamwork Graph, or the query only matches linked identities). | Don't rely on `atlassianUserPullRequests` alone; inspect reviewers/authors directly from the linked `ExternalPullRequest` nodes (or treat missing identity links as `Couldn't check`, never `Clear`). |
| 4. Fresh install on a second site | **Passed** on `one-atlas-hpul.atlassian.net` (official Rovo-enabled Forge demo site). Caught a real default-workflow edge case: standard Kanban projects don't have a custom `Approved` status, so we added graceful fallbacks in `src/seeder.js` (`Done` for Risk Reviews, `In Progress` for approved changes). After that fix, fresh seed + drift check hit **7/7 breaches, 18/18 clean, 0 false alarms** with zero workflow customization. | Keep default-workflow fallbacks so judges can install and seed on any standard Jira project. |
| How long until a new ticket shows up in the graph? | **Under 1 minute.** PR #1 appeared in both Jira dev-status and Teamwork Graph within ~30–60 seconds of connecting GitHub. | Fast enough for real-time checks in the app and Rovo agent. |

## 1 December 2026

- **Rovo testing moved to an official Forge demo site (`one-atlas-hpul.atlassian.net`).** Free Cloud Developer Bundle sites (`paper-trail-dev.atlassian.net`) do not activate Rovo Chat; `forge site provision` + `forge install --demo-site` gave us a second clean site with Rovo Chat enabled and simultaneously verified fresh-site install (Day 1 Question #4).
- **3-way benchmark completed honestly (pre-registered recall claim failed, control test succeeded):**
  - **Plain Rovo (finds context itself):** caught **6/7** breaches (missed `PAY-4`), **13/18** false alarms (flagged all 13 clean `Done` tickets because the seeder linked Risk Reviews ~2s after moving tickets to `Done`). Because Plain Rovo caught >= 4 breaches, our pre-registered recall claim failed and is reported honestly in `README.md`.
  - **Plain Rovo (handed the links — control):** caught **7/7** breaches, **0/18** false alarms — confirming that structured context assembly, not LLM intelligence, is the bottleneck.
  - **Paper Trail (Drift Board + Rovo Agent):** caught **7/7** breaches, **0/18** false alarms, deterministic every run, with one-click Jira remediation tasks.
- **Seeder chronological ordering fixed after the benchmark.** Updated `src/seeder.js` so Risk Reviews are created, transitioned, and linked *before* marking payment change tickets `Done` on future installs (leaving the original benchmark result intact and disclosed).




## 1 December 2026: the 13 "false alarms" may not be false

An outside review pointed out that on the benchmark site, the seeder marked each clean change `Done` about 2 seconds *before* linking its approved Risk Review. Read strictly, "no finishing without risk sign-off" means the sign-off must exist before Done, so plain Rovo's 13 flags were arguably correct. Paper Trail only checks whether an approved Risk Review is linked at the time of the check, so it would pass a sign-off added after the fact. We've kept the original numbers, labelled them as debatable in the README, and listed the missing order check as a limitation. The seeder fix (Risk Review first, then Done) is already in place for new sites.

## 6 December 2026: closed the risk sign-off order gap and verified live

We implemented the strict timestamp order check for Rule 3 in `src/rules.js` (deployed to `development` v3.4.0 and `production` v2.1.0): Paper Trail now reads Jira changelog history for both the change ticket (latest transition to `Done`) and each linked approved Risk Review (first transition to an approved/done status), flagging sign-offs approved *after* `Done` as breaches and returning `Couldn't check` if history can't confirm the order.

Verified live on `one-atlas-hpul.atlassian.net`:
- **Original `PAY` (seeded before the seeder fix):** `25` changes checked · `20` breach tickets (`22` rule breaches) · `5` clear · `0` couldn't check — Paper Trail now catches all 13 post-hoc sign-off tickets alongside the 7 planted breaches.
- **Fresh `PAY2` (seeded with the fixed seeder):** `25` changes checked · `7` breach tickets · `18` clear · `0` couldn't check · `17` Risk Reviews linked.

## 6 December 2026: Rule 4 — No code commits after approval via Teamwork Graph Persisted Cypher + org-wide `rovo:mcp` tools

- Added Forge `rovo:mcp` module (`paper-trail-mcp`) exposing `check-project-drift` and `check-ticket` as org-wide reusable tools for custom Rovo Studio agents and MCP clients.
- Rejected using `ExternalPullRequest.lastUpdatedAt` for post-approval code checks (comments and labels bump `lastUpdatedAt` and would cause false alarms). Instead, registered a 2-hop Persisted Cypher query (`86169d2b-e59e-4610-aca6-bb151f40d829`) owned by Paper Trail traversing `JiraWorkItem → ExternalPullRequest → ExternalCommit` (`read:graph:commit:external`).
- Verified live in TWG Labs on `paper-trail-dev.atlassian.net` against `PAY-1` + GitHub PR `#1`: Teamwork Graph returned both real commits (`49471ac` created 29 minutes after Jira `Approved`, plus PR merge commit `962266f`). Rule 4 flags non-merge code commits created after approval as `Breach`, excludes normal PR merge commits to prevent false alarms, and returns `Couldn't check` on sites without a connected repo.

**Live verification on `paper-trail-dev.atlassian.net` (v4.0.0 dev / v3.0.0 prod, 6 December 2026):**
- Updated `Payments Change Policy` in Confluence to include Rule 4; upgraded installation scopes with `read:graph:commit:external`.
- Ran Drift Check on `PAY` (26 changes): Policy banner confirmed `Matched 4 rules from Confluence · Teamwork Graph: Connected (1 linked PR, 2 commits found)`.
- Rule 4 (`No code commits after approval (Teamwork Graph)`) returned **1 breach · 1 clear · 24 couldn't check**, flagging **`PAY-1`** live: `Commit 49471ac ("PAY-1: Test Teamwork Graph PR link") by noreply@github.com on PR #1 was created 29 minutes after approval (2026-11-28 04:44:26 UTC vs approved 2026-11-28 04:15:10 UTC)` while excluding PR merge commit `962266f`.

## 21 December 2026: clean 3-way Rovo benchmark on `PAY2`

Re-ran all three setups on the clean `PAY2` project on `one-atlas-hpul.atlassian.net` (fixed seeder approving and linking Risk Reviews *before* `Done`, 25 payment changes + 17 linked Risk Reviews + live Confluence policy):
- **Plain Rovo (finds context itself):** `6 / 7` breaches caught, `0 / 18` false alarms (21 steps; excluded `PAY2-4` because it treated `Done` as the only release gate).
- **Plain Rovo (handed the links — control):** `6 / 7` breaches caught, `0 / 18` false alarms (18 steps; same exclusion of `PAY2-4`).
- **Paper Trail Agent:** `7 / 7` breaches caught (`PAY2-1`, `PAY2-2`, `PAY2-4`, `PAY2-5`, `PAY2-7`, `PAY2-8`, `PAY2-10`), `0 / 18` false alarms, single deterministic tool call, named suggested fixers, and explicitly noted that sample names came from each ticket's sample change record.

Updated `README.md` to lead with the clean `PAY2` table while keeping the 1 December `PAY` run below as history.
