---
title: Why Superconductor
description: What Superconductor is for, and what it does that a terminal full of agents does not.
---

Coding agents are good at a task. They are bad at the rest of the job: keeping several tasks apart, keeping track of which branch is where, opening the PR, answering the review, fixing CI, checking the change reached production, and remembering what the last review taught them.

Superconductor is a desktop app that takes that part. You describe what you want, it makes a **feature**: a folder with a git worktree for every repo involved, a chat for the whole feature and one per repo, and the plumbing to run the code, review the changes, open the PRs and follow them to production. Several features run side by side without stepping on each other, because every one has its own worktrees.

## What it does

- **Parallel work without collisions.** Every feature gets its own worktrees, on its own branches, with its own ports. Ten agents can work at once on one machine.
- **Multi-repo features.** A change that touches the web app, the API and a shared library is one feature with three repos. The central chat sees all of them and hands focused work to a chat per repo.
- **Two agents, as equals.** Claude Code and GitHub Copilot run through their official SDKs under your own login. Pick one per chat, per feature, or as the default. Local models through Ollama can join too.
- **The whole loop, not just the diff.** Changes with inline comments, a Run tab with every program, PRs opened and merged from the app, Copilot's review answered, CI fixed, the release followed to test and prod.
- **Unsupervised when you want it.** Label a GitHub issue `wish` and an orchestra can triage, plan, implement, verify with a second model, open the PR, fix the review and merge it, within a budget and a risk grade you set.
- **It learns.** Coda reads what finished features taught (review comments, CI fixes, your corrections) and proposes lessons that every new chat in that repo is told.
- **From your phone.** Offstage shows what needs you, answers questions and permissions, adds wishes and starts features, over Tailscale, your local network or a relay you deploy yourself.

## What it is not

- Not a hosted service. It runs from a clone on your Mac, Windows or Linux machine, and talks to GitHub with your own `gh` login.
- Not a middleman for your credentials. Authentication belongs to the agents: Superconductor never reads, stores or forwards their tokens, and never calls the model APIs itself.
- Not for sale. It is a personal and team-internal tool, published under the AGPL.

## Who it is for

Developers who already run coding agents and want to run more of them at once, across more repos, with less bookkeeping. If you spend your day switching between branches, PRs and review threads for work an agent wrote, this is the app that keeps that straight.
