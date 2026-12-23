---
title: Usage and cost
description: What the agents used, live in each chat's composer and added up in the Usage view by model, orchestra, repo and week.
---

Every turn an agent ends reports what it used: Claude Code its **cost** (in US dollars), tokens and models; GitHub Copilot its tokens and models (it reports no money). Superconductor keeps that in the chat's transcript and shows it in three places.

## In the composer

Beside the model, effort and mode pickers, each chat shows what it has used so far: **$0.42** for a Claude chat, **42 k tokens** for a Copilot chat. It goes up as each turn ends. Hover it for the tokens (in, out, cache read and written) and what each model cost. A chat that has not reported anything yet shows nothing. A chat continued from an archived feature (**Encore…**) starts again at nothing.

The feature's header shows the same for all of its chats together.

## The Usage view

**Usage** in the sidebar (the bar chart icon; behind **…** when the icons do not fit) adds up the shown hall's usage:

- **archived features**, from the [liner notes](../liner-notes/) (`notes.json` under the liner-notes folder), at the day each ended; a movement is counted inside its feature;
- **live features**, from their chats, at each turn.

Pick the period (the last 4 or 12 weeks, the last year, all time). The view shows the total, a weekly chart in the liner notes' style (a dot per feature and the weekly total as a line), and tables by **model**, **orchestra**, **repo** and **feature**. Cost is the measure; a group with no cost (Copilot only) shows its tokens. It reads again when opened, every 30 seconds, and after a chat's turn ends.

How usage is attributed:

- a **repo chat** counts for its own repo;
- the **central chat** (the conductor), and an archived feature as a whole, is split evenly over the feature's repos;
- an archived feature's cost **per model** is estimated: its liner note keeps each model's share of the total (by cost, else tokens, else compute time), and the view gives each model that share of the cost.

Standalone chats and Coda runs are not counted, as the liner notes do not count them. Nor is what an agent used to write a [liner note's summary](../liner-notes/#a-summary-by-an-agent): the note itself shows that.
