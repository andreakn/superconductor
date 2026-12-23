---
title: Liner notes
description: A static site of summaries of every archived feature, written by itself.
---

**Liner notes** are a summary of each archived feature and each finished movement, written by itself as a static site (Configure → Liner notes folder; by default `liner-notes/` beside the archive).

Each note says:

- what the feature was about: its wish, brief or first prompt;
- its PRs, with their opening paragraphs and screenshots;
- what it took per phase (planning, implementing, verifying): wall time spent and looked at, **your prompts** and **cues** (Superconductor's own messages to the chats), compute, cost, tokens and models.

Browse it by date or by repo, with trend charts, in the sidebar's **Liner notes**, on the phone, or by opening its `index.html`. **Rebuild all** writes notes for every archived feature.

## A summary by an agent

Notes are built from what the feature holds, without calling a model. If you want a paragraph on top that says what changed and why, tick **Liner notes summary** in Configure (`linerNotesSummary` in the [configuration file](../../reference/configuration/#folders)). It is off by default.

With it on, each feature's note gets a **Summary** as its first section when the feature is archived:

- Your **main agent** writes it, in one short question under your own login, from the feature's title and brief (or wish), its PRs and the end of its `log.md`. It has no tools. Claude Code uses Haiku; a local LLM source uses its default model. GitHub Copilot uses its default model, as there is no choice of a smaller one here yet.
- The plain note is written first, and archiving never waits. If the agent fails or gives nothing, the plain note stays.
- **What it cost** is shown beside it: "Written by claude-haiku-4-5 · $0.01", or tokens when the agent reports no money. It is not part of the feature's own cost, so it is not in the note's metrics, the trends or the [Usage view](../usage/).
- A feature with no PRs and nothing in its log is not asked about.

Finished movements get no summary. **Rebuild all** keeps the ones already written and never asks for new ones, so features archived while the setting was off stay without.
