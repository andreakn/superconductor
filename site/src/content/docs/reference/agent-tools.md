---
title: Agent tools
description: What Superconductor lets the agents do, beyond their own tools.
---

Every chat gets Superconductor's tools beside the agent's own, from one table of definitions: as MCP tools for Claude Code and as Copilot tools for Copilot, with the same names and behaviour. They are how a chat sees the feature's changes, drives the Run tab, reports to the plan, hands work to other chats and records lessons. Reviews get a read-only set.

## Changes and terminals

| Tool | What it does |
| --- | --- |
| `GetWorkspaceDiff` | The feature's changes against each repo's base branch, as the Changes view shows them |
| `DiffComment`, `GetDiffComments` | Leaves comments on lines of the changes, and reads yours |
| `GetTerminalOutput` | Reads your terminals in Superconductor, such as a dev server started by the Run button |

## Programs

| Tool | What it does |
| --- | --- |
| `ListPrograms`, `StartProgram`, `StopProgram` | The Run tab's programs, started in the Run tab where you can see them |
| `FetchLocal` | Calls a program's endpoints to check that it works |
| `Screenshot` | A picture (1280×800) of a program's page as it renders, to see what was built |
| `ReadPage` | A program's page as text after its scripts ran: title, visible text, and its headings, links, buttons and form fields |

`Screenshot` and `ReadPage` open pages on this machine (`localhost`) at a port that a run script of the feature declares, and only while that program runs; without a URL they take the running program's own (a repo chat's repo first). They work out of sight, so the Preview tab need not be open. A wish's verifier is told to use them (after `StartProgram`) when the wish's repo declares a URL.

An external site (http or https) needs your OK first. The first time an agent asks for a page on a site it may not open, its chat shows a card with the site and the page: **Allow for this feature**, **Allow for _repo_ (every feature)** (the repo chat's repo, or each of the feature's repos in the central chat) or **Don't allow**. Your answer goes back to the agent as a message. A site is its origin (scheme, host and port), so allowing it allows every page on it, but not its subdomains, and a redirect to another site (a login page, say) is blocked like any other. "Don't allow" is not remembered: the next call asks again. A feature's sites are kept in its folder (`sites.json`), a repo's on this machine with the hall's state, never in the repo. The feature's **Run** tab lists them under **Sites agents may open**, each with where it counts and a **Revoke** button. `file:`, `data:` and other URLs are always refused.

## The feature

| Tool | What it does |
| --- | --- |
| `ReportStatus`, `Log` | Where a repo's work stands, and notes to the feature's log |
| `AddTodo`, `CompleteTodo`, `RemoveTodo` | Steps only you can do, on your to-do list |
| `GetFeatureStatus` | Every repo's status, chat, git state and PR |
| `SetFeatureTitle`, `SetChatTitle` | Keep titles current, and give the feature or chat its [picture](../../guides/features/#pictures) |
| `SetComponents` | Which of a repo's components the feature touches |
| `LinkJira` | Links a repo to its Jira issue |
| `LinkedFeatureChats` | The chats of linked features, for context |
| `StartFeature` | Starts a separate piece of work as its own feature, linked to this one |
| `ProposeRepos`, `AddRepo` | Proposes repos for a feature, or adds one it is sure of |

## Pushing

Only where **Let agents push through Superconductor** is on (Configure → Agents; see [Agents that cannot push](../../guides/pull-requests/#agents-that-cannot-push)).

| Tool | What it does |
| --- | --- |
| `Push` | Pushes a repo's branch to origin outside the agent's sandbox, once you approve; `force` after a rebase, with a lease |
| `CreatePr` | Opens a pull request from the branch, pushing it first if needed, with one approval for both |

## Other chats

| Tool | What it does |
| --- | --- |
| `StartRepoChat`, `MessageRepoChat`, `GetRepoChat` | Breaks out a repo's chat, steers it and reads what it is doing |
| `GetCentralChat` | A repo chat's view of the central chat |
| `PromoteChat` | Makes a standalone chat into a feature |

## Lessons and wishes

| Tool | What it does |
| --- | --- |
| `ListLessons`, `RecordLesson`, `UpdateLesson`, `RetireLesson`, `GetRepoFeedback` | A repo's lessons (each with its stage: on trial with its progress, or in force), and the review feedback behind them. A Coda run's `RecordLesson` must cite its `evidence` (a review comment URL, or the feature and file, e.g. `finse: you.md`) or it is refused |
| `TriageVerdict`, `VerificationVerdict` | How an unsupervised wish's triage and verification report their findings. A ready triage gives `done`, what done means (each item a checkable outcome and how it is checked), or it is refused; the plan ends with it as a checklist. The verifier grades each item in `done` (pass or fail, with a note): a failed or ungraded item means not approved. Each of the verifier's `fixes` starts with what it cites in brackets, a rubric criterion (`[Tests pass] …`) or a done-means item (`[Done: <the item>] …`); a verdict with an uncited fix is refused |
| `ReproductionVerdict` | How the second fresh chat that checks a not-approved verdict reports: for each fix, whether it reproduced it, with a note. Only the reproduced fixes go back to the implementer; none reproduced counts as approved at medium risk or higher. Taken only from that chat, and only with a finding for every fix |

## Automations

| Tool | What it does |
| --- | --- |
| `AutomationReport` | How a run of an [automation](../../guides/automations/) says what it came to: `nothing` (it archives itself if its worktree is clean) or `found`, with a short summary for the inbox. Only in the run's central chat |

## Auditions

| Tool | What it does |
| --- | --- |
| `AuditionComment`, `AuditionDraft`, `AuditionDropComment`, `AuditionVerdict` | Drafts a review's line comments and verdict; a comment can name the repo's lesson it applies (`lesson`); the only tools a review gets, and none of them changes code |
