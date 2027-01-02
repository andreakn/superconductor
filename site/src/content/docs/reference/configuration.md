---
title: Configuration file
description: Every key of superconductor.local.json, and the environment variables that start the app.
---

Configure writes `superconductor.local.json` in the clone. It is gitignored and machine-wide (shared by every hall); `superconductor.local.example.json` in the repo is a starting point. Secrets (Jira, Slack, Spotify, the radio's station name) are sealed with the OS keychain and never reach the window.

## Folders

| Key | Default | What it is |
| --- | --- | --- |
| `featuresRoot` | `~/superconductor/features` | Where feature folders go |
| `chatsRoot` | the features folder | Where standalone chats' folders go |
| `archiveRoot` | `~/superconductor/archive` | Where archived features go |
| `codaRoot` | `coda/` beside the features folder | Each repo's lessons and review feedback, and the scored example verdicts you write for its wish verifiers (`<repo>/verifier-examples.md`, see [Wishlist](../../guides/wishlist/#calibrating-the-verifier-scored-example-verdicts)) |
| `linerNotesRoot` | `liner-notes/` beside the archive | The liner notes site |
| `linerNotesSummary` | off | `true`: the main agent (`defaultAgent`) writes one paragraph for each feature's [liner note](../../guides/liner-notes/#a-summary-by-an-agent) when it is archived |

## Repos

| Key | What it is |
| --- | --- |
| `branchPrefix` | Branch prefix for features (default `feature`) |
| `repos[]` | Each repo: `name`, `path`, `label`, `line` (its orchestra), `scripts` (`setup`, `archive`, `run[]`), `localFiles` (patterns), `releaseStages`, `releaseStrategy`, `ignoreTags`, `ignoreTagsFile`, `azure`, `autoCopilot`, `autoCi`, `autopilot`, `autopilotCustomers`, `wishes` (`off`, `parallel`, `on`, `channel`), `tuningMute`, `auditions` (`start`: `requested` to [start by themselves](../../guides/auditions/#starting-by-themselves) when your review is requested by name, absent for on click; `post`: `draft` or `auto`; `instructions`; `keepDefault`) |
| `lines` | Each orchestra's own settings, by name: Jira, who moves its issues, folders, branch prefix, PR instructions, release stages, Azure tenants, Slack, unsupervised work, autopilot |
| `releaseStages[]` | For every repo: `{ name, pattern }`, e.g. test = `*_TEST_v*` |
| `monikersFile` | A file with `moniker path description` per line |

## Agents

| Key | What it is |
| --- | --- |
| `defaultAgent` | Which agent new chats use: Claude Code or GitHub Copilot |
| `defaultMode` | The permission mode new chats start in (default: bypass) |
| `agentPushes` | `true`: agents may ask Superconductor to push and open PRs for them, each time with your approval ([Agents that cannot push](../../guides/pull-requests/#agents-that-cannot-push)). Default: off |
| `agentProfiles[]` | Profiles ("easy", "hard", "critical"…): which models a feature's chats start on |
| `defaultProfile` | The profile Make music opens on, and wishes' features get |
| `localLlms[]` | Local LLM servers, each an agent of its own |
| `acpAgents[]` | ACP agents (Copilot CLI, OpenCode, Gemini CLI, Codex): the command that starts each ([ACP agents](../../guides/acp-agents/)) |
| `quietHours` | `from`, `to` (`"22:00"`, `"07:00"`, local time): no sounds, notifications or phone pages then ([Sounds and notifications](../../guides/chats/#sounds-and-notifications)) |

## Pull requests and reviews

| Key | What it is |
| --- | --- |
| `prInstructions` | How PRs should be written; added to Create PR requests to the agent |
| `reviewInstructions` | What auditions look for, instead of the built-in default |
| `autopilotCustomers[]` | PR authors whose approved auditions may go on autopilot |

## Integrations

| Key | What it is |
| --- | --- |
| `jira` | `level` (`off`, `optional`, `expected`, `required`), `site`, `email`, `token`, `project`, `concerts`, `testerField` |
| `lines.<name>.jiraStatus` | `manual`: Superconductor moves the orchestra's Jira issues along as the work advances, and you can take one over in the feature's Jira tab. Absent: automatic, Jira's own workflow follows GitHub |
| `commissions` | The Slack tokens and allowlist for Commissions |
| `spotify` | The Spotify app's client id and the playlist |
| `remote` | `enabled`, `bind` (`tailscale`, `lan`, `ether`), `port`, `etherUrl` |
| `radio` | `enabled`, `station` (sealed), `peers[]`, `pagerUrl` |
| `instance` | `name`, `tags[]`, `staleAfterMinutes` |

## Terminals and look

| Key | What it is |
| --- | --- |
| `shellPath` | Shell for terminals (default `$SHELL`, PowerShell on Windows) |
| `bashPath` | bash for repo scripts (default: bash on PATH, or Git for Windows' bash) |
| `terminalFont` | A Nerd Font your prompt needs |
| `openWith` | Commands to open a folder in an app, `{path}` replaced |
| `favouriteYear` | The year new features' songs are picked around |

## Environment variables

| Variable | What it does |
| --- | --- |
| `SUPERCONDUCTOR_DATA` | Where the app keeps its state and transcripts. A throwaway folder starts the window in the background. |
| `SUPERCONDUCTOR_CONFIG_DIR` | The folder `superconductor.local.json` is read from, instead of the clone |
| `SUPERCONDUCTOR_BACKGROUND` | `1` starts the window in the background, `0` brings it to the front |
| `SUPERCONDUCTOR_VIEW` | The view to open on start |
| `SUPERCONDUCTOR_SCREENSHOT` | Take a screenshot on start, for checks from a script |
| `DEVTOOLS_*` | What repo scripts get: see [Repositories and scripts](../../guides/repositories/) |
