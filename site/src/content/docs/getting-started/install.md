---
title: Install and run
description: Prerequisites, the clone, the first launch and the Configure screen.
---

Superconductor runs from a clone. There is no installer and no packaged build: `npm ci && npm start` on macOS, Windows or Linux.

## Prerequisites

- **Node 22.12 or newer** (it is developed on Node 26) and npm.
- **git**. On Windows, Git for Windows, which Claude Code needs too.
- **gh**, GitHub's CLI, logged in (`gh auth login`). PRs, merges, wishes, auditions and Tuning all go through it.
- **One of the two agents**, logged in. Both can be used side by side; Configure → Agents picks which one new chats use.
  - **Claude Code**: a Claude subscription or API key. Log in once with `/login` in Claude Code. The copy that comes with Superconductor works: `node_modules/@anthropic-ai/claude-agent-sdk-<os>-<arch>/claude`.
  - **GitHub Copilot**: a Copilot plan and `gh auth login`.

## Clone and start

```sh
git clone https://github.com/andreakn/superconductor.git
cd superconductor
npm ci       # installs exactly the lock file (npm install may rewrite it)
npm start    # build and run
```

Other scripts, for when you work on Superconductor itself:

```sh
npm run dev        # with hot reload
npm test           # core tests against real git repos
npm run typecheck
npm run build      # what CI runs after typecheck and tests
npm run spike      # checks the Agent SDK runs under your Claude login
```

## The first launch

The first launch opens **Configure**:

1. Pick where features go (the default is `~/superconductor/features`).
2. Add your repositories: the main checkouts on this machine. Each repo gets its worktrees made from there.
3. Optionally connect Jira.

![Configure → Repositories: two repos in an orchestra, with their scripts, local files and release stages](../../../assets/screenshots/configure-repos-dark.png)

Configure writes `superconductor.local.json` in the clone (gitignored; `superconductor.local.example.json` shows every key). "⚙ Configure" in the sidebar opens it again at any time, and [Configuration file](../../reference/configuration/) lists the keys.

:::tip[Coming from Conductor?]
Configure can **import your repos from Conductor**, with their copy rules, scripts and your create-PR prompt.
:::

## Checking the machine and updating

Settings checks this machine's prerequisites and updates Superconductor in place: `git pull`, install, build, restart. On Windows, new dependencies are prepared beside the running app and swapped in while it restarts; if the new version does not start, the old one comes back and says why.

## Next

[Your first feature](../first-feature/) walks through Make music, the chat, the changes and the PR.
