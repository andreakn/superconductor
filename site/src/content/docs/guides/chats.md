---
title: Chats and agents
description: The central chat and the repo chats, Claude Code and Copilot, profiles, permission modes, the Plan tab and the scratchpad.
---

## Central chat and repo chats

Each feature has a **central chat** (the conductor): it runs in the feature folder, sees every repo, and can hand work to the repos' own chats and follow them up. A **repo chat** runs in that repo's worktree. Break one out from the repo's tab, or let the central chat do it when some repos need focused follow-up. The user sees and can talk to every chat; the feature's **Activity** tab gathers them all.

![The Activity tab: every chat's events in one list](../../../assets/screenshots/activity-dark.png)

Standalone chats (not in a feature) have a folder of their own under the features folder.

![The central chat of a feature](../../../assets/screenshots/chat-dark.png)

## Two agents, as equals

Claude Code runs through the Claude Agent SDK (the official Claude Code binary), GitHub Copilot through GitHub's Copilot SDK (the official Copilot CLI runtime), each under your own login. Configure → Agents picks the **main agent** new chats use; any chat can use the other. Both get the same Superconductor tools (see [Agent tools](../../reference/agent-tools/)), from one table of definitions.

[Local LLMs](../local-llms/) (Ollama and the like) and [ACP agents](../acp-agents/) (Copilot CLI, OpenCode, Gemini CLI, Codex) are agents of their own beside these two.

## Profiles

A **profile** says how much model a feature gets: the model and effort its conductor starts on, and the ones its musicians start on, per agent. The defaults:

| Profile | Central chat (Claude) | Repo chats (Claude) |
| --- | --- | --- |
| easy | sonnet, medium effort | haiku, medium |
| hard | opus, high | sonnet, high |
| critical | opus, max | opus, xhigh |

Edit them, add your own and pick the default in Configure → Agents. The profile is picked in Make music (**custom** picks the models for this one feature) and can be changed in the feature's header; each chat also has its own model and effort pickers, and beside them what it has used so far (its cost, or tokens for Copilot; see [Usage and cost](../usage/)).

## Permission modes

Every chat has a mode, with a default in Configure → Agents:

| Mode | What it means |
| --- | --- |
| Ask before acting | Asks before edits and commands; reading files in the feature is free. |
| Accept edits | File edits inside the feature go through; commands, web and MCP tools ask. |
| Plan only | The agent plans and reads, and changes nothing. |
| Bypass permissions | Never asks (as in Conductor). The worktree isolates git work, not your machine. |

Superconductor's own `Push` and `CreatePr` ask in every mode ([Agents that cannot push](../pull-requests/#agents-that-cannot-push)).

Permission prompts show in the chat and on the phone ([Offstage](../remote-access/)), with the reason when the agent gives one.

## What a chat shows

Text, thinking, tool calls and their results stream in as they happen. Stop a chat with Cmd/Ctrl+. (or Esc in the message box); what you type while it works is queued. Chats resume by session id after a restart; quit while a chat works and its turn is marked as cut short, and messages still queued are sent when Superconductor starts again, and every chat's transcript is kept on disk in Superconductor's own format. Attach files with 📎, a drop or a paste.

## Turns: rewind a chat, fork a feature

Every turn is saved when it ends: a chat in a feature keeps, per turn, how its worktrees were (a central chat's every worktree, a repo chat's its own), committed and uncommitted work alike, but not ignored files. The saves are hidden git refs (`refs/devtools/turns/…`): no branch, nothing in `git log` of your branch, nothing pushed, nothing in the PR. They go when the chat is closed or the feature archived or deleted.

**Turns** in the message bar lists them, newest first: the turn's number, the first line of the message that started it, and when it ended.

![A chat's Turns list, with Rewind on each turn](../../../assets/screenshots/turns-dark.png)

**Rewind** takes the chat back to a turn, after a confirm that says what goes:

- the worktrees are as they were after that turn: the branch where it was then (commits made since go), the files as they were, uncommitted again; untracked files made since are deleted, ignored files (`.env`, `node_modules`) stay;
- the conversation after that turn is removed from the chat;
- the agent (Claude or Copilot) starts a new session with your next message, and reads the conversation so far from `history/` in the feature folder.

Rewind is refused while any chat of the feature is working, and when commits made since that turn are already pushed: pushed history is never rewritten.

A rewind can be undone until your next message: it saves the worktrees as they were just before it (uncommitted and untracked work too) and keeps the later turns and the cut conversation. **Undo rewind**, at the top of Turns, brings all of it back, and the agent carries on in the session it had. It is refused when a worktree changed after the rewind (undoing would lose that change); your next message in the chat lets the undo go.

**Fork…** in the feature header makes a new feature as this one was after a turn: pick the chat and the turn, the title and the musicians. Each gets a new branch from where it was at that turn, with that turn's uncommitted work; the chats come along up to then, and the agents read them in `history/`. It plays in the same orchestra, with the same Jira task, brief and plan, as [Encore](../features/#archive-or-delete) does for an archived feature. The feature you forked stays as it is.

![The Fork… dialog: chat, turn, title and musicians](../../../assets/screenshots/fork-dark.png)

## When the usage limit stops a chat

When the agent's usage limit (Claude's 5-hour window, a weekly limit, a Copilot rate limit) stops a chat, a banner under it says when the limit resets. With **Resume when it resets** the chat carries on by itself once it does; **Resume now** tells it to carry on at once. **Continue with Copilot** (or **Continue with Claude** on a Copilot chat) hands the chat to the other agent right away. It is the same chat in the same worktree, and a new session reads the conversation so far (saved in `history/`) and finishes the work. Its turns count under the new agent from then on. Nothing switches agent by itself: a wish's roles stay as you chose them.

Each feature, and each standalone chat, has a budget of such automatic resumes: the **auto-resume** chip in its header (none by default). Set it before you walk away, or from the banner after a stop. One reset resumes all the feature's stopped chats and uses one. A wish worked unsupervised waits while one of its chats is stopped, instead of moving on.

To stop everything before the limit does, and choose what goes on, use [Pause everything](../usage/#pause-everything).

## The Plan tab

The feature's plan is plain files in the feature folder, which both you and the agents edit:

- `brief.md`: the goal. A feature made from a [Jira task](../jira/) starts with the task's description here.
- `plan.md`: a checklist, ticked as items are done (a section per movement in a symphony).
- `briefs/<repo>.md`: each repo's part.
- `log.md`: append-only; agents report their status and decisions there.

Your notes in the Plan tab go to the chats they are for.

![The Plan tab: the checklist with its progress, the brief, each musician's brief and the log](../../../assets/screenshots/plan-dark.png)

## Changes, comments and the Run tab from the chat

Agents see the feature's changes as you do (GetWorkspaceDiff), can leave inline comments in the Changes view and read yours, read your terminals, and start and stop the Run tab's programs to check their work. See [Repositories and scripts](../repositories/).

## Scratchpad and notes to self

The terminal drawer has a **Scratchpad** on its right: tabs of plain notes that save as you type. "+" makes a note for the feature (`<feature folder>/scratchpad/*.md`) or for one of its repos (shared by every feature with that repo).

Right-click a feature or chat in the sidebar for **Note to self…**: pick the hall, the feature or one of its repos, write, and it is added (dated) to that note-to-self note. The hall's note shows as the tab **⌂ note-to-self** in every feature of the hall.

## Speech to text

Dictate instead of typing, in the window's text fields: the message box, Make music, dialogs, Configure. It is off until you turn it on in **Configure → Look & sound → Speech to text**, on each machine for itself.

![Speech to text in Configure: the switch, the language and the three models](../../../assets/screenshots/speech-dark.png)

1. Tick **Show microphone buttons in text fields** and pick the language you speak, Norwegian or English.
2. Download a model. Nothing is downloaded before you ask for it:

   | Model | Size | What to expect |
   | --- | --- | --- |
   | Whisper base | 145 MB | Fast. Fine for English, poor in Norwegian. |
   | Whisper small | 302 MB | Good in both. Runs on any machine. |
   | Whisper large v3 turbo | 566 MB | The best in both. Needs a graphics card with 16-bit shaders (any Apple silicon Mac has one). |

3. Click the microphone in a text field, speak, and click it again (it is a red stop button while it records). The text goes in at the cursor, after a moment; you read it and send it yourself. **Esc** cancels, and does not stop the agent. A dictation stops by itself after 10 minutes.

Right-click a microphone to change the language or open the settings. If the field is gone when the text is ready (you switched chats), the text is shown with a **Copy** button instead of landing somewhere else.

**The audio stays on your machine.** A Whisper model runs there, in the window; the recording is kept in memory only, and nothing is sent anywhere. The model itself is downloaded once from Hugging Face, and checked, into Superconductor's data folder; **Delete** removes it again.

Password, number and date fields, fields that hold a secret, the terminal and the code editor have no microphone, and neither has [Offstage](../remote-access/). macOS asks once whether Superconductor may use the microphone; started with `npm start`, the question can name your terminal instead. Without a graphics card it can use, the model runs on the processor, which takes longer. Speech to text is tested on macOS only so far, not on Windows or Linux.

## Sounds and notifications

A sound (Configure → Sounds) plays when an agent is done or needs you; a wish worked unsupervised only gets a very subtle tick as it moves between steps.

**Snooze** a feature or a standalone chat to stop it calling for you while it works on: right-click its row → **Snooze 1 hour**, **Snooze until tomorrow 08:00** or **Snooze until it changes**. While snoozed (💤 on the row) it plays no sound, shows no notification, is left out of the 🔔 and the Dock badge, is not paged to your phone, and its Stream Deck key sleeps. A new question or permission request wakes it at once; "until it changes" also wakes it when a turn ends. **Wake up** ends it early. **Mark done** marks every chat of the feature read.

**Quiet hours** (Configure → Look & sound) hold every sound, notification and phone page for the night, for this machine; `to` before `from` spans midnight. What waits is paged once they end. The phone is also not paged while you are using the desktop (any input in the last two minutes).

## Attention and the inbox

Every chat and every feature is in one of five states: **needs you** (a question or permission request waits for an answer), **failing** (a turn stopped on an error you have not seen, or a PR has failing checks, conflicts or requested changes), **ready for review** (a chat finished while you were away, or a PR waits for a review or your merge), **working**, or **done**. With the first three comes a line, **waiting for: …**: the question the chat asks, the error it stopped on, or what the PR waits for. The sidebar rows, the Board and Offstage's phone page show the same state and line, because one function decides them.

At the foot of the Music tab, **Group by attention** lists the features under their state, most urgent first (**Group by status** goes back to the status sections and your folders; folders and dragging are off while grouped).

The 🔔 at the top of the sidebar is the inbox: the last 50 times a chat asked, stopped or finished while you were elsewhere, newest first, the unread ones in bold, with what it was about. Clicking one opens its chat; **Next unread** (⇧⌘U on macOS, Ctrl+Shift+U on Windows and Linux) opens the most urgent unread one, and **Mark all read** clears them. The inbox is kept while the window is open, not across a restart.

![The sidebar grouped by attention, with the inbox open](../../../assets/screenshots/attention-dark.png)
