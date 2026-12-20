---
title: Local LLMs
description: Ollama and the like as agents of their own beside Claude Code and Copilot.
---

Configure → Agents → Local LLMs lists servers like Ollama. Each is an agent of its own beside Claude Code and Copilot: pick it for a chat, a feature or a profile. Claude Code runs the local model against the server, so the model gets the same tools as the others.

```json
"localLlms": [
  {
    "id": "my-gpu-box",
    "name": "Ollama (my GPU box)",
    "baseUrl": "http://my-gpu-box.local:11434/v1",
    "defaultModel": "gpt-oss:20b"
  }
]
```

| Key | What it is |
| --- | --- |
| `id` | Its name in the state and the chats |
| `name` | What the pickers show |
| `baseUrl` | The server's OpenAI-compatible endpoint |
| `defaultModel` | The model new chats start on |

The list is kept only in the gitignored `superconductor.local.json`, never in a repo.
