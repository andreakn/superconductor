---
title: ACP agents
description: Copilot CLI, OpenCode, Gemini CLI and Codex as agents of their own, through the Agent Client Protocol.
---

Configure → Agents → ACP agents lists other coding agents that speak the [Agent Client Protocol](https://agentclientprotocol.com) (ACP). Each is an agent of its own beside Claude Code and Copilot: pick it for a chat, a feature, a profile, or a wish's triage, implementer or verifier.

Superconductor starts the agent as a program in the chat's folder and talks to it over stdio. The agent keeps its own login: sign in with it once in a terminal. Superconductor never sees that login.

| Preset | Command | Install | Costs |
| --- | --- | --- | --- |
| Copilot CLI | `copilot --acp` | `npm install -g @github/copilot`, then sign in with `copilot` | your Copilot plan |
| OpenCode | `opencode acp` | `npm install -g opencode-ai` | free models (`opencode/…-free`), or your own providers |
| Gemini CLI | `gemini --acp` | `npm install -g @google/gemini-cli` | a Google account or API key |
| Codex | `codex-acp` | `brew install codex-acp` (Zed's adapter) | a ChatGPT plan or API key |

**Test** starts the agent, asks what it can do (whether it resumes its sessions, how it signs in), and stops it again. No session is opened, so nothing is used.

```json
"acpAgents": [
  { "id": "opencode", "name": "OpenCode", "command": "opencode", "args": ["acp"] }
]
```

| Key | What it is |
| --- | --- |
| `id` | Its name in the state and the chats (the agent is `acp:<id>`) |
| `name` | What the pickers show |
| `command` | The program, on PATH or by its full path |
| `args` | Its arguments, one per entry (no shell, nothing is split) |

## In a chat

- **Tools:** Superconductor's tools (ReportStatus, Log, the diff and PR tools…) reach the agent as an MCP server named `superconductor`, on this machine only, behind a token of the session's own. The agent may name them `superconductor_ReportStatus` or the like.
- **Permissions:** the chat's mode answers the agent's permission requests. Bypass answers yes, Accept edits allows edits inside the feature, and otherwise you are asked in the chat.
- **Models:** the agent's own models are listed once it has run a session. An ACP agent has no effort setting.
- **Resuming:** a chat resumes the agent's session after a restart when the agent can. Otherwise it starts a new session and says so.
- **Not there yet:** question cards (the agent asks in its reply instead), steering a running turn, and subagents.

The list is kept only in the gitignored `superconductor.local.json`, never in a repo. On macOS and Linux the program is started without a shell. On Windows an npm-installed agent is a `.cmd` file, which only starts through the shell, so anything but an `.exe` is started that way there.
