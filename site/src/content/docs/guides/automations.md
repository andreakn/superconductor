---
title: "Automations: prompts on a schedule"
description: Prompts that run by themselves every hour, day or week, and one inbox for what waits for you.
---

The metronome in the sidebar opens **Automations**: an inbox of what waits for you, and below it the prompts that run by themselves. The count on the icon is the number of rows in the inbox.

![The Automations screen: the inbox, and the list of automations](../../../assets/screenshots/automations-dark.png)

## Make one

**+ New automation** asks for a name, what it should do, the repo it works in and a schedule: every hour at a minute, every day at a time, or every week on a day at a time, in this machine's local time.

- **Profile** is the [agent profile](../chats/) its runs start on; the default one unless you pick another.
- **At most, per run** stops a run at that cost. It counts Claude's cost only: a run on Copilot is not capped. Approving or revising a run gives it the same amount again.
- Untick an automation to pause it. **Run now** starts a run at once, also while it is paused, and leaves the schedule as it is.

Good candidates are small and regular: a changelog, dead links in the docs, flaky tests in last night's CI.

## What a run does

Each run is a [sketch](../features/) with a worktree of the repo, in the Home hall. Its agent gets your prompt, and is told that nobody is watching, to leave its changes in the worktree, not to push, and to report at the end.

- Reported that there was nothing to do, and the worktree is clean: the run **archives itself**.
- Anything else **waits in the inbox**: changes, something it found, a question, an error, or no report at all.

Superconductor starts runs only while it is open. Times missed while it was closed are made up for with one run at the next start. A time that comes while the automation's last run is still working or waiting for you is skipped, and the list says so.

## The inbox

On a run:

| Action | What it does |
| --- | --- |
| **Open** | Its feature, on the Changes view |
| **Approve → PR** | Its agent commits, pushes and opens the PR, as Create PRs does. If no PR comes of it, the run is back with a note. Once the PR is merged, the sketch archives itself |
| **Revise** | Sends its agent back to work with your words |
| **Archive** | For a run without changes: puts it away, chat and all |
| **Discard** | Deletes the run and whatever it changed, after asking |

The inbox also lists what waits for you elsewhere. These rows open the view they belong to:

- [wishes](../wishlist/) that need you, Commissions included,
- [auditions](../auditions/) ready to post,
- repos with critical or high security alerts that no feature is [tuning](../playbill/#tuning) yet.

A run that could not start (its repo is gone, the agent is not logged in) is a row too, until you dismiss it or the next one starts.
