# Superconductor: analysis, competitors and recommended changes

Date: 2026-12-19/20. Sources: a read-only audit of `/Users/andreakn/home/code/superconductor` (main at #100, 2026-12-18), the decisions log and GitHub issues, and web research on the Dec 2026 market. Claims about the code were spot-checked against the source; claims about competitors come from their docs, changelogs and reviews (URLs at the end). Anything marked *(uncertain)* rests on a single or secondary source.

## 1. Summary

Superconductor is further along than most of the market on the *lifecycle* side: multi-repo features, issue-to-merge unsupervised work with a second-model verifier and risk grading, PR autopilot, release tracking across stages, Dependabot fixing, lessons learned per repo, and multi-machine coordination. No competitor found combines all of those, and the ones that tried to do the unsupervised part at scale (Gas Town, Terragon, Vibe Kanban) either shut down or published cautionary tales. Superconductor's profile (free, local-first, bring-your-own-login, multi-harness, verification gate before any autonomous merge) is exactly the profile of the 2026 survivors.

Where competitors are clearly ahead is the *interactive* loop and the *robustness* underneath it:

- **Review loop.** Conductor lets you edit files inside the diff and imports GitHub review threads into it; Zed accepts or rejects per hunk; Orca and Paradev have a "send this failing check / review thread to the agent" button. Superconductor has unified diff plus line comments only, no side-by-side, no hunk actions, no editor.
- **Attention routing.** Claude Code's Agent View groups sessions by *Ready for review / Needs input / Working / Done* with one-line summaries and peek-and-reply; cmux and Warp mark the exact pane that needs you and keep an inbox with jump-to-unread. Superconductor has a bell, badges and sounds, but attention is computed inside a 3,100-line `App.tsx` and there is no inbox.
- **Checkpoints and forks.** Conductor snapshots every turn with rollback; Codex forks a chat into a new worktree to try a second approach; Claude has `/rewind`. Superconductor has neither.
- **Cost and quota handling.** Conductor shows an estimated cost per chat in the composer, a usage page by model and workspace, and auto-resumes chats when the subscription window resets; Codex warns at 70 % and 85 % of monthly spend. Superconductor shows cost per wish and in liner notes, but not live per chat, and a usage-limit stop is just an error.
- **Browser and verification.** Claude Desktop starts dev servers and auto-verifies with screenshots; Vibe Kanban and Paradev embed a browser the agent can drive. Superconductor's Run tab gives a 🌐 link only.
- **Robustness.** The audit found a state file that loads as empty if corrupt and is then overwritten, transcript parsing that throws forever on one torn line, no default timeout on `git`/`gh` calls, a serial revise/autopilot loop that one hung call freezes, and a 1.1 MB state file rewritten synchronously and pushed whole to the renderer on every update.

On the unsupervised side the pipeline is the most complete found, but the pieces around it are behind the best practice of 2026: Symphony dispatches by dependency and kills stalled runs; Devin gates on a confidence level and shadow-tests a new auto-merge rule before trusting it; Anthropic's harness work shows a verifier needs scored examples and a "done means" contract or it talks itself into approving; Bugbot promotes a lesson only after it survives new PRs, while Coda's Learn is immediate.

The recommendations in section 7 put reliability first (a week of work that protects everything else), then the product gaps above, then the pipeline hardening, then three strategic moves (an allow-listed scripting API with a CLI, ACP for more agents, one UI instead of two).

## 2. The market in Dec 2026

The standalone orchestrators had a brutal year: Terragon shut down (Feb), Crystal was deprecated for Nimbalyst (Feb), Bloop/Vibe Kanban shut down (Apr, code community-maintained), Roo Code shut down (Apr), Conductor was acquired by Meta (Nov) and announced then reversed a cloud shutdown within nine days, Cursor was bought by SpaceX and rebranded Grok Build (June), Windsurf became Devin Desktop (June). The first-party apps (Claude Code Desktop, Codex app) absorbed the core "worktree per session plus diff review" pattern.

The survivors share a profile: free or open, local-first, bring-your-own subscription, multi-harness. They differentiate on review tooling, attention routing, PR lifecycle, phone access and automations. Superconductor fits that profile. Its vocabulary (music), its personal-use stance and its plain-files storage are not liabilities in this market; its single-maintainer breadth is the risk.

What the cautionary tales teach:

- **Gas Town** (Yegge, Jan 2026): DoltHub's hands-on run cost about $100 in an hour, produced four PRs all closed, and one auto-merged with failing tests. Yegge himself said in August it "fell apart at the seams" and he only used it to build itself. Lesson: a merge queue without a verification gate is the wrong abstraction. Superconductor's verifier-grades-risk gate is right; keep it strict.
- **Orca's** fan-out critique: five agents on one task is paying for five answers. Lesson: parallelism should be across *features*, which is what Superconductor does, not across attempts at one task.
- **Terragon**: a hosted-sandbox wrapper around someone else's CLI did not survive the first-party cloud offerings. Lesson: do not build cloud sandboxes; integrate with the vendors' (Claude "Continue in cloud", Codex cloud) if at all.

## 3. Where Superconductor is ahead

These are features no single competitor found has all of, and several have none of:

| Superconductor | Nearest competitor | Gap in their favour |
| --- | --- | --- |
| Multi-repo features with one conductor chat and per-repo chats | Conductor multi-repo workspaces (Nov 2026), Orca coordinator | Theirs are newer and less developed; Conductor's "Conductors" (Dec 18) is the closest idea |
| Unsupervised wishes: triage → plan → implement → second-model verify with rubric and merge risk → PR → fix review and CI → merge only at low risk, with cost cap and re-verification after approval | Copilot coding agent, Codex automations, Multica Autopilots | None grades merge risk with a second model; none re-verifies pushes after approval |
| Multi-machine claiming of wishes through issue labels, heartbeat, takeover | Multica (leader routes work), Traycer (agents message across machines) | Theirs need a server; Superconductor's needs only the issue |
| Autopilot taking PRs through conflicts, reviewer comments, CI, merge | Claude Desktop auto-fix + merge-when-ready, Cursor `/autopilot` | Comparable; Claude's is per PR, Superconductor's is per feature across repos |
| Coda: lessons proposed from reviews and corrections, measured as "told in N features / came back since" | Bugbot "learns rules from merged PRs", Devin Knowledge | Bugbot's is review-only; Coda's measurement of whether a lesson holds is unique |
| Playbill: merged-but-not-in-test, in-test-but-not-in-prod per repo | none found | unique |
| Auditions: read-only review drafts, sandboxed read path, never requests changes | Codex Code Review, Bugbot, CodeRabbit | theirs post directly and learn from feedback (see §4.11) |
| Tuning: Dependabot alerts to a sketch on autopilot | Dependabot's own grouped PRs | unique as an orchestrator feature |
| Slack commissions with the whole lifecycle in a thread | Cursor `@Build` in Slack, Claude Channels, Multica Slack | comparable |
| Liner notes: per-feature cost, wall time, time looked at, per phase, as a static site | Conductor Usage page, Multica per-run cost | theirs are live, Superconductor's is after the fact |

## 4. What competitors do better, concretely

### 4.1 The review loop closes in-app

- **Conductor** (0.84.0, Sep 2026): edit files directly in the diff view; unified diffs with commit filtering; *GitHub review comments imported into the local diff*; a Checks panel that gathers git status, PR metadata, CI results, deployments and open review threads, and discourages merging while anything is open.
- **Zed**: Review Changes as a multi-buffer with accept/reject per hunk.
- **Claude Code Desktop**: "+" per line, Cmd+Enter submits all comments; `/code-review` card with "Walk through in changes" and "Apply fixes".
- **Orca, Paradev**: a button to send a failing check or a PR review thread to the agent.
- **Codex app** (Dec 2026): Code Review panel with PR labels, collapse test diffs, suggested-replacement views.

Superconductor today: unified diff only, highlight per side, 4,000-line cap, line comments batched to the chat (`Changes.tsx`), outdated comments kept. No side-by-side, no hunk discard/revert, no editing, no GitHub review threads in the diff. The GitHub tab (`GitHub.tsx`) shows checks and comments but separately from the code.

### 4.2 Attention routing is a first-class UI

- **Claude Code Agent View** (`claude agents`): sessions grouped Pinned / Ready for review (open PR needing review or failing checks) / Needs input / Working / Completed; one-line Haiku summaries; PR labels coloured by status; "peek and reply without attaching".
- **cmux**: a ring on the pane and a lit tab when a session notifies; a notification panel with ⌘⇧U jump-to-unread; sidebar shows branch, PR number and status, listening ports and the latest notification text per tab.
- **Warp**: tab status icons (working / blocked / completed / errored), unread badges, a filterable mailbox, at most two toasts.
- **Codex**: Activity panel grouped by latest update with status filters.
- **Multica**: an Inbox that pings only when an agent needs a decision.
- **Nimbalyst's** published critique of what breaks after worktrees: session lists do not show the goal or the blocker; "needs input" arrives without the task context.

Superconductor today: `AttentionBell`/`AttentionDot` computed in `App.tsx:2927–2990`, OS notifications from the renderer, sounds, dock badge, Board with dots and badges, the Remote page's "Needs you". There is no inbox of past notifications, no jump-to-next-unread, no one-line "what it is waiting for" on a chat row, and no grouping by state in the sidebar.

### 4.3 Checkpoints, rewind, fork

- **Conductor**: a snapshot every agent turn, rollback deletes later messages; checkpoints live outside git.
- **Codex app** (17 Nov 2026): fork a chat into a new worktree to try another approach; snapshots before worktree deletion; pinned threads protected.
- **Claude Code**: `/rewind`.

Superconductor today: none. A wrong turn means asking the agent to undo it or `git checkout` by hand.

### 4.4 Cost, usage and quota handling

- **Conductor** 0.96–0.99 (Nov 2026): estimated cost per chat in the composer; a Usage page by model and workspace; **auto-resume of Claude Code and Codex chats when the usage limit resets**.
- **Codex**: `/status` shows monthly spend with 70 % and 85 % warnings; shared allowance across ChatGPT and Codex.
- **Xum**: a costs tab. **Multica**: per-run cost analytics. **Termdock**: per-session CPU/RAM and cost estimates.

Superconductor today: cost per wish (🔁, header, phone) with a budget cap, and cost per feature in liner notes afterwards. No live per-chat cost, no machine-wide usage view, and a 5-hour-limit stop is an error in the transcript. The failed research agent in this very analysis hit a 5-hour limit and had to be resumed by hand; the app's own chats stop the same way.

### 4.5 Browser, preview and auto-verification

- **Claude Code Desktop**: a browser pane; Claude starts dev servers and checks its work with screenshots and the DOM; per-site approval for external pages.
- **Vibe Kanban**: a built-in browser with devtools, inspect mode and device emulation; click-to-edit.
- **Paradev "Design mode"**: click an element, describe a change, the agent receives element details plus a screenshot.
- **cmux**: embedded browser with an agent API (accessibility tree, element refs, console and network, cookies imported from the user's browsers).
- **Sculptor "Suggestions"**: flags claims like "tests passed" when no tests ran, and checks adherence to `CLAUDE.md`.

Superconductor today: the Run tab allocates ports, detects listeners and offers a 🌐 button to open the URL in the system browser. Agents have no browser tool from the app; verification in wishes is a second model reading the code.

### 4.6 Worktree hygiene and cross-workspace conflicts

- **Claude Desktop**: `.worktreeinclude` copies gitignored files; worktrees auto-removed about 30 days after archive. Its main complaint is the opposite: hidden worktrees, no branch choice at creation.
- **Codex**: keeps the 15 most recent worktrees, snapshots before deletion. Its main complaint is bloat (one user had 47 worktrees after a week of automations).
- **Xum**: a git-divergence view flagging conflicts across workspaces before merge. **Sculptor**: automatic conflict detection with "send the conflict back to the agent".

Superconductor today: local-files copy and two-way sync (deletions not handled), ports per feature, archive deletes worktrees, autoarchive after merge, take-over of an existing branch. Good. Missing: a view of which live features touch the same files and would conflict, which is the pain no worktree UI has solved and which multi-repo features make worse.

### 4.7 Agent-to-agent messaging and the orchestrator as an agent

- **Claude Code cross-session tools**: list, read, message, rename and archive other sessions; `@session` mentions; `notify_when_idle`; accept/hold/refuse inbound.
- **Claude Agent Teams** (CLI, experimental): lead plus teammates, a shared task list with file-locked claims and dependencies, `TeammateIdle`/`TaskCreated`/`TaskCompleted` hooks as quality gates.
- **Conductor "Conductors"** (0.107.0, 18 Dec 2026): an agent that spawns and steers other workspaces. **Orca**: a coordinator splits a task into worker workspaces. **T3 Code**: `delegate_task`.

Superconductor today: this is Superconductor's home ground. The conductor chat already breaks out repo chats and messages them through the MCP tool table in `core/mcp.ts`, and the plan file is the shared task list. What the others add: a notify-when-idle primitive, hooks as gates between phases, and the task list with claims and dependencies (CROSS_CONDUCTOR_PLAN phase 4, "dependencies and waves", was never built).

### 4.8 Automations that land in a triage inbox

- **Codex Automations**: schedule, webhook or manual triggers; each run in its own worktree; runs with no findings auto-archive; a Triage inbox where a finding is reviewed as a diff with inline comments, then approved (stage, commit, push, PR), revised or rejected.
- **Claude Code scheduled tasks**: cloud triggers (schedule ≥ hourly, API POST, GitHub events) plus local Desktop scheduled tasks and `/loop`.
- **Paradev**: automations on schedule or events (PR review request, Slack, Linear, Sentry, webhook), each opening a reviewable workspace. **Emdash**: issue intake from ten trackers plus cron automations. **Multica**: scheduled Autopilots.

Superconductor today: three specific automations (wishes from issues, Slack commissions, Tuning for Dependabot) plus Auditions on click and Coda in the background. There is no general trigger (schedule, webhook, Sentry) and no one inbox; each automation has its own view.

### 4.9 Crash and restart resilience

- **Paradev**: sessions survive app restarts with scrollback; chime on finish and a dock badge when input is needed. **Codex** (10 Nov 2026): crash-resume of interrupted chats. **Emdash**: lifecycle hooks injected into each agent's config to track status and resume. **amux**: usage-limit resume, reboot recovery, stall alerts.

Superconductor today: wish runs, Coda runs and auditions resume after a restart. An interactive turn cut off by quitting is closed without a result; queued messages and hand-over notices are in memory only; a Copilot resume that fails silently starts a fresh session (`copilot.ts:130`).

### 4.10 Scriptability

- **Conductor**: a beta HTTP API. **Paradev**: CLI, SDK and MCP server. **Orca**: a CLI that lets agents create worktrees, drive the browser, schedule automations. **cmux**: a socket API for screenshots and keystrokes. **Vibe Kanban**: a local MCP server. **amux**: REST.

Superconductor today: Offstage's `POST /api/wishes` and `api/invoke`, and the MCP tool table for agents inside the app. There is no CLI, no documented HTTP API, and the remote invoke is every IPC channel minus a deny list.

### 4.11 Review bots that learn from feedback

- **Cursor Bugbot** (Apr 2026): learns rules from merged PRs; Autofix via a cloud agent with over 35 % of autofixes merged; reads `.cursor/BUGBOT.md`.
- **CodeRabbit**, **Greptile**, **Graphite**: learn from replies and reactions, quarantine a learning until its source PR merges, control who may teach, and count findings that led to fixes (details in §5.7).

Superconductor today: Auditions draft and wait for you by default, and read `.devtools/review.md`. Coda learns from *your own* PRs' reviews, not from how reviewers reacted to an audition's comments. The two could feed each other.

### 4.12 Multi-harness through ACP

- **Zed** (ACP Registry, Jan 2026), **JetBrains Air**, **Devin Desktop**, **Emdash**: any ACP agent. **Conductor**: Claude Code, Codex, Cursor agent, OpenCode, Muse Code, Antigravity. **Vibe Kanban**: ten executors.

Superconductor today: Claude Code, Copilot, local LLMs through Claude Code. Codex is absent, and Codex is the second most used harness in every list. PLAN.md phase 9 names ACP as the route.

### 4.13 Process isolation

- **Sculptor**: a container per agent (Docker or remote), with Pairing Mode syncing a container into the local checkout. **workmux**: Docker, Podman or Lima sandboxes. **Devin Local**: optional OS sandbox, off by default. **JetBrains Air** says its worktrees "are not security sandboxes".

Superconductor today: `bypassPermissions` by default (`config.ts:162`), `allowDangerouslySkipPermissions: true` always (`claude.ts:199`), no sandbox. Auditions alone are confined by a read hook. For personal use on one's own machine this is a defensible choice that Claude Code's own `--dangerously-skip-permissions` users make daily; it is worth a sentence in the README and a per-repo switch.

## 5. Unsupervised issue-to-merge pipelines

Superconductor's wish pipeline is already more complete than any single product here. What follows is where each one has a better *piece*, and what that piece would look like in Superconductor.

### 5.1 OpenAI Symphony (spec plus reference implementation, Apr 2026)

Symphony is OpenAI's open-source orchestrator for Codex working Linear issues. It is a spec first; OpenAI says it will not maintain it as a product.

- **One invariant, the tracker as control plane.** "For every open task, guarantee an agent is running in its own workspace." Linear states are the state machine; an issue in Todo is not dispatched while any *blocker* is non-terminal, so dependent issues form a DAG that parallelises by itself. Successful runs end at `Human Review`, never at `Done`.
- **Deterministic workspace lifecycle** with four shell hooks (`after_create`, `before_run`, `after_run`, `before_remove`), 60 s default hook timeout, workspaces reused across runs and removed only at terminal state.
- **Scheduling**: global `max_concurrent_agents` (10), optional per-state and per-host limits, dispatch by priority then age; 30 s poll.
- **Retries and stalls**: exponential backoff capped at 300 s; a stall timeout of 300 s with no agent event kills and retries; each tick re-reads tracker state and reconciles.
- **`WORKFLOW.md` versioned in the repo**: YAML front matter for tracker, polling, workspace, hooks and agent, a Markdown body as the per-issue prompt with strict variable checking and an `attempt` variable so first run, continuation and retry prompts differ. Hot-reload with last-known-good fallback.
- **A user-input request fails the run.** Unattended means unattended; the issue goes back to a human state.
- OpenAI's own learnings: rigid state-machine nodes limited the agents, so they moved to "objectives plus tools"; off-target work was fixed by adding guardrails, skills and docs rather than hand-patching outputs. Complaints: heavy token burn; Linear only.

Superconductor already has the heartbeat, claims and takeover (through issue labels, with no server, which is better than Symphony's single process). It lacks: blocker-aware dispatch (a wish that depends on another), a stall timeout at the agent-event level (the Supervisor has a 2-minute step timeout, which is not the same thing), a retry counter that changes the prompt, per-repo concurrency limits, and a versioned per-repo workflow file (today the pipeline's prompts live in the app, and `.devtools/config.json` carries scripts only).

### 5.2 Codex cloud, automations and code review

- Scheduled tasks with RRULE cadence and an inbox with unread markers; each run in a fresh worktree; skills invoked in the prompt; a documented "babysit a PR" skill.
- Admins can forbid `approval_policy = "never"` for unattended runs.
- Code review flags **only P0/P1**; review rules live in `AGENTS.md` under a `## Code Review Rules` heading, scoped per directory; the docs say review rules "don't replace tests, branch protections or required approvals". A separate `@codex security review` produces a report tab.

### 5.3 Claude Code

- **Routines** (cloud scheduled tasks): cron, HTTP and GitHub-event triggers; each run a full cloud session; an org-level kill switch.
- **Agent Teams hooks as gates**: `TaskCompleted` exit 2 blocks completion and feeds stderr back to the agent; `TeammateIdle` exit 2 keeps it working. Community guides use `TaskCompleted` as a hard "tests and lint must pass before done" gate. *(experimental, env-flag gated)*
- **GitHub Action**: two actor checks before every run, the triggering user needs write access and bot actors are rejected unless in `allowed_bots`, an explicit anti-loop rule. Cost levers: `--max-turns`, workflow timeouts, concurrency groups. Its review skill skips drafts, trivial PRs and PRs it already commented on.
- **`/code-review ultra`**: a fleet of reviewer agents, each with a different angle, each finding independently verified before it is reported; `claude ultrareview` exits 0/1 for scripting.
- **Anthropic's long-running-harness lessons** (engineering blog): out of the box Claude "would find real issues, then talk itself into approving"; a *separate* evaluator calibrated with few-shot scored examples was far more tractable than making the generator self-critical; **sprint contracts** (the generator proposes what "done" means and how to verify it, the evaluator reviews that before coding); the evaluator drives Playwright against the running app; hard per-criterion thresholds. The full harness cost about 20x a solo run with a clear quality gap. Harness components encode assumptions about model weakness and go stale: remove one at a time.
- **Auto memory**: a Claude-written index with a ~200-line cap plus topic files per project, separate from the human-written `CLAUDE.md`. Critique: "automatic memory is not learning", it records but does not validate.

Superconductor's verifier is exactly the separate evaluator Anthropic recommends, and its rubric is the per-criterion threshold. What it lacks is calibration (few-shot scored examples of good and bad verdicts in the verifier prompt), a contract step before implementation, and independent reproduction of findings before they block a merge.

### 5.4 GitHub Copilot coding agent, code review, Mission control

- Issue → 👀 → Actions session → draft PR → review request; `@copilot` comments push to the same PR.
- **Mission control**: cross-repo assignment, custom agents from `agents.md`, real-time session logs that "show reasoning, not just actions", pause, refine and restart mid-task.
- Code review (2026): reads instructions from the PR's *head* branch so they can be tested in-branch; skills and MCP (GitHub, Playwright) on by default; since Nov 2026 each review comment **cites which skill, instruction or MCP produced it**; settings manageable by API.
- Complaints: credit cost; low-quality PRs that reviewers must triage.

### 5.5 Devin 2.x

- **Confidence gate**: green/yellow/red at session start, after the plan and when answering; asks clarifying questions unless green; waits for approval only when unsure, otherwise proceeds and accepts asynchronous feedback. Cognition reports green at about twice the merge rate of red.
- **Devin Review** posts one report per round grouped into needs-action / Devin-fixed / dismissed; an org default plus per-user override for "fix Review findings on PRs from Devin sessions".
- **Autoapprover with per-rule Shadow mode** (Dec 2026): posts its verdict without approving, so a new auto-approve rule is compared with humans before it is trusted.
- "Merge all" in order from the Needs-you cards; Linear comment replies and Slack thread replies resume the session; org usage limits migrated to **budgets** with analytics drill-downs.
- Complaint: pricing and ACU opacity.

### 5.6 Google Jules

Critic agent that reviews before completion and sends work back; repo memory of preferences and corrections; scheduled tasks. **Shut down**: read-only from Nov 11 2026, off Dec 31 2026, with an export of memories, scheduled tasks and session history to a local folder. Lesson: Superconductor's plain-files, machine-local Coda and liner notes are the right call; keep them exportable.

### 5.7 Review bots that learn from feedback

- **Cursor Bugbot Learned Rules** (Apr 2026): signals are reactions on its comments, developer replies, and *human reviewer comments on things Bugbot missed*, all from merged PRs → candidate rules → **tested against new PRs → promoted to active** once signal accumulates; backfill over recent PRs; rules can be edited or disabled. Complaint: rules live in a dashboard, not in git.
- **CodeRabbit Learnings**: natural-language statements; a learning inferred from a PR applies to that PR at once but is **withheld from other PRs until that PR merges**; admins can require approval for learnings that come from chat.
- **Greptile**: learns from comments, replies, reactions and commits; a "Teach Greptile" permission controls whose feedback becomes memory.
- **Graphite** (acquired by Cursor, Dec 2025): the review dashboard tracks findings and **how many led to fixes**; a stack-aware merge queue.
- **Entelligence** claims to feed production outcomes (alerts, regressions) back into reviews *(vendor claim)*.

Coda is already ahead on measurement ("told in N / came back since"). It is behind on lifecycle: there is no candidate → tested → promoted stage (Learn puts a lesson in force at once), no "who may teach" rule beyond the gh-user trust model, and no signal from Auditions' own comments.

### 5.8 Linear agents, Mergify

- **Linear agent sessions**: state (waiting-for-input / working / completed / errored) is **derived from the last emitted activity**, never set by hand; `externalUrls` on the session; principles: instant feedback, transparent internal state, always disclose agent-ness.
- **Mergify** (Jul 2026): automatic flaky-test detection; quarantined flaky tests do not dequeue a PR; auto-reruns catch new flakies before merge. Its State of Merge Queues 2026 report claims AI-assisted PRs broke main about half as often *(vendor data)*.

### 5.9 Gas Town and the Ralph loop

- Gas Town: Beads, a git-backed graph issue tracker, as memory and control plane; a Mayor decomposes intent; Polecats are disposable workers; the **Refinery** serialises merge requests, rebases, runs gates, bisects the queue Bors-style. Yegge admits the original SQLite-plus-JSONL sync caused merge conflicts; critics say it over-indexes on ticket splitting; DoltHub's run auto-merged with failing tests.
- Ralph loop (Thoughtworks radar): fresh context per iteration against a stable prompt file; needs escape hatches and a human on the loop for the first iterations.

### 5.10 What a 2026 unsupervised issue-to-merge pipeline should look like, against Superconductor

| Stage | Best practice seen | Superconductor today | Gap |
| --- | --- | --- | --- |
| Triage | Blocker-aware dispatch by priority then age (Symphony); confidence gate green/yellow/red, questions only when not green (Devin); two actor checks against bot loops (Claude Action) | Triage asks questions as `sc:needs-human`; trust model admits only the gh user's text | No dependencies between wishes; no confidence level; triage either asks or proceeds |
| Plan | Sprint contract: what "done" means and how it is verified, reviewed by the evaluator before coding (Anthropic); proceed unless unsure, accept async steering (Devin) | A plan is written and (for pieces) can be approved | The verifier sees the plan only after the fact; no "definition of done" is recorded for it to grade against |
| Implement | `attempt` variable changes the prompt on retry; stall timeout on agent events; per-host concurrency (Symphony); `TaskCompleted` hook as a hard gate (Claude) | Revision rounds ≤ N; a 2-minute step timeout | Retries reuse the same prompt; no per-repo or per-machine concurrency cap; no local hook gate before "done" |
| Verify | A separate evaluator with few-shot scored examples and hard thresholds; browser checks with Playwright; every finding independently reproduced (ultrareview) | Fresh-context second model fills a rubric | No calibration examples; no browser; findings not reproduced |
| Risk | Missing risk = high (Superconductor); shadow mode for any new auto-merge rule (Devin); only P0/P1 surfaced in comments (Codex) | Risk-graded, fail closed, only low merges | No shadow mode when widening to medium; everything the verifier finds goes in the same place |
| Cost | Cap per task plus `max_turns`; budgets with drill-downs (Devin); stall kill with backoff (Symphony) | Budget $ per wish, cost shown | No max turns; no per-repo or per-week budget; no stall kill |
| Observability | State derived from the last activity, never set (Linear); logs show reasoning (Copilot); each comment cites the instruction that produced it (Copilot) | Stage in labels and comments; `log.md` per feature | No per-step heartbeat content; verifier findings and Coda lessons do not cite their source |
| Handoff | `Human Review` as a distinct state; "Needs you" cards with ordered Merge all; a thread reply resumes the session (Devin, Linear) | `sc:needs-human`, Answer wish, Slack 👍 for medium | Comparable; the phone and Slack already do most of this |
| Learning | Candidate → tested on new PRs → promoted (Bugbot); quarantine until the source PR merges (CodeRabbit); who may teach (Greptile); findings that led to fixes (Graphite) | Propose → Learn/Forget; told-in / came-back measurement | No trial period; Learn is immediate; no signal from Auditions |

## 6. Engineering audit: what to fix first

All eight items were verified against the source on 2026-12-19.

1. **A corrupt state file loads as empty and is then overwritten.** `Store.load` catches every error and returns an empty state (`src/main/core/store.ts:39–41`); the next `update` writes that over the file. The write is tmp-then-rename but never fsynced. One bad write at the wrong moment wipes every feature and wish run. Fix: tell missing from corrupt, keep a rotating `.bak`, fsync before rename, refuse to start on a parse error.
2. **One torn JSONL line makes a chat unreadable forever.** `events()` maps `JSON.parse` over every line with no guard (`chats.ts:220–227`). Skip and log bad lines.
3. **Chat transcripts are re-read from disk synchronously on hot paths.** `chats.state()`/`events()` replay the whole file at 32 call sites, including the remote overview per live chat, the pager over all chats including archived, `hallsBusy` and the revise loop's busy check. Cache a derived view per chat, updated in `record()`.
4. **State grows without bound and is pushed whole.** `state.json` is 1.1 MB; `wishRuns` is 618 KB for 109 runs, 107 merged, each with its full plan; `visits` is 209 KB. Every `store.update` (29 call sites) pretty-prints and writes it synchronously, then sends it over IPC to the renderer and to the remote and radio feeds. Prune merged runs to an archive file, write compact JSON, send slices.
5. **No default timeout on `git`/`gh`, and a serial revise loop.** `run()` only times out when asked (`run.ts:14`); `revise()` walks every feature under one flag every 90 s with autopilot inside it (`index.ts:2784–2885`). One hung network call freezes revisions and autopilot for every feature until restart. Give `run()` a default, set `GIT_TERMINAL_PROMPT=0` and `GH_PROMPT_DISABLED=1` everywhere, wrap each feature in `withTimeout` as the Supervisor already does.
6. **Remote and radio invoke is deny-listed.** `remoteDenied()` blocks `term:*`, `radio:`/`remote:`/`spotify:`/`halls:` and 13 named channels (`shared/remote-api.ts:11–43`); everything else, including `config:save` which sets repo scripts, is callable by a paired phone or a radio peer. Every new channel is remote by default. Switch to an allow-list and validate arguments with zod (already a dependency, unused for this) in `handle()`.
7. **The orchestration that merges unattended lives in untested glue.** The revise and autopilot wiring in `index.ts` (4,353 lines) has no tests; `autopilotStep` is pure and well tested, the side effects around it are not. Move them to `core/` with injected dependencies, as `supervisor.ts` is.
8. **No app log.** About 134 empty catches (34 in `supervisor.ts`, 25 in `index.ts`), 9 `console.*` calls in main, no log file. A failed `setStage` or `unclaim` leaves issue labels out of step with `wishRuns` and nothing says so. A rotating log in the data folder, with the swallowed errors routed to it, is a day's work and would have made several decisions-log entries unnecessary.

Smaller: the renderer has 61 `useState` and 31 `useEffect` in `App.tsx` with no `React.memo` and no virtualised chat; one 3.4 MB JS chunk with no code splitting; `remote-page.ts` is a second UI as a 1,677-line template string with no tests; `sandbox: false` in Electron; plain-text secrets when no keychain is available (Linux without a keyring); CI runs on Ubuntu only while the app is "not tested on Linux".

## 7. Recommendations

Ordered by value divided by effort, and respecting the recorded constraints: cross-platform including Linux, no native modules, no credential handling, plain files, music in the window and plain words on buttons, personal use first.

### Tier A: reliability, about one week, before anything else

1. **Harden the store** (§6.1): corrupt vs missing, `.bak` rotation, fsync, fail loudly.
2. **Tolerant transcript parsing** (§6.2) and **an in-memory chat view cache** (§6.3).
3. **Default timeouts and per-feature `withTimeout` in revise** (§6.5).
4. **Prune state and stop pretty-printing** (§6.4). Archive merged `wishRuns` and old `visits` to `state-archive.json` on load.
5. **A rotating app log** (§6.8), and a "Log" entry in the sidebar's … menu that opens it.
6. **Record interrupted turns.** On quit, write a "turn cut short" event; persist `Live.queue` and hand-over notices; surface a Copilot resume that fell back to a fresh session.

### Tier B: product gaps where competitors are ahead

7. **Attention as a first-class state.** Give every chat and feature one of five states (working / needs you / ready for review / failing / done) and a one-line "waiting for: …" computed in `shared/` from the transcript's last ask, shown on the sidebar row, the Board and Offstage. Add a notification inbox (the last N attention events, jump to next unread with a shortcut) and group the sidebar by state as Claude's Agent View does. Nimbalyst's critique applies verbatim to Superconductor today: "needs input" arrives without the task.
8. **Close the review loop.** In order of value: (a) import the PR's GitHub review threads into the Changes view at their lines, with "Send to chat" per thread (Conductor); (b) a "Fix this" button on a failing check and on a review thread in the GitHub tab (Orca, Paradev; autopilot does this unattended, the button does it on demand); (c) side-by-side diff; (d) discard or revert a hunk; (e) edit in the diff. Keep comments batched as they are.
9. **Checkpoint per turn and fork a feature.** *Done in #112 (Turns list with Rewind, Fork…; the refs are `refs/devtools/turns/<chat>/<n>`, see DECISIONS.md).* A checkpoint is `git stash create`-style: a commit object per turn on a hidden ref per worktree (`refs/superconductor/turns/<n>`), never on the branch, so nothing shows in the PR. Rewind restores the tree and truncates the transcript as Conductor does. "Fork" is Encore applied to a live feature at a turn. Cross-platform, no native modules, plain git.
10. **Live cost and usage-limit resume.** Show the running cost of the current chat in the composer (the Agent SDK reports usage per turn; Copilot gives tokens only, show tokens there), a Usage view by model, orchestra and week (the liner-notes data already exists, make it live), and when Claude stops with a usage-limit error, park the chat with "resumes at 03:30" and resume it then, as Conductor 0.99 does. The research for this report lost an hour to exactly this.
11. **A browser the agent can use.** Electron already has `webContents`. A Preview tab per running program (the Run tab knows the URL) that agents can screenshot and read the DOM of through two MCP tools (`Screenshot`, `ReadPage`) gives Claude Desktop-style auto-verify without Playwright. Then let the wish verifier use it on repos that declare a URL.
12. **Conflict preview across live features.** For each repo, the set of files changed on each live feature's branch (one `git diff --name-only origin/main...` per worktree, already polled every 4 s in Changes) intersected pairwise; show overlaps as a badge on the Board and in the feature header, and hand the list to autopilot before it rebases. Xum and Sculptor do this; no first-party app does.
13. **One automations inbox with general triggers.** Wishes, commissions, Tuning and Auditions are four automations with four views. Add a schedule and a webhook trigger (Codex's model: each run is a sketch; no finding, auto-archive; a finding waits in one inbox as a reviewable diff with approve → PR, revise, discard), and fold the existing four into it. Sentry and Linear can come later as webhooks.
14. **Calibrate the verifier and give it a contract.** Three changes to the wish pipeline, each small: (a) the planner ends its plan with a "done means" list (what is verified and how), written to the plan file, and the verifier grades against that list rather than only the rubric (Anthropic's sprint contract); (b) the verifier prompt carries three or four scored example verdicts per repo, kept in the Coda folder, so leniency drift can be corrected by editing a file; (c) a finding that would block a merge is reproduced once in a second fresh context before it counts, as `/code-review ultra` does. Then let the verifier use the Preview browser from item 11 on repos that declare a URL.
15. **Shadow mode before widening auto-merge.** When a repo's `maxMergeRisk` is raised to medium, the first N medium verdicts are posted as a comment ("would have merged") and wait for you; after N agree with your decision the setting takes effect. Devin shipped this in Dec 2026 for the same reason. Also log every wish's verdict, your decision and the PR's fate to one JSONL file so the agreement rate is a number you can look at.
16. **Harden unattended runs the Symphony way.** A stall timeout on agent events (no event for 5 minutes kills and retries with backoff), an `attempt` counter that the retry prompt sees, a per-repo and per-machine concurrency cap, a max-turns cap beside the dollar budget, and **wish dependencies**: an issue that says "blocked by #N" is not dispatched until #N is merged, so a migration and its clean-up can be filed together. Keep "a question fails the unattended run" as today.
17. **Give Coda a trial period and a source.** A learned lesson starts as *on trial*: told to new chats in the repo, and promoted to *in force* only once it has been told in N features without the feedback coming back, or retired if it does (Bugbot's candidate → tested → promoted). Each proposed lesson cites the review comment or correction it came from, and each verifier finding cites the rubric line, as Copilot's review comments now cite their instruction. Feed Auditions' posted comments and their replies into the same measurement (see item 21).

### Tier C: strategic

18. **An allow-listed, documented API, then a CLI.** Flip `remote-api.ts` to an allow-list, validate with zod, publish the allowed channels as the HTTP API Offstage already uses, and ship `scripts/sc.mjs` on top of it (`sc feature new`, `sc wish add`, `sc chat send`). Agents in other tools (and your own Claude Code sessions outside the app) can then drive Superconductor, as Conductor's API, Paradev's CLI and Vibe Kanban's MCP allow.
19. **ACP as the third adapter.** The adapter seam is clean (`agents/types.ts`). An ACP adapter brings Codex, Gemini CLI, OpenCode and anything in Zed's registry for the cost of one adapter, as PLAN.md phase 9 foresaw. Codex is the one harness colleagues will ask for.
20. **Split the renderer and retire the second UI.** `App.tsx` into router, sidebar, FeatureView with a selector store and `React.memo` rows, virtualise Chat, code-split by screen. Then serve the React build to Offstage's desktop layout for tablets (already done) and build the phone layout from the same components, so `remote-page.ts` stops being a hand-written twin that every feature must be built for twice (DECISIONS 343, 348 and the recurring "Offstage does not show X yet").
21. **Let Coda learn from Auditions.** When an audition's posted comment gets a reply, a resolution or a 👍 on GitHub, feed that into Coda's "held / came back" measurement for the lesson the comment came from. Bugbot learns rules from merged PRs; Coda already has the better measurement, it just lacks this input.
22. **A versioned per-repo workflow file.** Symphony's `WORKFLOW.md` and Codex's `AGENTS.md` review rules both put the pipeline's prompts in the repo. Let `.devtools/` optionally carry `wish.md` (triage, plan, implement and verify prompt fragments, the rubric additions, the "done means" template) so colleagues can tune the unsupervised pipeline per repo in a PR, with the app's built-in prompts as the default.

### What not to copy

- Cloud sandboxes and hosted execution (Terragon, Conductor Pro): the vendors' own clouds won that.
- A merge queue without a verifier (Gas Town); fan-out of several agents on one task (Orca, Kilo's deprecated orchestrator).
- Voice input, pets, a kanban of every session: shipping everywhere, praised nowhere.
- Container-per-agent as a requirement (Sculptor): a Docker dependency breaks "runs from a clone" and Linux parity. Offer it as a per-repo option later, if ever.
- A second GUI framework or packaging and signing: the clone-and-run model is working for colleagues; spend the time on the log and the store instead.

## 8. Sources

Desktop orchestrators: Conductor [changelog](https://conductor.build/changelog), [SiliconANGLE on the Meta acquisition](https://siliconangle.com/2026/11/04/meta-acquires-ai-coding-startup-conductor-whose-app-runs-several-coding-agents-at-once/); [Crystal repo](https://github.com/stravu/crystal), [Nimbalyst](https://nimbalyst.com/) and its [what breaks after worktrees](https://nimbalyst.com/blog/parallel-claude-code-agents-what-breaks-after-worktrees/); [Vibe Kanban shutdown](https://www.vibekanban.com/blog/shutdown), [repo](https://github.com/BloopAI/vibe-kanban); [Terragon](https://www.terragonlabs.com/); Sculptor [repo](https://github.com/imbue-ai/sculptor), [announcement](https://imbue.com/blog/sculptor-announce), [lessons](https://ideas.imbue.com/p/the-long-way-to-sculptor); [Emdash](https://github.com/generalaction/emdash); [Xum](https://github.com/coder/xum); [cmux](https://github.com/manaflow-ai/cmux); [Multica](https://github.com/multica-ai/multica); [Kilo orchestrator deprecation](https://kilo.ai/docs/code-with-ai/agents/orchestrator-mode); Gas Town: [DoltHub, A Day in Gas Town](https://www.dolthub.com/blog/2026-01-15-a-day-in-gas-town/), [Willison on Yegge, Aug 2026](https://simonwillison.net/2026/Aug/4/steve-yegge/); Codex app: [launch](https://openai.com/index/introducing-the-codex-app/), [automations guide](https://codex.danielvaughan.com/2026/04/08/codex-desktop-automations/), [Builder.io roundup](https://www.builder.io/blog/codex-updates), [troubleshooting](https://macaron.im/en/blog/codex-app-troubleshooting); Claude Code: [desktop](https://code.claude.com/docs/en/desktop), [agent view](https://code.claude.com/docs/en/agent-view), [agent teams](https://code.claude.com/docs/en/agent-teams), [cross-session messaging](https://code.claude.com/docs/en/cross-session-messaging), [scheduled tasks](https://code.claude.com/docs/en/routines), [channels](https://code.claude.com/docs/en/channels), [desktop redesign review](https://dev.to/devtoolpicks/claude-code-just-redesigned-its-desktop-app-for-parallel-sessions-what-changed-and-is-it-worth-it-22d0); Cursor/Grok Build: [agents window](https://docs.grok.com/build/agents-window/agent/agents-window), [changelog](https://cursor.com/changelog), [Bugbot autofix](https://cursor.com/blog/bugbot-autofix), [Bugbot learning](https://cursor.com/hi/blog/bugbot-learning); Warp [Oz](https://www.warp.dev/blog/multi-harness-cloud-agent-orchestration), [agents docs](https://docs.warp.dev/_llms-txt/agents.txt); Zed [agent panel](https://zed.dev/docs/ai/agent-panel), [ACP registry](https://zed.dev/blog/acp-registry); [JetBrains Air](https://www.jetbrains.com/air/ides/); [Orca](https://github.com/stablyai/orca), [critique](https://botmonster.com/coding/orca-runs-five-ai-coders-at-once-four-lose/); [Paradev](https://github.com/ParadevAI/Paradev); [T3 Code](https://github.com/pingdotgg/t3code); [Traycer comparison](https://traycer.ai/compare/best-parallel-coding-agent-tools) (vendor-written); [awesome-agent-orchestrators](https://github.com/andyrewlee/awesome-agent-orchestrators).

Unsupervised pipelines: [Symphony announcement](https://openai.com/index/open-source-codex-orchestration-symphony/), [repo and SPEC.md](https://github.com/openai/symphony), [Help Net Security](https://www.helpnetsecurity.com/2026/04/28/openai-symphony-codex-orchestration-linear/); Codex [automations](https://learn.chatgpt.com/docs/automations.md?surface=app), [GitHub integration](https://learn.chatgpt.com/docs/third-party/github.md), [AGENTS.md guide](https://developers.openai.com/codex/guides/agents-md); Claude Code [routines](https://code.claude.com/docs/en/routines), [GitHub Action](https://code.claude.com/docs/en/github-actions.md), [ultrareview](https://code.claude.com/docs/en/ultrareview), [memory](https://code.claude.com/docs/en/memory), [harness design for long-running apps](https://www.anthropic.com/engineering/harness-design-long-running-apps); Copilot [coding agent](https://docs.github.com/copilot/concepts/coding-agent/about-copilot-coding-agent), [mission control](https://blog.github.com/ai-and-ml/github-copilot/how-to-orchestrate-agents-using-mission-control/), code review changelogs [Jul 17](https://github.blog/changelog/2026-07-17-copilot-code-review-customization-and-configurability-improvements/), [Jul 29](https://github.blog/changelog/2026-07-29-copilot-code-review-agent-skills-and-mcp-now-generally-available), [Nov 6](https://github.blog/changelog/2026-11-06-copilot-code-review-api-management-and-review-overview-updates), [credit complaints](https://visualstudiomagazine.com/articles/2026/08/07/copilot-credit-complaints-keep-coming-too-expensive-to-use.aspx); Devin [2.1 confidence](https://cognition.ai/blog/devin-2-1), [2026 release notes](https://docs.devin.ai/release-notes/2026); Jules [shutdown](https://techradar.com/pro/google-kills-off-jules-its-ai-coding-agent-which-promised-to-do-all-the-jobs-you-didnt-want-to); [Bugbot learned rules](https://cursor.com/blog/bugbot-learning), [git-based rules request](https://forum.cursor.com/t/api-or-git-based-workflow-to-promote-bugbot-learned-rules-into-repository-rules/171018/1); [CodeRabbit learnings](https://docs.coderabbit.ai/guides/learnings); [Greptile memory](https://www.greptile.com/docs/how-greptile-works/memory-and-learning); [Ellipsis](https://docs.ellipsis.dev/features/review); Linear [agent interaction](https://linear.app/developers/agent-interaction), [best practices](https://linear.app/developers/agent-best-practices); Mergify [flaky detection](https://docs.mergify.com/changelog/2026-07-24-automatic-flaky-test-detection-and-prevention.md), [State of Merge Queues 2026](https://mergify.com/reports/state-of-merge-queues-2026); [Gas Town README](https://github.com/gastownhall/gastown), [Yegge v1.0 post](https://steve-yegge.medium.com/gas-town-from-clown-show-to-v1-0-c239d9a407ec); Ralph loop [Thoughtworks radar](https://www.thoughtworks.com/en-de/radar/techniques/ralph-loop), [The Register](https://www.theregister.com/2026/01/27/ralph_wiggum_claude_loops/); [Augment Memory Review](https://www.augmentcode.com/blog/how-we-built-memory-review).

Superconductor: `README.md`, `CLAUDE.md`, `docs/DECISIONS.md` (lines cited in the digest), `docs/PLAN.md`, `docs/CROSS_CONDUCTOR_PLAN.md`, GitHub issues #60 and #95, and the source files named above.
