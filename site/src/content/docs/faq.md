---
title: FAQ
description: Questions people ask before they try Superconductor.
---

### Is it free? Is it open source?

Yes. Superconductor is published under the [GNU Affero General Public License v3.0](https://github.com/andreakn/superconductor/blob/main/LICENSE), the Ether relay included. It is a personal and team-internal tool, never commercial. You pay your own agents: a Claude subscription or API key, a Copilot plan, or the electricity for a local model.

### Does it send my code or credentials anywhere?

No. Authentication belongs to the agents: Claude Code runs through the Claude Agent SDK and Copilot through GitHub's Copilot SDK, each under your own login. Superconductor never reads, copies, stores or forwards their credentials, and never calls the model APIs itself. GitHub is reached with your own `gh` login, Jira and Slack with tokens sealed in your OS keychain. Nothing is hosted: the app runs from a clone on your machine.

### Which agents does it support?

Claude Code and GitHub Copilot, as equals; local models through an OpenAI-compatible server such as Ollama, run by Claude Code against that server. The main agent is a setting; any chat can use another.

### Which platforms?

macOS, Windows and Linux, from a clone (`npm ci && npm start`). Every feature is written to work on all three; Linux is the least tested.

### Why is everything named after songs and orchestras?

Superconductor started as a replacement for Conductor, an app with a train theme. A conductor also leads an orchestra, so this one took music instead, and features need names that are easy to tell apart: a song title is more memorable than a branch name. The name itself is a homage to Conductor and to superconductivity, current with no resistance; [Why Superconductor](../why/#how-it-started) tells the story. The window's vocabulary follows: orchestras, conductors, musicians, movements, the repertoire, the playbill, the coda. Buttons that do something keep plain words (Merge, Create PR, Run, Archive), and nothing a repo sees carries the app's name. See [the vocabulary](../getting-started/vocabulary/).

### Does it run several agents at once?

Yes. Every feature has its own worktrees, branches and ports, so any number of features can run side by side on one machine, and several machines can share a wishlist.

### How does unsupervised work stay safe?

A wish is verified by another model against a rubric before its PR is opened, and graded for merge risk; only **low** risk is merged by itself, and only where the orchestra allows it. Raising that level starts a shadow trial: the first few verdicts at the new level wait for your OK before it merges them by itself. The cost per wish is shown and can be capped. Anything the agent is unsure about gets `sc:needs-human` on the issue and waits for you. See [Wishlist](../guides/wishlist/).

### Do I need Jira? Slack? Cloudflare?

No. Jira is optional (and can be required per orchestra if your team wants it). Slack is only for Commissions and for telling reviewers. Cloudflare is only for the Ether relay, and only when Tailscale or your local network will not reach the machine.

### Can I use my existing branch or someone else's PR?

Yes: when adding a repo to a feature, "⎇ new from master ▾" picks an existing branch or an open PR instead. A branch checked out in another worktree on this machine is moved in, uncommitted work and all.

### What does a repo have to contain?

Nothing. Optionally a `.devtools/` folder with scripts, what runs where, and review instructions; see [.devtools in a repo](../reference/devtools/).

### How do I keep it up to date?

Settings updates Superconductor in place: `git pull`, install, build, restart. On Windows, new dependencies are prepared beside the running app and swapped in while it restarts; if the new version does not start, the old one comes back and says why.

### Where are my transcripts, state and lessons?

The app's state and chat transcripts are in its data folder (`SUPERCONDUCTOR_DATA` overrides it); features, the archive, lessons (Coda) and liner notes are in the folders you pick in Configure, per hall. Nothing is written into your repos besides the worktrees.
