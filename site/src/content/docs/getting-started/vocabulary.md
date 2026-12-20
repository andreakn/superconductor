---
title: The vocabulary
description: Superconductor speaks music. Here is what each word means.
---

The window's vocabulary is music. Buttons that do something keep plain words (Merge, Create PR, Run, Archive); the nouns are the orchestra's.

Why music? Superconductor started as a replacement for Conductor, an app with a train theme. A conductor also leads an orchestra, so this app took music, orchestras and concerts instead, and its name is a tongue-in-cheek homage to that app and to superconductivity, a current with no resistance at all. [How it started](../../why/#how-it-started) has the whole story.

## How the words fit together

Every piece of work is a **feature**, played by an **orchestra**: the repos that belong together. Its central chat is the **conductor**, who reads the whole score and hands parts to the **musicians**, a chat per repo. A small feature is a **sketch**, an ordinary one a **piece**, and work that comes in waves is a **symphony** in **movements**. Features live in a concert **hall**: a root folder with its own features, archive and lessons.

A change goes from rehearsal (🎧 a test environment) to the stage (🎭 prod), and the **Playbill** shows what is on each. **Tuning** gets the orchestra's dependencies back in tune. Once the music stops, the feature joins the **repertoire**, where an **encore** can play it again, and the **coda** keeps what it taught for the next one. **Liner notes** tell its story.

## The words

| Term | What it is |
| --- | --- |
| **Feature** | The unit of work: a folder named after a song, with a worktree per repo, a central chat, a plan and its PRs. |
| 🎵 **Sketch** | A feature too small to follow: no Jira prompt (unless Jira is required), no release tracking, and it archives itself once merged. |
| 🎶 **Piece** | A feature followed all the way into prod (the default): it archives itself once every repo's change is verified there. |
| 🎼 **Symphony** | A feature delivered in movements over time (prepare, migrate, clean up…), followed per movement and archived by hand. A second movement makes any feature a symphony. |
| **Movement** | One wave of a feature delivered in waves (I, II, III…): its own goal, repos and branches. |
| **Orchestra** | A group of repos that play together (a customer's, your own), with settings of its own: Jira, folders, branch prefix, PR style, release tags, Azure tenants, Slack. A feature only ever has repos from one orchestra. |
| **Conductor** | A feature's central chat: it sees every musician and passes work on to their own chats. |
| **Musicians** | The repos playing in a feature or an orchestra, each with its worktree and, once broken out, its own chat. |
| **Profile** | How much model a feature gets ("easy", "hard", "critical"): the model its conductor starts on and the one its musicians start on, per agent. |
| **Make music** | The box at the top of the sidebar that starts a feature. |
| **Repertoire** | Archived features. **Encore…** plays one again, as a new feature with its history. |
| **Hall** | A concert hall is a root folder with its own features, chats, archive, liner notes, lessons and run logs. Every hall runs at once; the window shows one. |
| **Wish** | A GitHub issue labelled `wish` in one of your repos: work an orchestra can do unsupervised. |
| **Commission** | A wish carried by Slack instead of a GitHub issue. |
| ✈ **Autopilot** | Takes a feature's PRs all the way: opens, resolves conflicts, answers reviews, fixes CI, merges. |
| **Audition** | An agent's read-only review of a PR whose review was requested of you. |
| **Coda** | What finished features teach, kept per repo on this machine as lessons every new chat is told. |
| **Law of the land** | A lesson told in every chat, in every hall, whatever the repo. |
| **Playbill** | Per repo, what version is on each stage and the merged PRs that have not reached the next one. |
| **Tuning** | Each orchestra's open Dependabot security alerts, and a sketch that fixes them. |
| **Liner notes** | A static site of summaries of every archived feature: what it was about, its PRs, what it took. |
| **Offstage** | The phone page: your running Superconductor from a phone or another computer. |
| **Radio** | Instances on the same network finding each other, so one phone can drive all of them. |
| **Ether** | A relay you deploy on Cloudflare for remote access from behind a VPN. |
| **Artifacts** | What the agents make besides code to check in (reports, analyses, diagrams), in the feature's `artifacts/` folder. |
| **Linked features** | Other features (live or archived) a feature's agents read for context. |
| **Scratchpad** | Plain notes beside the terminal, per feature or per repo. |
| 🎼 / 🎧 / 🎭 | A release recorded (tagged), in rehearsal (a test environment), on stage (prod). |
| 𝄐 | A paused feature (a fermata: held, to go on later). |
