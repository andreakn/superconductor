---
title: Features, sizes and movements
description: Sketches, pieces and symphonies; movements; linked features; artifacts; archiving.
---

## Sizes

Every feature has a size, picked in Make music and changeable in the header (a sketch that turned out to matter becomes a piece):

- **Sketch** 🎵: too small to follow. No Jira prompt (unless Jira is required), no release tracking; it archives itself once merged.
- **Piece** 🎶: the default. Followed all the way into prod, and archived once every repo's change is verified there.
- **Symphony** 🎼: delivered in movements over time, followed per movement and archived by hand. A second movement makes any feature a symphony.

Nothing archives itself while someone works on it: a chat running or waiting for you, a program running, uncommitted changes or an open PR keep it. You get a notification when one does, and it is in the repertoire after. Superconductor checks every five minutes.

![The Musicians tab of a feature: one row per repo, with PR counters](../../../assets/screenshots/musicians-dark.png)

## Movements: a feature in waves

Some features ship in steps (contracts, then data, then removing the old hacks), and sometimes what was merged and deployed turns out wrong and needs a new revision.

Once a feature's PRs are merged or closed, **＋ movement** in its header (or "Next movement…" on the all-merged banner) starts the next one: a title, the repos (others from the orchestra can join, repos can leave), and for Jira either new subtasks or the same ones moved back to In Progress (where the orchestra's [Jira status is manual](../jira/#who-moves-the-issues), except those you hold). Each repo gets a new branch from its base (`…-p2`) in the same folder, so its chat carries on. The feature keeps its chats, log, to-dos and plan (`plan.md` gets a section per movement, `## II. Migrate the data`), and the agents are told which movement they are on. The earlier movement is kept (I in the header: its PRs and releases) and followed to prod in the sidebar, unless you cut it.

## Names and titles

A feature is named after a song, picked from your **favourite year** first (Configure → Features) and then further and further out. Hover the name for who performed and wrote it and the start of its Wikipedia article; ▶ Preview plays 30 seconds (Apple Music, else Deezer), Spotify ↗ finds the whole song.

Agents keep a feature's, wish's or chat's **title** current. Rename one by double-clicking it in the left pane (or right-click → Rename…), or click the title in its header; your title stays until you clear it.

## Pictures

Each feature and chat has a **picture**, a pictogram of what it is about on a tinted plate, in the left pane and in its header: you find it by its picture before you have read its title. A chat's plate is round. No two live ones are given the same pictogram (you may still pick one twice). The dot on the plate's corner is its state.

The words of its title choose the picture at first; its agent then names a better one once it knows what the work is about. **Update blurb** asks for a fresh one with the title. To choose yourself, click the picture in the header, or right-click the row → **Picture…**; yours stays until you press **Let the agent choose** there.

![The left pane: features told apart by their pictures](../../../assets/screenshots/pictures-dark.png)

## Status

A feature's status follows its work: **planning** → **active** once it has changes → **review** once a PR is open → **done** once merged. A wish follows its stage. **Paused** (𝄐) and **waiting** stay yours.

## Linked features

🔗 **link** in a feature's header links other features, live or archived, for context: its agents read their brief, plan, log, artifacts and chats.

## Overlapping features

When another live feature changes some of the same files in a repo, the feature's header shows one chip, **X files shared with Y features** (a file shared with two features counts once). Click it for a dialog that lists each of those features by title, with the files it shares per repo; click a title to open that feature. It is checked every 90 seconds over every live feature, open or not; archived features and different repos never count. Whoever merges second will have to resolve the overlap, so it is worth a look at the other's changes early. The agents are told too: when a feature's chat is working and an overlap is new to it, it gets one heads-up with the other feature and the files, and the feature's log says so. An idle chat is not woken for it; it hears on the next check once it works. Paused features are left out, and the same files are never told twice.

## Artifacts

What the agents make besides code to check in (reports, analyses, diagrams, exports) goes to the feature's `artifacts/` folder and its **Artifacts** tab. Attach files to a message with 📎, a drop or a paste.

## Take over a branch or PR

When adding a repo (Make music, or a feature's "+"), "⎇ new from master ▾" picks an existing branch or open PR instead, by name, number or title. A branch checked out in another worktree on this machine is moved in, uncommitted work and all; someone else's PR is worked on in place.

In someone else's PR, the agent settings the branch carries are not used: Claude Code takes the project's settings, hooks and MCP servers from the repo's main checkout instead, and Copilot runs none of the branch's `.github/hooks/`. Their `CLAUDE.md` is still read. Setup and run scripts always come from the main checkout.

## Archive or delete

**Archive…** closes the feature's open PRs and deletes its branches, here and on GitHub, then either moves its folder and chat logs to `<archive>/yyyy-mm-dd_hh-mm_<song>/` or deletes them. It shows first what would be lost. Archived features are the **Repertoire**; **Encore…** plays one again as a new feature with its history. To copy a live feature as it was at one of its chats' turns, use **Fork…** in its header (see [Turns](../chats/#turns-rewind-a-chat-fork-a-feature)).
