# Superconductor plan

A personal (and maybe team-internal) desktop app, macOS, Windows and Linux, for running
coding agents (Claude Code, GitHub Copilot) in parallel git worktrees. Not for sale.

## Stack

| Part | Choice |
| --- | --- |
| Shell | Electron + React + TypeScript (electron-vite) |
| Agents | `@anthropic-ai/claude-agent-sdk` and `@github/copilot-sdk` in the main process |
| Git | the `git` CLI via `execFile`, one worktree per workspace |
| GitHub | the `gh` CLI |
| Terminal | `node-pty` + `xterm.js` |
| Storage | JSON state file; Claude Code keeps transcripts (see DECISIONS) |
| Diffs | `@git-diff-view/react` or diff2html |
| Packaging | none: run from a clone (`npm install && npm start`) |

The main process owns git, agent sessions, ptys and state; the renderer is UI
only, over typed IPC. A **feature** is `<features folder>/<song>/` with a
worktree per repo (`<song>/<repo>/`), optionally tied to a Jira task with a
subtask per repo (`jira.txt`). Per-repo config in `.devtools/config.json`:
setup/run/archive scripts and files to copy. This machine's config
(`superconductor.local.json`, gitignored): features folder, repos, Jira, terminals.

## Phases

Phases 0–10 (proof of concept through multi-repo features) are done; their log is in `docs/DECISIONS.md`. What comes next is `docs/ROADMAP.md`, ordered, one GitHub issue per item.

## Windows from day one

- Claude Code needs Git for Windows; run repo scripts through its `bash`.
- Stop processes with a tree kill (`tree-kill`), not signals.
- `core.longpaths=true` for worktrees; watch for CRLF in diffs.
