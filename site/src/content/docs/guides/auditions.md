---
title: "Auditions: reviewing PRs"
description: An agent reviews the PRs whose review was requested of you, read-only, and you post it.
---

The microphone in the sidebar, with a count, lists the open PRs whose review is requested of you or one of your teams, in your repos.

**Review** has an agent audition one in the background. The review is read-only: the agent can never change code. It reads the change in a checkout of its own and drafts line comments and a general comment, or approves when nothing of note is found.

The review waits in the Auditions view for you to read, drop comments, edit, steer in its chat and **Post**, or posts by itself where the repo says so (Configure → Repositories → auditions). **Postpone** puts one aside. Once a PR is merged or closed, a review waiting on it is discarded.

![The Auditions view](../../../assets/screenshots/auditions-dark.png)

## Starting by themselves

Turn on **Draft automatically when my review is requested** for a repo (Configure → Repositories → auditions), and an audition starts there without a click when someone asks for your review. It is off by default.

- Only requests of you **by name** count. Those of your teams still start with **Review**.
- Requests already waiting when you turn it on are left alone. Ones that arrive while Superconductor is closed start when it opens.
- Each request starts once: not again after **Discard**, nor when the PR gets new commits. If your review is requested anew later, it starts again, unless you already posted one for the same commit.
- Draft PRs wait until they are ready for review, and postponed ones until they are back.
- One starts at a time, and none while two auditions are under way. GitHub is asked at most every 5 minutes, so it can take that long.
- A start that fails is tried three times. After that the **Review** button is still there.

Each audition uses an agent run. Posting is a separate choice: the review waits for you unless the repo also posts by itself, and then nobody sees it before it is on GitHub in your name.

## What it looks for

In this order:

1. The repo's committed `.devtools/review.md`, as on the PR's base branch.
2. The repo's own instructions in Configure → Repositories → auditions.
3. Configure → Pull requests → Auditions, the instructions for every repo.
4. The built-in default.

## Lessons in a review

The agent is told the repo's [lessons](../coda/) in force, each with its id (never the laws of the land). When one of its comments applies a lesson, it says which. After the review is posted, each refresh of the Auditions view reads how those comments were received: 👍 and 👎, replies and whether the thread was resolved, leaving out your own reactions and replies. It reads them for 90 days after posting, and stops 7 days after the PR is merged or closed. The counts show per lesson in the repo's [Lessons tab](../coda/#the-lessons-tab).

## On the phone

[Offstage](../remote-access/) has the same list: read a drafted review, drop comments, post it, and talk to its chat.

## Autopilot after an approval

For PR authors you list as autopilot customers (globally, per orchestra or per repo), an approved audition can put the PR on [autopilot](../autopilot/).
