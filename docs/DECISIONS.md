# Decisions log

Every change to the plan goes here, with the date and the reason. This is how we keep the claim in the README honest: if we move the goalposts, it shows up here.

## 27 November 2026

- **Claim written before any testing.** See "Does it actually work?" in the README.
- **Core checks use Jira directly, not Teamwork Graph.** Judges may install on a site with no code repository connected, so the main rule checks have to work with Jira and Confluence alone. The graph adds code-review links when they're available.
- **Three results, always.** Every check ends as Breach, Clear, or Couldn't check. An empty or failed answer is never shown as Clear.
- **Rovo explains, the app checks.** Rovo gives up on slow or large replies, so the heavy checking happens in the app and the agent gets a short summary.
- **Approvals come from each ticket's change history.** Plain Jira has no built-in approvals, so "approved" means "someone moved the ticket into an approved status".
