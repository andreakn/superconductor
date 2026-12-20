---
title: Changes, PRs and merging
description: The Changes view, creating and merging PRs, revisions, reviewers on Slack, and following a change to prod.
---

## The Changes view

A repo's **Changes** tab shows its diff against the base branch (committed, staged, unstaged and untracked), polled while you look at it, flat or as a tree.

- **Unified or split**: old and new side by side, remembered per machine.
- **Comments**: leave a comment on a line and it goes to the agent; agents can leave comments too, which you see inline.
- **Discard** a hunk (after a confirmation), or **Edit** a file in place and save with Cmd/Ctrl+S. Double-click opens the file in VS Code.
- **Commits** lists the branch's commits; **Files** is the worktree as a navigable tree.

![The Changes tab in split layout, with Discard, Edit and VS Code](../../../assets/screenshots/changes-split-dark.png)

![The Commits tab: the branch against origin/main](../../../assets/screenshots/commits-dark.png)

## Creating a PR

**Create PR** on a repo opens its pull request through `gh`, on origin's default branch, written the way Configure → Pull requests says (your own instructions for titles and descriptions; an orchestra can have its own). A feature with several repos has **Create PRs** for the lot. With Jira on, the repo's subtask is made when its PR is opened.

The feature's **Pull requests** tab follows every PR: draft, open, merged or closed, its checks, Copilot's review and the people asked. 👤 beside a PR asks people or teams to review it, and can tell them on Slack (see [Slack](../slack/)).

## Revisions

Repos that allow it (Configure → Repositories: "revise by itself") get their PRs revised without asking: Copilot's unanswered comments answered (the chat runs `/copilot-review`) and Copilot asked again, and failing CI fixed. Each feature's header caps it at "revise ≤ N×" per repo. The central chat is told what a repo chat did on Superconductor's own errand.

## Merging

**Merge** merges a PR from the app. ✈ [Autopilot](../autopilot/) does the whole thing (open, resolve conflicts, answer reviews, fix CI, merge together once every PR is cleared) where the orchestra allows it. The all-merged banner offers the next movement for a symphony.

## After the merge

A piece is followed into production: the sidebar marks each repo's change as recorded 🎼, in rehearsal 🎧 and on stage 🎭 from the release tags (Configure → release stages) and, where the repo has `.devtools/running.sh`, from what actually runs. Once verified in prod, the piece archives itself. The [Playbill](../playbill/) shows the same for every repo, and [Coda](../coda/) reads the merged feature for lessons.
