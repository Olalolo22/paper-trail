# Day 1: can Paper Trail see what it needs?

Before building the real app, we answer four questions. Each one decides how much we can lean on Teamwork Graph.

## The four questions

1. **Can the app talk to Teamwork Graph at all?**
2. **Can it follow a Jira ticket to its linked code changes?**
3. **Can it tell who *reviewed* a code change, and whether they *approved* it?**
4. **Does a fresh install on a second site work using only our written steps?**

If 2 or 3 come back badly, that's fine. The core checks (who raised a ticket and who approved it) read Jira directly and work on every site. The graph just becomes a bonus layer.

## How to run it

1. Install the Forge command-line tool and log in: `npm install -g @forge/cli`, then `forge login`.
2. In this folder, run `npm install`.
3. Run `forge register` and name the app Paper Trail. This fills in the app ID in the manifest.
4. Run `forge deploy`, then `forge install` and pick your Jira site. You need to be a site admin to approve the graph permissions.
5. Set up a test ticket. Create a project with key `PAY`, add a status called "Approved" to its workflow, then create a ticket and move it to Approved **yourself** (so it should show up as a self-approval breach).
6. If you have Bitbucket connected, link a pull request to that ticket.
7. In Jira, open **Apps → Paper Trail**, enter the ticket key and click **Run checks**.
8. In Rovo chat, pick the Paper Trail agent and ask: *"Check ticket PAY-1 for me."*

Tip: run `forge tunnel` while you test to watch the app's logs live.

## What to record

Write the answers in [DECISIONS.md](DECISIONS.md), even the bad ones.

| Question | What happened | What we'll do |
|---|---|---|
| 1. Graph connection | | |
| 2. Ticket to code changes | | |
| 3. Reviewers and approvals | | |
| 4. Fresh install on a second site | | |
| How long until a new ticket shows up in the graph? | | |

## Known unknowns going in

- The graph's "pull requests this person created or reviewed" query has a role filter, but Atlassian's docs don't list the role values. The app asks without the filter and shows what comes back, so we can find out.
- We don't yet know whether the graph records an *approval* or only a *review*.
- An empty answer from the graph can mean "nothing there" or "missing permission". The app reports both as "Couldn't check", never as "Clear".
