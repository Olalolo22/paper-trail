# Decisions log

Every change to the plan goes here, with the date and the reason. This is how we keep the claim in the README honest: if we move the goalposts, it shows up here.

## 27 November 2026

- **Claim written before any testing.** See "Does it actually work?" in the README.
- **Core checks use Jira directly, not Teamwork Graph.** Judges may install on a site with no code repository connected, so the main rule checks have to work with Jira and Confluence alone. The graph adds code-review links when they're available.
- **Three results, always.** Every check ends as Breach, Clear, or Couldn't check. An empty or failed answer is never shown as Clear.
- **Rovo explains, the app checks.** Rovo gives up on slow or large replies, so the heavy checking happens in the app and the agent gets a short summary.
- **Approvals come from each ticket's change history.** Plain Jira has no built-in approvals, so "approved" means "someone moved the ticket into an approved status".

### Day 1 test results (`paper-trail-dev.atlassian.net`, ticket `PAY-1`)

| Question | What happened | What we'll do |
|---|---|---|
| 1. Graph connection | **Connected.** Both Teamwork Graph queries ran cleanly with no permission errors. Core Jira checks also worked and caught the self-approval breach on `PAY-1` (*"Olamide Suleiman raised this ticket and also moved it to 'Approved'"*). | Keep Teamwork Graph enabled as the code-review layer. |
| 2. Ticket to code changes | Returned empty (`Couldn't check`), expected because no GitHub/Bitbucket repo or PR is connected to the site yet. | Connect a GitHub/Bitbucket repo, link a PR to `PAY-1`, and re-test. |
| 3. Reviewers and approvals | Graph query succeeded (`Data found`, 0 PRs returned for approver) because no repo/PR is connected yet. | Re-test after linking a PR with a review/approval. |
| 4. Fresh install on a second site | Not tested yet. | Test on a second site after Day 1 checks are complete. |
| How long until a new ticket shows up in the graph? | `PAY-1` was readable in Jira immediately; graph indexing lag for linked PRs to be measured once a repo is connected. | Measure lag during the linked-PR test. |

