---
title: Jira
description: Tie features to Jira tasks and repos to subtasks.
---

With Jira on, a feature can be tied to a task and each repo to a subtask, made when the repo's PR is opened (a repo that never ships leaves none behind). The feature folder's `jira.txt` is the record of its links.

## Setting it up

Configure → Music & Jira (or an orchestra's own Jira in Configure → Orchestras):

| Setting | What it is |
| --- | --- |
| Level | `off`, `optional`, `expected` or `required`: whether a feature asks for a Jira issue, and whether it may go without one. Sketches never ask unless Jira is required. |
| Site | `https://yourcompany.atlassian.net` |
| Email and API token | Your Atlassian login. The token is sealed with the OS keychain and never reaches the window. |
| Project | The key new tasks are made in, e.g. `SHOP`. |
| Concerts | Saved filters (boards) a feature's new task can be made to show up in. |
| Tester field | The site's custom user field for an issue's tester; Planning lists the open issues that name you in it. |

## Day to day

- Make music and the feature's **Jira** tab pick or make the task; the agent's LinkJira links a repo to its issue.
- **Create PR** makes the repo's subtask, and Jira keys the feature already has go into PR titles where the orchestra's PR style wants them.
- A new movement either makes new subtasks or moves the same ones back to In Progress.
- **Planning** in the sidebar lists the open issues that name you, to start a feature from.

## Cleaning up empty subtasks

Superconductor used to make a repo's subtask as soon as the repo joined a feature, so repos that never shipped left empty subtasks behind. **Clean up empty subtasks…** in Configure → Music & Jira lists the subtasks Superconductor made (the `repo: KEY` lines of `jira.txt` in live and archived features) that are not done in Jira and have no PR on GitHub, open, merged or closed. Subtasks made by people are never listed. Tick the ones to close and press **Close N subtasks**: each moves to a done status (Won't Do, Cancelled or Closed where the project has one, else Done) and its row shows how it went. Rows whose PRs could not be checked (no checkout on this machine, an origin off GitHub) say why and start unticked.
