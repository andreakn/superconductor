---
title: Halls, Board, Timeline, Todo
description: Several roots of features at once, and the views that show everything at a glance.
---

## Halls

A **concert hall** is a root folder with its own features, chats, archive, liner notes, lessons and run logs (`features/`, `archive/`, `coda/`, `liner-notes/`, `.hall/`). Without any setup there is one, the **Home hall**: the folders from Configure.

Every hall runs at once. The dropdown under the instance selector lists the halls and switches the window to another in place, while the other halls' agents, programs and autopilots keep working; a dot on the dropdown shows a hall with agents working or waiting for you. The wishlists' unsupervised work always lands in the Home hall.

- **Manage halls…** adds a hall (name and folder), renames it, points it at another folder (nothing is moved) and removes it (the entry only, never the files).
- Right-click a feature or chat in the left pane → **Move to «hall»** takes it to another hall, folder, worktrees and chats included. Its agents start fresh sessions there; the transcripts stay.
- Repos, Jira and the other settings are shared by every hall. Settings are machine-wide; [laws of the land](../coda/) are told in every hall.

## The sidebar

The left pane lists the live features by folder (**+ Folder** makes one; features can be dragged between them), with a dot for an agent working, a mark and a **waiting for: …** line for a feature that needs you (see [Attention and the inbox](../chats/#attention-and-the-inbox)), ✈️ for autopilot and the 🎼 / 🎧 / 🎭 marks of a change on its way to prod. **Music** lists features, **Chats** every chat. The view icons below the instance selector open the Playbill, Planning, Coda, Tuning, Auditions, Todo and **Agents** (which agents are at work, in which feature, on which model and effort, in every hall; a chat's model can be lowered right there) and, behind **…**, the Timeline and the Board. The Repertoire and the Liner notes are linked at the bottom of the pane.

![The Agents view: which agents are at work, in which feature, on which model](../../../assets/screenshots/agents-dark.png)

### One orchestra at a time

With features from more than one [orchestra](../repositories/#orchestras), a dropdown above the halls picks the one you see. **Music**, **Chats**, **Wishes** and the Board then have only that orchestra's, and those in no orchestra. The number on it is how many wait for you in the others; the inbox still has them all. The [Stream Deck](../stream-deck/#one-orchestra-at-a-time) shows the same orchestra: change it on either, and both follow.

![The orchestra dropdown above the halls, open](../../../assets/screenshots/orchestra-filter-dark.png)

## The Board

The **Board** shows every feature at a glance: its state (needs you, failing, ready for review, working, done) and what it waits for, a dot per repo, badges only for what needs you. A feature that changes some of the same files as another live feature, in a worktree of the same repo, says so with one chip (**3 files shared with 2 features**); click it for a dialog that lists each of those features by title, with its repos and files and a link to open it. Superconductor looks over every live feature's changes (what its Changes view shows) every 90 seconds, so you see the overlap before either PR is rebased onto the other. A feature's repo rows are one line each with the action that matters now, and its **Pull requests** and **Activity** tabs gather every PR and every chat in one place.

![The Board](../../../assets/screenshots/board-dark.png)

## The Timeline

The **Timeline** shows every feature at the year of its song, and is where you pick your **favourite year** (songs are picked from it first).

![The Timeline](../../../assets/screenshots/timeline-dark.png)

## Todo check-ins and log

The **Todo** view (the checklist icon) is your own list, on this machine only. Agents add steps only you can do (run a migration, set a secret) with the exact commands. **Check in** an item on the days you work on it (again the same day takes it back).

Its **Log** tab: pick a day or a span on the calendar (or Today / This week / Last 7 days) and see, per day, the items checked in, the items whose music was worked on, and the music and chats you wrote in that no item points at, live or archived, optionally for one orchestra.

![The Todo view](../../../assets/screenshots/todo-dark.png)

## Planning

**Planning** gathers the open Jira issues assigned to you and those you test, per orchestra and concert, folded by status, with a search and a basket to start a feature from.

![The Planning view](../../../assets/screenshots/planning-dark.png)
