# Superconductor roadmap

The backlog is the repo's GitHub issues; this page is the order. One line per item, linking its issue and the section of `docs/analysis-2026-12.md` (the Dec 2026 audit and competitor analysis) it comes from. Deferred work is recorded as an issue, nowhere else; `docs/DECISIONS.md` records what was decided.

How work gets done: milestone A items are specified and testable, so they are labelled `wish` a few at a time and worked unsupervised (store and transcript changes should grade medium and wait for a human). B and C items are pieces steered by hand, one in progress at a time. Each merge gets its numbered decision with its OS note.

## A: Reliability (first; in this order)

1. #145 App log, swallowed errors routed through it (§6.8)
2. #101 Harden the state store: corrupt vs missing, backups, fsync (§6.1)
3. #102 Transcripts: tolerate a torn line, cache a view per chat (§6.2, §6.3)
4. #103 Default timeouts for git/gh, prompts off, per-feature timeout in revise() (§6.5)
5. #104 Prune state, compact JSON (§6.4)
6. #105 Persist interrupted turns, queued messages, hand-over notices (§6)
7. #106 Revise/autopilot/supervisor wiring out of index.ts, tested (§6.7)
8. #107 Remote and radio invoke allow-listed, zod-validated (§6.6)

## B: Product gaps

- #108 Attention as a first-class state, grouped sidebar, inbox (§4.2)
- #109 GitHub review threads in the Changes view (§4.1)
- #110 "Fix this" on a failing check or review thread (§4.1)
- #111 Changes view: side-by-side, discard a hunk, edit in the diff (§4.1)
- #112 Checkpoint per turn, rewind, fork a feature (§4.3)
- #113 Live cost in the composer, Usage view (§4.4)
- #114 Park a chat on a usage-limit error, resume when it resets (§4.4)
- #115 Preview tab with Screenshot and ReadPage tools (§4.5)
- #116 Conflict preview across live features (§4.6)
- #117 One automations inbox with schedule triggers (§4.8)
- #204 Webhook triggers for automations: generic, Sentry, Linear (left out of #117) (§4.8)
- #118 Verifier: "done means" contract, scored examples, reproduce findings (§5.3)
- #119 Shadow mode when widening maxMergeRisk, verdict log (§5.5)
- #120 Unattended runs: stall timeout, attempt counter, caps, wish dependencies (§5.1)
- #121 Coda: trial period, source on every lesson (§5.7)

## C: Strategic

- #122 Documented HTTP API and CLI (after #107) (§4.10)
- #123 ACP adapter: Codex, Gemini CLI, OpenCode (§4.12)
- #124 Split App.tsx, selector store, virtualised chat (§6)
- #125 Offstage from the React components, retire remote-page.ts (after #124)
- #126 Coda learns from Auditions (§4.11)
- #127 Per-repo `.devtools/wish.md` for the pipeline (§5.1)

## Later

Deferred items from the decisions log, each with its line reference in the issue: #128 Linux testing · #129 Jira as a wish source · #130 per-hall repos and Jira · #132 shouldReEncrypt · #133 empty Jira subtasks · #134 Commissions slash command and buttons · #135 tablet layout terminals and halls · #136 Offstage new feature parity · #138 auditions start automatically · #139 liner-notes summary by an agent · #140 stacked movements · #141 repo dependencies and waves · #142 Offstage skin, sounds, push · #143 peer folder browser · #144 Todo drag, due dates, search · #146 decisions log housekeeping.

## Not planned

Cloud sandboxes or hosted execution; a merge queue without a verifier; several agents on one task; containers as a requirement; packaging and signing. Reasons in `docs/analysis-2026-12.md` §7.

## Cadence

Weekly: label the next two or three A items `wish`, review the morning after. Monthly: re-run the competitor scan (Encore the "Superconductor competitive analysis" chat) and tick off what shipped here. The verdict log (#119) and liner notes say whether the pipeline changes paid off.
