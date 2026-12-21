---
title: "Auditions: reviewing PRs"
description: An agent reviews the PRs whose review was requested of you, read-only, and you post it.
---

The microphone in the sidebar, with a count, lists the open PRs whose review is requested of you or one of your teams, in your repos.

**Review** has an agent audition one in the background. The review is read-only: the agent can never change code. It reads the change in a checkout of its own and drafts line comments and a general comment, or approves when nothing of note is found.

The review waits in the Auditions view for you to read, drop comments, edit, steer in its chat and **Post**, or posts by itself where the repo says so (Configure → Repositories → auditions). **Postpone** puts one aside. Once a PR is merged or closed, a review waiting on it is discarded.

![The Auditions view](../../../assets/screenshots/auditions-dark.png)

## What it looks for

In this order:

1. The repo's committed `.devtools/review.md`, as on the PR's base branch.
2. The repo's own instructions in Configure → Repositories → auditions.
3. Configure → Pull requests → Auditions, the instructions for every repo.
4. The built-in default.

## On the phone

[Offstage](../remote-access/) has the same list: read a drafted review, drop comments, post it, and talk to its chat.

## Autopilot after an approval

For PR authors you list as autopilot customers (globally, per orchestra or per repo), an approved audition can put the PR on [autopilot](../autopilot/).
