---
title: Autopilot
description: Let a feature's PRs be opened, revised and merged without you.
---

Where an orchestra allows it (Configure → Orchestras; a repo can say always or never), ✈ **Autopilot** takes a feature's PRs all the way, as if the feature were a wish:

1. Opens the PRs. While the work goes on, they are asked for once every chat is done; with PRs already open, autopilot takes them from there.
2. Resolves conflicts with the base branch. The repo's chat is told which other live features change the same files there, and which files, so it reads their changes before it resolves.
3. Answers Copilot's and reviewers' comments, and fixes failing CI.
4. Merges them together once every one is cleared.

It hands control back, with a notification, only when stuck: a question, revisions or conflict tries run out, a closed PR. A blinking ✈️ in the sidebar marks a feature on autopilot; **Manual control** in the feature's header turns it off. The ✈️ menu strikes through the steps the feature is past, ticked if autopilot took them.

The button sits beside a feature's **Create PRs**, or wherever the feature stands; on the phone it is offered as on the desktop.

## Autopilot customers

An approved [audition](../auditions/) can send a PR on autopilot too, for PR authors you trust: list them as **autopilot customers** globally, per orchestra or per repo (an orchestra's or a repo's own list, even an empty one, replaces the one above it).

## Where it does not apply

An orchestra that never allows autopilot still has 🥊 **Fight** for its Tuning sketches, and the revisions a repo allows on its own (Copilot's comments, CI) still happen. See [Changes, PRs and merging](../pull-requests/).
