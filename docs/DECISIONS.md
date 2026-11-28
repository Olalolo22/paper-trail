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
| 4. Fresh install on a second site | Not tested yet. | Test on a second site after Day 1 checks are complete. |
| How long until a new ticket shows up in the graph? | **Under 1 minute.** PR #1 appeared in both Jira dev-status and Teamwork Graph within ~30–60 seconds of connecting GitHub. | Fast enough for real-time checks in the app and Rovo agent. |


