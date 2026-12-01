# Paper Trail

**Your policy says one thing. Your tickets show another. Paper Trail finds the gap before the auditor does.**

A Forge app for Jira and Confluence, built for Codegeist 2026.

Demo video (coming) · [**Install Paper Trail**](https://developer.atlassian.com/console/install/b97b905a-11a9-4f81-91bf-f9c6b3248615?signature=AYABeBuaZLj1YsY2%2BcYxMw8Ocw8AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB9tY49y8qakxHx0t8vxjAhQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDO2VNQEAo2fq6CDJaQIBEIA7XaUqX6%2Bgkcc3QkhDNHewPWE32gt7U2HImzL0r07cFcF%2FB0q1kIz2vwtNXWATJRp4uxgOGssbeD3yyl0AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHu8MWS%2B4hmvNhungUwKq7NAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM3YWlyqxSOqfHfoKAAgEQgDvfs%2FN4IuzC8EeEW9%2BlrYZY0Cch8vWjNWaoDa3s2LLBkD9%2FSgzxCsbAk14C9tIsj2ApsbvMPjN%2BV5EO9gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEASlOj0CfQxxYVFFyw%2BwGQ74AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAx1GNhH0oFGUcjHeI8CARCAO1zUyi83i7mh0%2BxKKCeYfz1ZppxNPV4jUuxYXQu2d2o3EvMigGkmKuIjd5x2a%2F11B7fH2QJ1VsB%2B4Xh4AgAAAAAMAAAQAAAAAAAAAAAAAAAAAIMfG3NeTnDolH4mlvYh3gb%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIsZVSUIE0E%2Fz1JvPs3ewq7tnQ5OehoznpFY6r13sDAcQEkaNcbIlvRr%2FYrSULQJj06SsK4T0K0m9MNYo6xIG983pA%3D&product=jira&product=confluence) · [The claim we're testing](#does-it-actually-work) · [Limitations](#limitations)

---

## The problem

Picture a payments team. Their Confluence policy page says: *"Anyone who raises a payment change cannot approve it."*

Six months later, an auditor pulls the history. Seven changes were raised and approved by the same person. Nobody lied. The rule just lived on a page, and the work happened in Jira, and nothing ever compared the two.

This gets worse with AI. Rovo and other agents read your Confluence pages as the truth. If the page and the real work have drifted apart, the agent will confidently tell you everything is fine.

## What Paper Trail does

1. **Reads your policy.** It reads the rules you already wrote in Confluence, in plain English, and turns them into checks.
2. **Checks what actually happened.** It looks at each Jira change: who raised it, who approved it, how much it was for, and what it's linked to.
3. **Shows you the gap.** A drift board lists every rule, every change that broke it, who was involved, and when. One click creates a Jira task to fix it.

**How this is different from audit-log apps:** plenty of apps already record who changed what in Jira. Paper Trail goes a step further. It compares that history with the rules your team wrote down and tells you where they don't match.

Then you can ask the Paper Trail agent in Rovo things like *"Which payment changes broke our approval rules this quarter?"* and get an answer that points to the exact tickets.

## The rules it checks (version 1)

- **No self-approval.** The person who raised a change can't be the one who approved it.
- **Big changes need two sign-offs.** Changes above an amount you set need two different approvers.
- **No finishing without risk sign-off.** A change can't be marked Done without a linked risk review.

## Three honest answers

Every rule check ends in one of three results:

- **Breach.** We found a change that broke the rule, and here it is.
- **Clear.** We checked everything and found nothing.
- **Couldn't check.** We didn't get the data we needed, so we won't pretend it's fine.

A compliance tool that says "all clear" when it actually saw nothing is worse than no tool. So Paper Trail always tells you which one it is.

## Try it in two minutes (for judges)

1. Install Paper Trail from the install link above onto your Atlassian test site.
2. Open Paper Trail and click **Seed sample payments team**. This creates real Confluence policy pages and 25 real Jira change tickets on your site. A few of them quietly break the rules. Nothing is faked: you can open and inspect every page and ticket.
3. Click **Run check** and look at the drift board.
4. Open Rovo, pick the Paper Trail agent, and ask: *"Which changes broke our payments policy, and who should fix them?"*

**Permissions the app asks for** (all declared in [`manifest.yml`](manifest.yml); the app runs on Atlassian and sends no data anywhere else):
- **Jira:** read tickets and users (`read:jira-work`, `read:jira-user`), and create tickets and links (`write:jira-work`), used by the sample seeder and the "Create Jira fix task" button.
- **Confluence:** read spaces and pages (`read:space:confluence`, `read:page:confluence`), and create pages (`write:page:confluence`), used only to seed the sample policy page.
- **Teamwork Graph:** read Jira issues, external pull requests, repositories and Atlassian users (`read:graph:*`), used to follow tickets to their linked code changes.

Paper Trail must be installed in Jira. Installing it in Confluence too is optional but recommended: without Confluence it falls back to the built-in sample rules and says so on screen.

## How it works, simply

- **The policy** comes from your Confluence pages.
- **What happened** comes from each Jira ticket's history, so we can see who moved it to "Approved" and when.
- **The connections** come from Atlassian's Teamwork Graph, the map that links tickets, pages, people and code together. If your site has GitHub or Bitbucket connected, Paper Trail also follows tickets to their linked pull requests.
- **The explaining** is done by Rovo, Atlassian's AI. Paper Trail does the checking, and Rovo turns the results into plain answers.

The core checks only need Jira and Confluence. Code reviews are a bonus layer when a repository is connected.

## Does it actually work?

We wrote our claim down before running a single test, so we can't quietly move the goalposts later.

**Claim (written 27 November 2026, before any test):**
If you ask plain Rovo, with no Paper Trail, which changes broke the payments policy, it will miss most of the planted breaches that you can only spot by following two or more links. Paper Trail will catch at least 6 of the 7 planted breaches, with no false alarms on the clean tickets.

**How we'd know we were wrong:** if plain Rovo catches 4 or more of the 7 breaches, the claim has failed, and we'll say so here.

**The control test:** we also run plain Rovo a second way, handing it the linked tickets directly instead of making it find them. If it suddenly does much better, the problem was never intelligence. It was finding the right context, which is exactly what Teamwork Graph and Paper Trail fix. If it doesn't improve, we'll report that too.

**Results (tested 1 December 2026 on a fresh Rovo-enabled site, 25 seeded payment changes + 17 linked Risk Reviews + live Confluence policy):**

| Setup | Breaches caught (of 7) | False alarms (of 18 clean) |
|---|---:|---:|
| Plain Rovo, finds context itself | **6 / 7** | **13 / 18** (see note below) |
| Plain Rovo, handed the links | **7 / 7** | **0 / 18** |
| Paper Trail (Drift Board + Rovo Agent) | **7 / 7** | **0 / 18** |

**Honest verdict on our pre-registered claim:**
- **Our recall claim failed.** Plain Rovo caught **6 of 7** planted breaches on its own (above our pre-registered failure threshold of 4), only missing `PAY-4` (a `$42,000` single-approver change still in *Selected for Development*).
- **What the control test proved instead:** When left to gather context itself, Plain Rovo produced **13 false alarms out of 18 clean tickets** (flagging 19 of 25 tickets as breaches because the seeder linked each Risk Review ~2 seconds after marking the change `Done`, which Rovo treated as a timing breach). **Calling these "false alarms" is debatable.** Read strictly, "no finishing without risk sign-off" means the sign-off must exist *before* Done, and for those ~2 seconds it didn't. Plain Rovo was arguably right, and Paper Trail, which only checks whether an approved Risk Review is linked *now*, would miss a real-world version of this breach (see Limitations). The moment we handed Plain Rovo the exact ticket-to-Risk-Review map in the control test, it jumped to **7/7 caught and 0/18 false alarms** — confirming that the real problem is **deterministic context assembly and noise-free auditing**, not raw LLM intelligence.
- **Why Paper Trail still matters:** Paper Trail runs deterministic rule checks directly against your live Confluence policy, Jira history, 2-hop Risk Review links, and Teamwork Graph PR links — hitting **7/7 with 0/18 false alarms** every single run in both the Drift Board and Rovo Chat, plus one-click Jira remediation tasks. (We also fixed the seeder ordering afterward so fresh sites create Risk Reviews *before* marking changes `Done`, and logged both the original run and the fix in the [decisions log](docs/DECISIONS.md).)

## Limitations

- **The test cases are planted.** They're realistic, but they're not a real company's history. Real teams will have messier data.
- **The test is small.** Seven breaches is enough to show a pattern, not to prove a percentage.
- **It checks when you ask.** Atlassian only lets this kind of app read the connected map on behalf of the person using it, so Paper Trail checks when someone opens it or asks Rovo. It doesn't scan overnight on its own.
- **Three rule types to start.** Rules written in unusual ways may not be understood yet.
- **Risk sign-off order isn't checked yet.** The "no finishing without risk sign-off" rule checks that an approved Risk Review is linked *now*. It does not yet check that the review was approved *before* the change was marked Done, so a sign-off added after the fact passes. This is the reason for the debatable 13 "false alarms" in the results above.
- **Teamwork Graph access is still new.** Parts of it are in preview, so some links may be missing on some sites. When that happens, you'll see "Couldn't check", not a false "Clear".

## Built for Codegeist 2026

- **Category:** Apps for Specialized Industries (finance)
- **Bonus prize:** Best Teamwork Graph integration
- **Built with:** Forge, Jira, Confluence, Rovo, Teamwork Graph, and GitHub/Bitbucket when connected

## Status

- [x] [Day 1 test](docs/DAY-1.md): can we follow a ticket to its code reviews and reviewers?
- [x] Sample payments team seeder
- [x] Rule checks and drift board
- [x] Paper Trail agent in Rovo
- [x] Test run and results
- [x] Fresh install tested on a second site (`one-atlas-hpul.atlassian.net`)
- [ ] Demo video
- [x] Public install link added above
