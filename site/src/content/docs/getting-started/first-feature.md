---
title: Your first feature
description: From Make music to a merged PR, with one repo.
---

A **feature** is the unit of work in Superconductor: a folder with a git worktree for each repo involved, a chat that sees all of them, and the plan, changes, programs and PRs that belong to it. This page walks through one.

## 1. Make music

**+ Make music** at the top of the sidebar is one optional text box.

- Press Enter for an empty feature, and pick the repos to start with. They get their worktrees right away.
- Or describe the work. The feature's agent proposes which repos to add; you confirm, correct or decline.

Pick a **size** while you are there (sketch, piece or symphony; a piece is the default; **wish** instead adds a wish to a repo for unsupervised work, see [Wishlist](../../guides/wishlist/)) and a **profile** (how much model the feature gets). Both can be changed in the feature's header later.

![The Make music dialog: agent, size, profile, orchestra, musicians and the prompt](../../../assets/screenshots/make-music-dark.png)

The feature is named after a song, from about 5,000 well-known ones. Hover its name for the trivia, or click the title in the header to rename it; agents keep the title current otherwise.

## 2. Talk to the conductor

The **Feature** tab shows the repos at a glance and the **central chat**: it runs in the feature folder and sees every repo. Describe what you want, as you would to Claude Code or Copilot in a terminal; the chat streams text, thinking and tool calls, asks for permissions where the mode requires it, and queues what you type while it works.

When some repos need focused follow-up, the central chat can **break out a chat per repo** (in that repo's worktree) and follow them up itself. You can open one yourself from the repo's tab.

![The feature page: the central chat after a turn, with its tool calls and summary, and the cost in the header](../../../assets/screenshots/chat-dark.png)

## 3. Look at the changes

Each repo has a tab with its **Files** (a navigable tree), **Changes**, **Commits**, **Run** and **Lessons**. Changes shows the diff against the base branch, unified or side by side, polled while you look at it. Leave an inline comment on a line and it goes to the agent; discard a hunk, or edit a file in place without leaving the app.

![A repo's Changes tab, split layout](../../../assets/screenshots/changes-split-dark.png)

## 4. Run it

The **Run** tab lists every repo's programs: `run.sh` and `run_<name>.sh` scripts in the worktree or its `.devtools/` folder, plus the run scripts from Configure. ▶ starts one in a terminal tab with a port of its own (`DEVTOOLS_PORT`), ■ stops it, and a script that declares a URL gets a 🌐 button. Cmd/Ctrl+R runs every program of the feature.

![The Run tab: every repo's programs, Run feature](../../../assets/screenshots/run-dark.png)

## 5. Open the PR

**Create PR** opens the repo's pull request through `gh`, written the way Configure → Pull requests says. The feature's **Pull requests** tab follows its status and checks; **Merge** merges it. Where the repo allows it, Superconductor answers Copilot's review comments and fixes failing CI by itself, or ✈ **Autopilot** takes the PRs all the way.

## 6. Archive

A sketch archives itself once merged, a piece once its change is verified in prod. **Archive…** does it by hand: it closes open PRs, deletes the branches here and on GitHub, and moves the folder and chat logs to the archive (or deletes them), showing first what would be lost. Archived features are the **Repertoire**; **Encore…** plays one again as a new feature with its history.

## Where things are

| | |
| --- | --- |
| The feature | `<features folder>/<song>/` |
| A repo's worktree | `<features folder>/<song>/<repo>/`, on branch `<prefix>/<song>-xxxx` |
| Its plan | `brief.md`, `plan.md`, `briefs/<repo>.md`, `log.md` in the feature folder, shown in the **Plan** tab |
| Artifacts | `artifacts/` in the feature folder, shown in the **Artifacts** tab |
| Scratchpad | `scratchpad/*.md` in the feature folder |

Next: [the vocabulary](../vocabulary/), then the guides.
