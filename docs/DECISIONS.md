# Decisions

Made while Andreas was away (2026-11-05). Each one is easy to reverse; the
questions that needed an answer are settled under "Answered (2026-11-05)".

## Topic index

Numbers are stable and never reused. The order in the file is not strictly
numeric (355 and 356 were numbered before their neighbours), so search for the
number. A new entry takes the next free number, as `## N. Title`, and is added
to this index, under every area it is about.
- **Store, state and logs**: 2, 3, 16, 29, 76, 243, 286, 310, 312, 317, 333, 364, 367,
  368, 370, 371, 377, 399
- **Orchestras, halls and settings**: 3, 50, 75, 77, 138, 158, 159, 186, 194, 203, 223,
  229, 234, 236, 265, 270b, 310, 312, 315, 317, 357, 397, 400, 402, 419
- **Radio and peers**: 246–252, 254, 263, 348, 353, 359–361, 365, 404
- **Offstage and remote access**: 237–239, 251, 255, 256, 263, 283, 315, 325, 331,
  340–342, 344, 346, 348, 353, 362, 365, 382, 389, 403
- **Wishes, Commissions and Slack**: 241–245, 253, 255, 259, 260, 269, 270a, 270b, 271b,
  272a, 275, 280, 294, 309, 334, 337, 338, 344, 345, 347, 349–352, 357, 367, 375, 380,
  383, 388, 391, 393, 399, 414
- **Autopilot and revisions**: 222, 257, 271b, 279, 281, 284, 289, 314, 329, 343, 363,
  366, 372, 378
- **Jira, Planning, to-dos and notes**: 71–74, 78, 87, 90, 91, 95, 102, 169, 179–181,
  195, 225, 231, 265, 266, 267a, 267b, 268, 286, 288, 290, 292, 296, 297, 305, 306, 315,
  326, 355, 397, 398
- **GitHub, PRs, checks and merging**: 40–44, 46, 68, 87, 100, 101, 103, 105, 122–124,
  131, 165, 171, 173, 178, 179, 182, 185, 187, 189–193, 197, 199, 222, 226, 228, 234,
  240, 242, 245, 270a, 270b, 284, 289, 292, 295, 297, 302, 313, 314, 323, 336, 339, 343,
  354, 356, 372, 373, 376, 402
- **Releases and deploys**: 146, 147, 155, 160, 161, 174, 175, 186, 188, 200, 204, 295,
  301, 304, 307, 328
- **Features, repos, movements and branches**: 5, 7, 9, 66–69, 71, 89, 91, 106, 107,
  114, 122, 130, 161, 196, 197, 204, 206, 214, 215, 220, 224, 226–228, 232, 259, 262,
  276, 292, 295, 304, 316, 317, 319, 325, 327, 336, 369, 387
- **Archive, repertoire and liner notes**: 8, 125–127, 132, 152, 166, 204, 221, 227,
  282, 299, 308, 341, 400
- **Songs, names and the map**: 6, 141–144, 157, 203, 205, 210–212, 230, 264, 273a, 319,
  336
- **Repo config, local files, scripts, Run and terminals**: 4, 31–38, 69, 70, 79–86, 88,
  117–121, 150, 154, 162, 176, 194, 201, 293, 296, 313, 324, 328, 390–393, 395
- **Changes, files and diffs**: 26–30, 129, 135, 136, 149, 172, 187, 224, 298, 369, 373,
  374, 387, 415, 420
- **Chat**: 15–18, 20, 22, 23, 47, 58, 67, 92, 104, 110, 115, 116, 151, 163, 164, 169,
  170, 198, 214, 219, 256, 261, 262, 264, 271a, 272a, 276, 280, 293, 294, 316, 321, 358,
  363, 366, 371, 377, 379, 387, 394, 415, 420, 423
- **Agents: Claude, Copilot, models and permissions**: 14, 15, 18–21, 25, 55–65,
  110–116, 163, 164, 183, 213, 215, 216, 233, 235, 244, 261, 318, 338, 356, 366, 379,
  383, 400, 402, 408, 413, 416, 417, 423
- **Agent tools and coordination**: 23–25, 37, 62, 92–95, 97, 107–109, 154, 161, 169,
  195, 276, 289, 316, 321, 327, 334, 363, 390, 392, 393, 399, 402, 421
- **Coda, lessons and auditions**: 272b, 273b, 274, 278, 339, 342, 343, 381, 386, 401
- **Notifications, sounds and attention**: 47, 48, 94, 98, 137, 155, 177, 184, 217, 218,
  252, 254, 287, 322, 340, 385, 389, 406, 418
- **UI and look**: 13, 30, 38, 49, 51, 54, 96, 98–100, 103, 104, 128, 130, 131, 133,
  134, 138, 139, 145, 147, 148, 167, 170, 177, 192, 198, 207–209, 225, 229, 264, 269,
  277, 282, 285, 287, 291, 298, 300, 301, 303, 307, 319, 322, 335, 346, 357, 358,
  360–362, 374, 384, 385, 394, 396, 399, 403, 405, 406, 407,
  408, 409, 410, 411, 412, 413, 418
- **Security and trust**: 10, 11, 45, 56, 63, 73, 164, 223, 237, 239, 246, 263, 323,
  331, 333, 334, 353, 356, 365, 392, 396, 402, 406, 407, 408, 416
- **Build, updates, platforms and tests**: 1, 2, 10–12, 27, 31, 39, 46, 52, 53, 63–65,
  77, 78, 97, 105, 140, 153, 156, 167, 168, 202, 250, 251, 258, 285, 311, 320, 330–333,
  356, 378, 394, 396, 404, 422

1. **Run from a clone, no installers.** Every machine does `git clone`, `npm
   install`, `npm start`. Packaging/signing moves to "maybe later" in the plan.
2. **No native modules (yet).** SQLite (`better-sqlite3`) is dropped for now:
   native modules must be rebuilt for Electron on every OS, which fights
   "clone and run". App state is one JSON file (`state.json`, written
   atomically). Chat transcripts will not need a database either: Claude Code
   already stores sessions and the SDK resumes them by ID. `node-pty` (Phase 6)
   will be the first native module; it ships prebuilt binaries.
3. **Two kinds of local config.**
   - `caboose.local.json` in the Caboose checkout (gitignored, example in
     `caboose.local.example.json`): this machine's settings — workspaces
     folder, branch prefix, bash path.
   - App state (repos, workspaces, setup logs) lives in Electron's per-user
     data folder (`~/Library/Application Support/Caboose`,
     `%APPDATA%\Caboose`, `~/.config/Caboose`), so re-cloning Caboose loses
     nothing. `CABOOSE_DATA=<dir>` points the app elsewhere.
4. **Per-repo config is `caboose.json` in the repo**: `setup`, `run`,
   `archive`, `copy`. Scripts run through `bash -lc` on every OS (Git for
   Windows' bash on Windows, found next to `git.exe`), so one file works on
   all machines. Scripts get `CABOOSE_WORKSPACE_NAME/PATH`, `CABOOSE_ROOT_PATH`,
   `CABOOSE_BRANCH`.
5. **Workspaces**: `~/caboose/workspaces/<repo>/<station>`, branch
   `caboose/<station>` (prefix configurable), branched from
   `origin/HEAD` (else the current branch) after a `git fetch` that is allowed
   to fail offline. The branch is created **without** upstream tracking so a
   plain `git push` can never push to main.
6. **Names are Nordic railway stations** (Norway, Sweden, Denmark, Finland), in ASCII.
7. **`.context/` is excluded via `.git/info/exclude`**, not the repo's
   `.gitignore`, so Caboose never makes a change you did not ask for.
8. **Archive = run archive script, remove worktree, keep branch.** Restore
   checks the branch out again at the same path and re-runs setup.
9. **Removing a repo** is refused while it has live workspaces.
10. **Electron 45 + electron-vite 6 + React 19 + TypeScript 7.** ESM
    throughout; the preload is ESM, so the window runs with `sandbox: false`
    (it only ever loads our own files; navigation is blocked, links open in
    the browser).
11. **npm's install-script allowlist**: only `electron` may run an install
    script (to download its binary); `fsevents` is denied. Recorded in
    `package.json` → `allowScripts`.
12. **Core logic has no Electron imports** (`src/main/core/`), so it is tested
    with plain `node --test` against real git repos.
13. **Theme**: own light/dark palette with a caboose-red accent, following the
    OS. Not linked to the family theme.css.

## Answered (2026-11-05)

- Private GitHub repo `andreakn/caboose`: yes.
- Branch prefix: `caboose`.
- Names: railway stations from all the Nordic countries.
- Linux: tested later. Flag any choice that affects Linux compatibility.

## Phase 3: chat (2026-11-05)

14. **Caboose uses the SDK's own Claude Code binary**, not the `claude` on
    PATH. npm installs the right one per OS (macOS, Windows, Linux x64/arm64,
    musl too), and `package-lock.json` pins the version, so every machine runs
    the same Claude Code. Update with `npm update @anthropic-ai/claude-agent-sdk`.
    Login is shared with your installed Claude Code.
15. **One live Claude Code process per open chat**, fed through streaming
    input; it stays alive between messages and is ended when the tab closes,
    the workspace is archived or the app quits. After a restart the next
    message resumes the session by id (verified with real Claude).
16. **Our own transcript** per chat (`chats/<id>.jsonl` in the app data
    folder): a small event format we control (`src/shared/chat.ts`), used
    both for live updates and replay. Claude Code's own session files are
    still what `resume` uses.
17. **Messages sent while Claude works are queued by Caboose** (shown dimmed)
    and sent when the turn ends; Stop (or Esc) interrupts and drops the queue.
18. **Approvals arrived early** (planned for Phase 4): in "Ask before acting"
    and "Accept edits" modes, tool calls that need permission show
    Allow / Always allow / Deny. AskUserQuestion is still answered with "ask
    in plain text" until Phase 4.
19. **Defaults for a new chat**: the workspace's previous chat's settings,
    else default model, effort high, **Accept edits** (file edits in the
    worktree go through; commands ask).
20. **Subagents' own messages are hidden** from the transcript; the Agent
    tool's result shows their report. They are read, though, for the Agents
    overview (`core/agents/subagents.ts`): the `task_*` events say what each
    is and how it ends, their own messages give the model and the context
    each request re-reads (what costs quota). The overview shows them under
    their chat, with a Stop button; a chat with a running subagent counts as
    working (restarting would stop it).
21. **Settings, CLAUDE.md, MCP servers and hooks load like in the terminal**
    (the SDK default: user, project and local settings).
22. **Tabs arrived early** (planned for Phase 8). Closing a tab deletes its
    transcript, after a confirm.

## Phases 4–5: questions, Caboose tools, changes (2026-11-05)

23. **Claude's multiple-choice questions** (Claude Code's own AskUserQuestion
    tool) are answered in a card in the chat: pick options, or type "Other".
    Typing a normal message while a question is open answers it in words
    instead (Claude is told you replied in the chat).
24. **Caboose's own tools for Claude** are an in-process MCP server named
    `caboose`: `GetWorkspaceDiff`, `DiffComment`, `GetDiffComments`. They run
    without asking (they only read the diff or write review comments).
    `GetTerminalOutput` waits for the terminal in Phase 6.
25. **A short note is appended to Claude Code's system prompt** in every
    chat: that it runs in Caboose, which worktree/branch/base, `.context/`,
    and the tools above. Claude Code's own prompt stays as is.
26. **"Changes" means everything a PR would show once committed**: committed
    on the branch since the merge-base with the base ref, plus staged,
    unstaged and untracked files.
27. **The Changes view polls** (every 4 s while the window is visible, and on
    focus) instead of watching files: file watchers behave differently on
    macOS, Windows and Linux (inotify limits), and a few git commands are
    cheap. *(Linux-relevant: avoids inotify.)*
28. **Our own unified diff view** instead of a diff library: it was the
    simplest way to put comments under lines. Side-by-side may come later.
    Diffs over 4000 lines and binary files are not shown.
29. **Review comments live in the app state** (`comments` in `state.json`),
    per workspace, on a line of the new file (or the old file for removed
    lines). "Send N comments to Claude" sends one message to the open chat tab
    and marks them sent; Claude can also read them with `GetDiffComments`.
    Claude's own comments show with a green edge.
30. **Chat and Changes are two views** of a workspace (switch at the top),
    not side by side: a side-by-side split was too tight at laptop widths.

## Phase 6: terminals and the run script (2026-11-05)

31. **Terminals use `@lydell/node-pty`**, a repackaging of Microsoft's
    node-pty with ready-built binaries per OS as optional npm packages (like
    the Claude SDK). No compiler, no install script, and it loads in Electron
    without a rebuild. *(Linux: x64 and arm64 with glibc are covered; musl
    distros such as Alpine are not. Upstream `node-pty` would compile on Linux
    and needs build tools there.)* It is a beta version; if it ever lags,
    switching to upstream `node-pty` is a one-line change.
32. **Shell**: `$SHELL -l` on macOS/Linux, PowerShell (7 if installed) on
    Windows; `shellPath` in `caboose.local.json` overrides. The run script
    always goes through bash, like setup, so `caboose.json` works everywhere.
33. **Each workspace gets 10 ports** starting at 41000 (`CABOOSE_PORT` = the
    first), set in setup/run scripts and terminals and told to Claude. Kept
    per workspace in the state; freed when archived. Caboose does not set
    `PORT` itself: do `PORT=$CABOOSE_PORT npm run dev` in `run` if wanted.
34. **Terminals live in memory**: they end when the app quits (or the
    workspace is archived) and are not restored. Run again with ▶ Run.
35. **Stopping** hangs up the whole process group on macOS/Linux; on Windows
    closing the ConPTY ends its processes.
36. **Terminal output is batched per frame** (16 ms) on its way to the window,
    and each terminal keeps its last 256 KB for redraws and for Claude.
37. **`GetTerminalOutput`** gives Claude the last lines (escape codes
    stripped) of the Run terminal, or a terminal by title.
38. **Terminal font**: a list of common Nerd/Powerline fonts first (your
    zsh prompt uses those symbols), then monospace; `terminalFont` in
    `caboose.local.json` overrides.
39. **`scripts/drive.ts`** drives the real app over the Chrome DevTools
    protocol (evaluate JS, wait, screenshot), so UI changes can be checked
    end to end without clicking by hand.

## Phase 7: GitHub (2026-11-05)

40. **`gh` owns the GitHub login**; Caboose calls `gh` and `git` and keeps no
    tokens. Without `gh`, or for repos whose `origin` is not on GitHub, the
    bar only shows the local branch status and says why.
41. **Judgement goes to Claude, mechanics to Caboose.** "Create PR" / "Draft
    PR", "Fix checks" and "Resolve conflicts" send Claude a message in the
    open chat tab (commit what belongs, push, `gh pr create --base <base>`,
    follow the repo's conventions). Push, Merge, status, checks and branch
    rename are run by Caboose directly.
42. **Status refreshes** every 15 s while the window is visible, on focus,
    after every chat turn in the workspace, and after each action.
43. **Merge asks first** (with a warning for failing or running checks), uses
    the method you last picked (squash by default), is disabled for drafts
    and conflicts, and does **not** delete the branch: the worktree still has
    it checked out. After merging, the bar offers "Archive workspace".
44. **Renaming a branch is only offered before it is pushed**: renaming a
    pushed branch would cut it off from its PR.
45. **Links open in the browser** only for `https://` URLs.
46. **Tested against GitHub for real**: a throwaway workspace on this repo,
    "Draft PR" clicked in the app, Claude (Haiku) committed, pushed and
    opened draft PR #1; it was closed and its branch deleted right after.
    Merge is covered by a test of the `gh` call, not run against GitHub.

## Phase 8: polish (2026-11-05)

47. **Activity is tracked per chat in the window** (working / needs you /
    finished unseen) and shown as dots on workspaces and chat tabs. A chat on
    screen in a focused window counts as read.
48. **System notifications only while Caboose is in the background**, for
    "done" (silent) and "needs you" (with sound); clicking one opens that
    chat. Switch off in Settings. The dock/taskbar badge counts chats that
    finished unseen or wait for you *(Linux: badges only show on desktops that
    support them, such as Unity/KDE; harmless elsewhere)*.
49. **A real app menu** with the standard Edit/Window menus (copy/paste need
    them on macOS) and Caboose's commands with shortcuts (README). Reload moved
    to Cmd/Ctrl+Shift+R so Cmd/Ctrl+R can be Run.
50. **Settings page** edits `caboose.local.json` and applies it without a
    restart (new workspaces and terminals use it). Theme and notifications are
    window preferences (localStorage), not in that file.
51. **Theme**: follow the system, or force light/dark (also sets Electron's
    `nativeTheme`, so menus and dialogs match).
52. **Prerequisite checks** ("doctor"): git, bash, Claude Code (version and
    login, asked from a Claude Code session that is started and ended without
    sending anything), gh and its login, Node/Electron. Meant for setting up a
    new machine, Windows especially.
53. **Updating Caboose** = `git pull --ff-only` of its own checkout, `npm
    install` only if `package.json`/lock changed, `npm run build`, restart.
    Refused when the checkout has local changes or commits. *(Tested with a
    fake app repo; not yet by updating Caboose itself.)*
54. **The window opens where it was closed**, unless that place is no longer
    on a screen.

## GitHub Copilot as a second agent (2026-11-05)

55. **Copilot runs through GitHub's official Copilot SDK** (`@github/copilot-sdk`),
    which runs the Copilot CLI runtime that npm installs per OS (like the
    Claude SDK; macOS, Windows, Linux x64/arm64 incl. musl). It uses the
    user's own GitHub login and Copilot plan; Caboose keeps no tokens.
56. **Login: the GitHub CLI's** (`gh auth login`) or the Copilot CLI's own.
    Classic personal access tokens (`ghp_…`) in `GH_TOKEN`/`GITHUB_TOKEN` are
    hidden from the Copilot runtime: Copilot rejects them, and they hid
    Andreas's real gh login on this Mac. Other tokens pass through.
57. **One engine, two adapters.** `core/chats.ts` owns transcripts, queue,
    approvals and questions; `core/agents/claude.ts` and
    `core/agents/copilot.ts` translate their SDKs (`core/agents/types.ts` is
    the seam). A third agent (ACP, Codex…) is another adapter.
58. **The agent is chosen per chat tab** ("+" → Claude Code / GitHub Copilot);
    a new tab otherwise uses the open tab's agent. Old chats are Claude.
59. **Copilot's models come from the user's plan** (disabled ones hidden);
    effort is offered per model where Copilot supports it.
60. **Permission modes map onto Copilot**: reads inside the worktree are
    allowed; "Accept edits" also allows writes inside it; "Bypass" allows
    everything; "Plan only" switches Copilot to its plan mode; everything else
    shows the approval card ("Always allow" = for this session).
61. **Copilot's questions** (`ask_user`) use the same question card; a reply in
    the chat answers in words.
62. **Caboose's tools for Copilot** are SDK tools (`caboose_get_workspace_diff`,
    `caboose_diff_comment`, `caboose_get_diff_comments`,
    `caboose_get_terminal_output`), same handlers as Claude's MCP tools, run
    without asking.
63. **koffi's install script is denied**: the Copilot SDK only needs it for its
    experimental in-process mode, which Caboose does not use.
64. Size: the Copilot runtime adds ~160 MB to `node_modules` per machine.
65. **Tested for real** with Claude Haiku 4.5 through Copilot: Caboose's diff
    tool, a question answered on the card, a shell command approved, the
    answer; and a Claude chat afterwards, to check nothing broke.

## Features replace workspaces (2026-11-06)

Asked for by Andreas: a new session is a *feature* with a station name and its
own folder; it can span several repos; it can be tied to Jira.

66. **A feature is a folder** `<features folder>/<station>/` with one git
    worktree per repo in a subfolder named after the repo, a `.context/`
    scratch folder, and an optional `jira.txt`. Repos can be added later.
    Archive removes the worktrees and keeps the branches and the folder;
    restore puts them back.
67. **Chats belong to the feature and run in the feature folder**, so the
    agent sees every repo; its system note lists the repos, branches, ports
    and Jira keys and says to run git inside each repo folder. Chat tabs stay
    (one is enough, more cost nothing).
68. **Changes, the GitHub/PR row and Run are per repo** (each repo gets its own
    branch and PR). Caboose's agent tools take an optional `repo`.
69. **Ports**: 100 per feature from 41000; repo *i* gets `CABOOSE_PORT` =
    port + 10·i (also `CABOOSE_FEATURE_PORT`, `CABOOSE_FEATURE`,
    `CABOOSE_FEATURE_PATH`, `CABOOSE_REPO`).
70. **Terminals**: as many as wanted per feature, each opened in a chosen repo
    or in the feature folder ("+" menu).
71. **Branch names**: `<prefix>/<station>`, or `<prefix>/<KEY>-<station>` with
    the repo's subtask key (else the feature's task key), so the branch
    contains the Jira key — that is what links work to Jira. PR titles need no
    key prefix.
72. **Jira levels** (config): Off / Optional (link by hand, create subtasks on
    request) / Expected (new features ask, one click to skip; Create PR warns
    without a key) / Required (no feature without a task; each repo's subtask
    is created automatically, in the task's project, with the project's
    sub-task type).
73. **Jira over its REST API** with email + API token (Andreas had the MCP
    route in mind; trying this one first). The token is encrypted with the OS
    keychain (Electron `safeStorage`) and never sent to the window. *(Linux:
    needs a keyring such as GNOME Keyring or KWallet; without one the token is
    stored in plain text in the config file, and Configure says so.)* Only
    https sites are accepted (http only for localhost, for tests).
74. **`jira.txt` is the record** of a feature's links (task on the first
    line, `repo: KEY` lines after); Caboose reads it each time, so hand edits
    count, and agents can read it.
75. **The config file now holds the repos** (machine-specific paths) and Jira;
    app data holds features and chats. First launch (no config file) opens
    the Configure screen; "⚙ Configure" opens it later. Repos are added one at
    a time or by scanning a folder such as `~/code`; names must be unique.
76. **No migration** of the old one-repo workspaces (only demo data existed);
    old chats and comments are ignored.
77. `CABOOSE_CONFIG_DIR` points the app at another config folder (tests).
78. **Tested end to end** in the app against a fake Jira server: first run,
    Jira "Required" + connection test, a feature with two repos from an
    existing task (two subtasks created, keys in the branch names and
    jira.txt), a terminal per repo with its own port, and a Claude chat in the
    feature folder reading both repos and jira.txt. Real Jira is untested.

## Local files per repo (2026-11-06)

Andreas: bringing the right gitignored files (.env, *.local.*) from the main
checkout is essential for a repo to run in a feature, and each repo has its
own rules.

79. **Rules per repo in the machine config** (`repos[].localFiles`), so work
    repos need no Caboose file of their own. A repo's `caboose.json` `copy`
    list still adds to them. Repos without rules use the defaults
    `.env*` and `*.local.*`.
80. **Patterns work like .gitignore**: no slash = file name at any depth,
    a slash = from the repo root, trailing slash = a whole folder, `**`,
    `* ? {a,b}`, `!` to leave out (later lines win), `#` comments.
81. **Only files git ignores are copied.** Tracked files are in every worktree
    already, and untracked-but-not-ignored files are work in progress that
    would show up as changes in the feature (and could be committed by an
    agent). Configure's live preview lists those as "left out".
82. **The search skips big generated folders** (node_modules, .venv, dist,
    build, target, .next, vendor, …) and symlinks, and stops after 200 000
    entries.
83. **Copied before the setup script runs**, so `npm install`/dev servers see
    them. The feature remembers what it copied (Feature details), and
    "↻ copy again" brings them over again from the main checkout,
    overwriting the feature's copies.

## cross_conductor parity, phases 1–2 (2026-11-06)

See `docs/CROSS_CONDUCTOR_PLAN.md` for the plan and Andreas's answers.

84. **Import from Conductor** (Configure → Repositories): reads Conductor's
    database read-only with Node's built-in `node:sqlite` (no native module;
    works in Electron 45). Repos (one per checkout), their copy rules in
    Conductor's order (`.worktreeinclude`, `file_include_globs` in
    `.conductor/settings.local.toml` then `settings.toml`, the DB, the global
    `~/.conductor/settings.toml`, else `.env*`), their scripts, and the global
    create-PR prompt as Caboose's PR instructions. Only on macOS (where
    Conductor is); nothing is written to Conductor.
85. **Repos added by hand** pick up rules from `.worktreeinclude` /
    `.conductor/*.toml` too, on any OS. A ~150-line TOML reader
    (`core/toml.ts`) covers what those files use.
86. **Scripts per repo in the machine config** (setup, named run scripts,
    archive), with the repo's `caboose.json` adding to them. The Run menu lists
    every repo's scripts; "Run all" starts each repo's first script. Each runs
    in its own terminal tab (`<repo>: <script>`).
87. **PR instructions** in the config are added to every Create PR request.
    With a Jira key, Caboose only asks the agent to mention the key in the
    description: the branch name is what links a PR to Jira (Andreas), so a
    key prefix in the title is neither required nor forbidden.
88. **Open in** per repo and for the feature folder: VS Code everywhere;
    Rider on macOS/Windows (the single `.sln`/`.slnx` if there is one); Visual
    Studio on Windows (`devenv`, newest year/edition found); terminal = iTerm,
    Ghostty, Warp or Terminal on macOS, Windows Terminal (else PowerShell) on
    Windows, the first of gnome-terminal/konsole/xfce4-terminal/kitty/alacritty/
    wezterm/x-terminal-emulator/xterm on Linux; Finder/Explorer/xdg-open.
    Only folders Caboose knows can be opened. `openWith` in the config
    overrides any app with a command (`{path}`). *(Linux: no Rider/Visual
    Studio, per Andreas; the terminal is whichever is installed.)*
89. **Title and status** (planning, active, review, done, paused) on features;
    the station name stays the id and folder name.
90. **A feature with a Jira task gives every repo a subtask** (superseded by
    305: the subtask now comes with the repo's PR) (when Jira is
    connected), at any level, not only "required". Linking a task later
    creates the missing subtasks and renames branches that are not pushed yet
    to `<prefix>/<SUBTASK>-<station>`; pushed ones are left alone and reported.

## cross_conductor parity, phases 3–4 (2026-11-06)

91. **Feature files** in the feature folder, plain markdown, not in git:
    `brief.md`, `plan.md` (a checklist; progress = share ticked),
    `briefs/<repo>.md`, `log.md` (append-only; entries
    `### <time> · <from>[ → <to>][ · status: <s>]`, xc's format). The Plan tab
    shows them collapsed (first lines only) and edits them in place; it re-reads
    them every 4 s while open, since agents write them too.
92. **A chat can belong to a repo** (`Chat.repo`): it works in that repo's
    worktree, can also read the feature folder (`additionalDirectories`), and
    gets its own system note. Chats without a repo are the feature's central
    chat (feature folder). Both kinds live side by side as tabs (⑂ marks repo
    chats); start with the central chat and break out repos that need focused
    follow-up, from the "+" menu, the repo row, the Plan tab, or by the central
    chat itself.
93. **Coordination tools** for the agents (Claude MCP / Copilot tools, one
    table in `core/mcp.ts`): `ReportStatus` (queued, working, blocked,
    needs-input, ready, in-review, done), `Log`, `GetFeatureStatus` (per repo:
    reported status, chat state, git, PR and checks, Jira; plan progress; recent
    log), `StartRepoChat` (creates the repo chat with a standalone kickoff: the
    feature's files, how to report, "don't push/PR/Jira unless asked", the
    task; if the repo has a chat, the task goes there), `MessageRepoChat`
    (queued if busy), `GetRepoChat`.
94. **Repo agents ask the user directly** (question cards in their own chat)
    instead of relaying through the coordinator as xc's subagents had to. The
    feature view's **Needs you** strip lists chats waiting for an answer or
    approval and repos that reported needs-input/blocked; it is empty most of
    the time.
95. **Notes from the user** (Plan tab → Log) are logged and sent to the chats
    they are for: a repo's chat (else the central chat, "about <repo>"), or
    every chat. This replaces xc's inbox polling.
96. **`prompt()` replaced** by an in-app dialog (`Dialog.tsx`): Electron has no
    `window.prompt`, so the branch-rename and Jira-link buttons did nothing
    before.
97. **Tested for real** (Claude Haiku): the central chat wrote brief, plan and
    a repo brief, broke out a `sheets` chat, which edited and committed in its
    worktree, reported working → ready, logged the commit and ticked the plan.

## cross_conductor parity, phase 5: overview (2026-11-06)

98. **Signals first, words on demand** (Andreas found xc's dashboard too wordy):
    one coloured dot per repo (red = needs you: needs-input/blocked, failing
    checks, conflicts, changes requested, unresolved review comments; yellow =
    working or checks running; blue = on track; green = merged/done; grey =
    nothing yet), with the reason on hover; badges only for what needs you.
99. **Board** (sidebar "▦ Board"): a row per live feature — name, title,
    status, plan progress, repo dots, "n asking" / "n need you" badges, the
    Jira task's status; expands to a line per repo.
100. **Repo rows are one line**: dot, name, reported status, PR chip (#n with
     ✓/✗/● for checks and 💬 for unresolved comments), Jira chip with its
     status, a short local state, **the one action that matters now** (Create
     PR / Fix checks / Resolve conflicts / Push / Merge) and a ⋯ menu with the
     rest (draft PR, merge methods, open PR, open in apps, rename branch, Jira
     link/create/unlink, the repo's chat). Click the line for the details.
101. **PR details in one GitHub GraphQL call per feature** (`gh api graphql`):
     the newest PR per repo branch with unresolved threads, reviews and
     requested reviewers, checks (failed ones with links), merge state and
     size; cached 60 s, refreshed every 30 s while shown, "Refresh" bypasses
     the cache. Repos whose origin is not on GitHub show "not on GitHub".
102. **Jira status** for the task and every subtask in one search, cached 60 s.
103. **Pull requests tab**: totals as tiles (open, draft, merged, failing
     builds, unresolved comments, approved, changes requested, repos without a
     PR) and a row per repo that expands to its failing checks and comments.
104. **Activity tab**: every chat of the feature in one feed, newest first, one
     line per event (your messages, replies, tool calls, questions, errors),
     filterable by chat; a click opens that chat. Chat events are now
     time-stamped when saved (older transcripts have no times and are left
     out of the feed).
105. **Tested against live GitHub**: the caboose repo in a test feature, its
     branch pointed at the old test PR #1, which showed up (closed, size,
     merge state) on the board, the repo row and the PR tab. Jira statuses
     from a fake Jira server.

## New feature, Conductor-style (2026-11-06)

106. **The New feature dialog is one optional text box** (plus the Jira task
     when Jira is on). Enter with it empty creates an empty feature (no repos)
     to build out with "+ Add a repo"; with a description, the feature is
     created, titled from the first line, and the text goes to its central
     chat as the first message.
107. **The agent proposes repos; the user decides.** The central chat's
     system note lists the configured repos it can add (main checkouts, to
     read but never change) and, for an empty feature, asks it to work out
     which repos the request needs. `ProposeRepos` shows a card: each
     suggestion with its reason, ticked; the user can untick, add other repos
     ("+ another repo…"), add the chosen ones, or decline all. Caboose adds
     the worktrees (and Jira subtasks), then tells the chat what was added and
     what was not. The agent can propose repos at any time, not just at start.
108. **Proposals do not block the agent**: the tool returns at once and the
     answer arrives as a message, so a long wait cannot time out a tool call,
     and a card can still be answered after a restart. Unknown repo names are
     refused with the list of real ones; repos already in the feature are
     dropped from the card.
109. **`SetFeatureTitle`** lets the central chat give the feature a short
     title (it replaced "Add a line saying…" with "Touched by Caboose README
     note" in the test).
110. New chats take their settings (model, effort, mode) from the latest chat
     anywhere when their feature has none yet.

## Claude or Copilot as the main agent (2026-11-06)

111. **A main agent setting** (`defaultAgent` in the config; Configure → Main
     agent, also on the first-run screen): Claude Code or GitHub Copilot. Each
     option shows whether that agent is logged in on this machine; on first
     run the logged-in one is preselected (Claude if both or neither). New
     features, new chats and repo chats use it unless another agent is picked
     (the "+" menu on chat tabs, the switch in the New feature dialog).
112. **Neither agent has to be installed separately**: both runtimes come with
     Caboose through npm (Claude Code with the Agent SDK, the Copilot CLI
     runtime with the Copilot SDK). Only a login is needed: Claude Code's own
     (`/login`, in the copy that comes with Caboose or your own `claude`), or
     the GitHub CLI's for Copilot.
113. **The prerequisite checks mark the other agent optional** ("–" with a
     muted hint) instead of failing.
114. A new feature always gets its central chat at once, with the chosen
     agent, so even an empty feature starts with the right one. Saving in
     Configure now updates the open window straight away.

## Permissions like Conductor (2026-11-06)

115. **New chats start in "Bypass permissions"**, as Conductor runs Claude Code
     (`--permission-mode=bypassPermissions`), so agents run commands without
     asking. It is a setting (`defaultMode`; Configure → Permissions for new
     chats: ask before acting / accept edits / plan only / bypass). Each chat
     can still change its own mode in the picker under the message box.
116. **The mode no longer follows the previous chat**: a new chat always
     starts in the configured mode (model and effort still follow the last
     chat with the same agent), so the setting is what you get.

## The Run tab (2026-11-06)

117. **A Run tab like cross_conductor's runner**: per repo, `run.sh` and
     `run_<moniker>.sh` at the worktree's root (same regex), `# url:` lines
     or a localhost URL in the header comment for 🌐, ▶ / ■ / ↻, "▶ all",
     "▶ Run feature", "■ Stop all". The run scripts from Configure and
     `caboose.json` are listed too, unless they only call one of those files.
     The header's ▶ Run opens the tab; Cmd/Ctrl+R runs the whole feature.
118. **Programs run in Caboose's own terminal tabs, not iTerm**, so it works
     the same on macOS, Windows and Linux; "show" opens the terminal panel
     on that tab. A program's state comes from its pty: running, exited (its
     tab stays so you can read why; ↻ or ■ to close), or stopped (no tab).
119. **Stop is graceful everywhere**: Ctrl-C into the pty, up to 10 s, then a
     hang-up; the Run tab then closes the tab. The terminal panel's stop
     button and archiving a feature use the same Ctrl-C-first stop.
120. **Programs outside the Run tab** (cross_conductor's "strays"): anything
     listening on TCP whose command line names a file in one of the
     feature's worktrees and is not a descendant of a Caboose terminal.
     Stopping one sends SIGTERM to it and up to three launchers above it
     (`dotnet run`, `npm run dev`), never a shell, Caboose or Caboose's
     direct children (the agents), then SIGKILL after 8 s. Whatever holds a
     port a script's URL uses is shown on that script too, with where it
     runs from (another feature, a main checkout). Caboose only stops
     programs that run from a folder it knows or from its own terminals.
     *Linux:* needs `lsof` or `ss` (iproute2) for this; without either the
     tab works and says it cannot see strays. *Windows:* PowerShell's
     Get-NetTCPConnection and Win32_Process (untested so far).
121. **The moniker file is optional** (`monikersFile`, Configure →
     Terminals), the same format cross_conductor reads; nothing depends on
     it but labels.

122. **Caboose follows the branch a worktree is on now**, not only the one it
     made: an agent (or you) may switch to a branch named after the Jira
     task (`ABC-8241_FixStartupMapping`). PRs are looked up by the
     checked-out branch, and the recorded branch is updated, so push, merge
     and renames use it too. A detached HEAD keeps the recorded one.

123. **Pull and "Merge <base>" on the repo row.** Pull when the upstream has
     commits you don't (fast-forward, else a merge); "Merge master" when the
     base has moved (e.g. after a squash-merged PR), as the row's main
     button when nothing more urgent is waiting. Both run locally; if a
     merge conflicts it is aborted (nothing changes), the files are named,
     and you can ask the agent to do the merge. A merge commit is chosen
     over a reset: it works the same whether the PR was squashed or not and
     never throws work away.
124. **Caboose fetches origin while it shows a feature**, at most every
     2 minutes per worktree (and right after merging a PR or before a pull
     or merge), so "to pull" / "behind master" are current. The fetch never
     prompts and gives up after 20 s.

## Archive or delete (2026-11-06)

125. **"Archive…" asks: archive or delete.** Both close the feature's open
     and draft PRs (`gh pr close`, merged/closed ones are left alone) and
     delete its branches, locally and on origin. Archive then moves the
     feature folder (brief, plan, log, jira.txt) to
     `<archiveRoot>/<yyyy-mm-dd_hh-mm>_<station>/` with its chats as
     readable markdown plus the raw `.jsonl`, the setup logs, and a
     `feature.json` record; delete deletes them. Either way Caboose forgets
     the feature (no Restore: its branches are gone). `archiveRoot` defaults
     to `~/caboose/archive` (Configure → Features).
126. **The dialog first shows what would happen**: per repo the branch, the
     PR and its state, and work that would be lost (uncommitted changes,
     unpushed commits). Delete asks once more.
127. **Order, so a failure cannot leave a half-dead feature**: PRs are
     closed first and if one cannot be closed nothing else happens. After
     that, chats, programs and terminals stop (Ctrl-C first), archive
     scripts run, worktrees and branches go; failures there are reported as
     warnings and the rest carries on. Main branches (main, master, develop,
     trunk, the base) are never deleted. Features archived the old way
     (worktrees removed, branches kept) still offer Restore, and the same
     dialog.

## Feature and repo levels, and Files (2026-11-06)

128. **Two levels under the header**: a bar with **Feature** and one tab per
     repo (health dot, changed-file count). Feature holds what the repos
     share: the one-line repo rows, details, and Chat (every chat), Plan,
     Run (all programs), Pull requests, Activity. A repo holds its own row
     (Pull/Push/PR actions) and Files, Changes, Chat (its break-out chats,
     or a button to start one) and Run (its programs). Changes are per repo
     only; there is no feature-wide list any more. The level and the repo
     tab are remembered.
129. **Files is what git sees** (`git ls-files --cached --others
     --exclude-standard`: tracked plus untracked, never ignored, so no
     node_modules or bin/), as a tree with single-child folders on one line
     (`apps/web/src`), change letters on files and a dot on folders with
     changes, quick-find by typing (characters in order, file names first),
     and "Show changes" for a changed file. The viewer shows text with line
     numbers, markdown rendered (or source), images; binaries and files over
     2 MB are only named. No syntax colouring yet. Reading refuses any path
     that leaves the worktree, symlinks included.

130. **A repo can have a friendly name** (`label` in its config entry;
     Configure → Repositories, next to its name). It is what the screen
     shows: repo tabs, repo rows, the sidebar, Run, Pull requests, the
     Board, Plan, dialogs. The repo's `name` stays the id: folder name in a
     feature, branch and Jira mapping, agent tools and instructions.

131. **Merged is purple**, as on GitHub (`--merged`: #8250df light, #a371f7
     dark): a repo's dot and PR chip once its PR is merged, and a feature's
     sidebar dot once every repo's PR is merged (only an agent waiting for
     you or working outranks it). The Board marks such features "all
     merged".
132. **When every branch of a feature is merged, the feature page offers to
     archive it** (opens the archive-or-delete dialog). "Not now" hides the
     offer until the set of PRs changes. A merged repo no longer makes
     "Merge master" its main button (it stays in the ⋯ menu).

133. **Tabs look like tabs, and each level is a panel of its own shade.**
     The Feature/repo bar is a row of folder tabs opening onto a tinted
     panel; that panel's tabs (Chat, Files…) open onto a card-coloured panel
     inside it; chat tabs are a third, quieter row. The Feature level is
     tinted with the accent (warm), a repo level with blue (`--info`), so the
     colour says where you are. Shades are mixed from the theme tokens, so
     light and dark both work.

134. **Vertical room over repetition.** The Feature level no longer lists
     the repo rows: they live in its **Repos** tab (was Pull requests), under
     the PR totals. Repo tabs carry the PR number and its check mark. Inside
     a repo, its status, main action and ⋯ sit at the end of its tab row,
     with branch/report/PR details behind ⓘ. The header is one line (title
     inline, "+ add a title" only on hover); feature details (folder, ports,
     setup, copied files) moved behind ⓘ next to Open. One chat shows no
     chat tab row ("+" in the corner); the message box starts one line high
     and grows; gaps are tighter.

135. **The diff viewer has three views: Diff, Original, Changed.** Original
     is the file at the merge-base Changes compares with (`git show`; the old
     path for renames), Changed is the worktree copy; images show as images,
     markdown as source. The choice is remembered; a view a file cannot have
     (Original of a new file, Changed of a deleted one) is disabled.
136. **"VS Code ↗" opens the feature folder in VS Code at that file**, at the
     first changed line from the diff (double-click a diff line for that
     line; the Files viewer has the button too). It uses VS Code's own
     command-line tool with `-g file:line`, so a window already showing the
     feature is reused: on macOS the one inside the app bundle (no need for
     "code" on PATH), on Windows `bin\code.cmd`, on Linux `code`/`codium`.
     An `openWith.vscode` override gets the folder as `{path}` and `-g` added.

137. **Sounds when an agent is done or needs you**, like Conductor's ping:
     whenever a chat you are not looking at finishes, or asks a question or
     for a permission (the same moments as the notifications). Configure →
     Sounds: a sound per event (Ping, Chime, Bell, Pop, Train whistle, or
     none; defaults Ping for done, Bell for needs you), volume, and "only
     while Caboose is in the background". Synthesised with Web Audio, so no
     sound files and the same on every OS; several chats at once ring once.
     Kept per machine in the window's storage, like the theme.

138. **Configure is split into tabs**: Agents (main agent, permissions, PR
     instructions), Repositories, Features & Jira, Apps (open in, terminals,
     moniker file), Look & sound (theme, notifications, sounds), System
     (prerequisite checks, updates). The last tab is remembered; Save stays
     at the bottom and saves every tab at once.

139. **"Open in" is an app icon with ▾, like Conductor's**: the icon of the
     app you opened last (one click opens there again) and a menu of the
     others, with their real icons (macOS: Quick Look thumbnails of the .app,
     as Electron's getFileIcon gives a generic one; Windows: the .exe's icon;
     Linux: a glyph). The feature's sits next to ▶ Run in the header (the
     feature folder), a repo's next to its Run tab (its worktree). The last
     app is remembered across both.
140. **Caboose never waits on macOS's "reopen windows?" prompt** after a
     crash (`ApplePersistenceIgnoreState`): every Electron app run from a
     clone shares the "Electron" app identity, so another one crashing made
     Caboose start with no window, waiting on a dialog that could be
     off-screen.

141. **Stations have proper names on screen** (Bodø, Åndalsnes, Östersund,
     Helsingør, Seinäjoki): `shared/stations.ts` keeps the ASCII id (folder,
     branch, `CABOOSE_FEATURE`, archive folder) and the name, country and
     position of every station. Non-ASCII ids were rejected: folders handle
     æøå, but some Windows shells and build tools do not, macOS stores ø/å
     in decomposed form (so text matching of paths, as the stray-program
     check does, can miss), and branch names end up percent-encoded in URLs.
142. **The map** (sidebar → Map): the Nordics as a metro map, the real lines
     drawn as straight connections between stops, hubs (Oslo, Stockholm,
     København, Helsinki…) always shown, and a station's dot only once a
     feature has been named after it. Its colour is the feature's state:
     green active, brown while GitHub checks run, purple merged; once ended,
     light purple (merged, archived), grey (merged, deleted) or red
     (abandoned: ended without every PR merged). Ended features are kept in
     `visits` in the state file (station, title, repos, dates, how it ended)
     for the map and for later gamification. The sidebar dot shows brown
     while checks run too.

143. **About 1,750 stations from OpenStreetMap instead of 122 hand-picked**
     (`scripts/stations-from-osm.ts` → `src/shared/stations-data.ts`, run by
     hand when the data should be refreshed; the queries are at the bottom of
     the script). Kept: named railway stations and halts in the four
     countries; dropped: metro, tram, light rail, heritage and tourist lines.
     Countries: Sweden from its own query, the rest by position (south of
     57.9°N is Danish, east of 20°E Finnish). Names lose "station"/"stasjon"
     and the second language ("Mo i Rana / Måefie"). Track: consecutive stops
     of every train route relation, express hops dropped, gaps filled from
     the hand-drawn main lines where OSM has no route mapped (about 72% of
     stations end up on a drawn line; the rest show as a dot alone). The
     first 122 keep their ids, so existing features keep their names. The
     map credits OpenStreetMap (ODbL).

144. **The map zooms** (scroll or pinch around the pointer, double-click to
     zoom in, drag to pan, + / − / ⟲ in the corner, up to 30×): it changes
     the svg's viewBox, and dots, labels and line widths are scaled back so
     they stay the same size on screen. The track no longer highlights on
     hover.

145. **Folders in the sidebar**: "+ Folder" under the features; folders
     nest; drag features and folders to reorder them or drop them on a
     folder to put them in it (top or bottom edge of a row = before/after,
     a folder's middle = inside; a folder cannot go into itself). Click a
     folder to open or close it, double-click or ⋯ to rename; deleting one
     moves what it held up a level. The layout is `sidebar` in the state
     file (folders, each folder's ordered contents, which are closed); new
     features join the end of the top level, ended ones drop out, and
     next/previous feature follow the tree's order. The logic is pure
     (`shared/sidebar.ts`) and tested. Since 303 the tree shows under one
     section per status.

146. **Which release carries a feature** (optional): release *stages* are
     named tag patterns, `release = *_v*`, `test = *_TEST_v*`,
     `prod = *_PROD_v*` (Configure → Repositories → Releases, for all repos;
     each repo can use its own or switch it off). Once a repo's PR is
     merged, its merge commit (from GitHub) is looked up with
     `git tag --contains`, and per stage the lowest version tag is shown
     next to the PR: `🏷 shop_v1.114 · test ✓ · prod –`. A tag matching
     several patterns counts for the last one, so `*_v*` does not also claim
     `shop_TEST_v1.114`. Repos that tag several services (`orderws_v1.335`,
     `stockws_v1.004`) get the lowest tag per prefix. Off until stages are set.

147. **The sidebar shows how deployed a feature is**: per release stage
     (environment) a small bar with a segment per repo that has tag rules,
     filled once that repo has a tag for the stage (and "2/3" when there are
     several). Repos without tag rules do not count. Shown once a tracked
     repo has a PR; hover for which repos are tagged.

148. **Flush panels**: the level panels no longer have side borders,
     rounded corners or side padding, and the page margin is 12 px; the tint
     (warm for the feature, blue for a repo) and the folder tabs are enough
     to show the nesting, and the width goes to the content.

149. **Changed lines are marked in the file viewers** (Files, and the diff
     viewer's Changed view): a thin bar beside the line numbers, green for
     new lines, amber for changed ones, and a red tick where lines were
     removed, all against the branch's base. Within a change block, as many
     added lines as were removed count as changed, the rest as new. The marks
     are positioned by line number over the gutter, so the code stays one
     plain block however long the file is.

150. **Running programs are visible across features.** The sidebar shows
     `▶ 1/3` next to a feature with programs running (green when all of its
     programs run, amber when some; hover lists them), since a running
     program holds its port. A start button for a program (same repo, same
     script) already running in another feature gets an amber outline and
     a "⚠ running in Korsør" tag beside it; hovering explains, clicking goes
     to that feature.

151. **Long chats stay reachable**: the repo proposal's button says "Add
     selected (n)" instead of naming every repo; the chat turns off the
     browser's scroll anchoring (it could fight the wheel while output
     streams in above), and a "↓ Latest" button appears when you are scrolled
     well up, jumping to the end.

152. **Archiving or deleting is quick**: open PRs are closed all at once,
     then every repo is handled at the same time; a worktree is moved into
     `.caboose-trash` beside the features (same disk, so instant), git
     forgets it (`worktree prune`) and the files are deleted in the
     background (leftovers are cleared when Caboose starts); the remote
     branch is deleted in one push (a missing one is fine) instead of a
     check and a delete; the plan uses local git facts without fetching. A
     7-repo feature with 20,000 files per worktree went from 5.6 s (local
     remotes, more with GitHub's round-trips) to under 0.1 s.

153. **CI on macOS, Windows and Linux** (`.github/workflows/ci.yml`):
     typecheck, the tests and a build at every push, with real git; the
     Electron binary is not downloaded (nothing needs it to test or build).
154. **Agents can run what they build** (ListPrograms, StartProgram,
     StopProgram, FetchLocal; for Claude and Copilot). Programs start in the
     user's Run tab, where they see them and Caboose manages the ports;
     StartProgram waits until the program's declared URL answers, it exits,
     or the wait is up, and returns which, with its recent output and any
     port conflict. FetchLocal only reaches http://localhost. The
     instructions tell agents to use these instead of starting servers in a
     shell, which leaves programs holding ports.

155. **Releases are followed after a feature ends, and announced.** When a
     feature is archived or deleted, its merged repos' merge commits are kept
     with it (`visits[].releases`), and every few minutes Caboose reads the
     tags of live and ended features alike. When every tracked repo of a
     feature is tagged for a stage (test, prod…), a notification and the
     "done" sound say so, once (`releaseNews` in the state; the very first
     look only remembers what had already shipped). On the map a gold ring
     marks a feature that has reached its last stage everywhere. Jira is not
     touched: it follows the branch names.
156. **Windows, from what CI found.** Closing terminals now waits for their
     processes to end, and quitting waits up to 3 s for running ones: on
     Windows a process that exits while a ConPTY is still closing can hang
     in its exit. Tests run with `--test-force-exit` for the same reason.
     Moniker paths that do not exist on the machine are compared resolved
     (drive letters). Tests read git checkouts with CRLF in mind, since Git
     for Windows converts line endings by default.
157. **A home area, and names that spread from it.** The home area is a
     point picked on the map (first-run setup, Features tab, or the Map page
     later), saved as `home` in `caboose.local.json` since it is the
     person's, not the repo's. A new feature is named after one of the 4
     nearest free stations, so the map fills in outwards from home with a
     little variety. Stations of ended features (visits) now count as taken
     too, so every feature is a new dot; names only repeat ("-2") once all
     1,757 are used. Without a home area, names come from anywhere, as before.
158. **Lines: repos that belong together, so a feature never mixes them.**
     For consultants with several customers (and their own projects). A
     line is just a name on a repo (`line` in `caboose.local.json`); it
     exists while some repo is on it, so there is nothing to create or
     delete. A repo on no line serves every line, so nothing changes until
     the first repo gets one: then New feature offers a line (Any by
     default, or the last one used), the feature header shows a line chip,
     and Configure lists repos per line. A feature on no line takes the line
     of the first repo on one that joins it. Adding a repo from another line
     is refused (create, add, the agents' proposals), and agents are only
     told about the repos their feature can have. Named "line" (a railway
     line) rather than "universe". Lines have settings of their own (159).
159. **A line's own settings.** `lines.<name>` in `caboose.local.json` can
     set the features folder, archive folder, branch prefix, PR instructions,
     release tags and Jira; anything absent is the general setting
     (`forLine` in config.ts, `lineConfig` for the window). Jira is taken as
     a whole: a line with its own Jira has its own site, account, token and
     project (or "off"), because mixing one customer's site with another's
     token is never right. Tokens are sealed like the general one and follow
     a rename (`renamedFrom`). A feature with no line chosen takes its first
     repo's line at creation, so its folder and Jira are the line's from the
     start. Release tags: a repo's own, else its line's, else the general
     ones. Configure shows a Lines tab only while some repo is on a line.
     The codebase stays generic: no customer's names, keys or services in
     code, tests or docs (examples use Acme, ABC, shop).
160. **What runs where, from the repo's own script.** Tags start deploys;
     approval steps and failing pods mean a tag is not proof. A repo's
     `.caboose/running.sh` prints `component env version` lines (two fields
     for a repo with one component); a version starts with the tag that made
     its release, so Caboose finds the longest tag it starts with (and that it
     does not continue: v1.4 is not v1.43's) and asks git whether that tag
     contains the merge commit. The script stays simple: it knows nothing
     about features, PRs or Jira. It runs from the main checkout with the
     user's credentials, cached a minute, 20 s limit; a failure shows as
     "could not tell", never as "not running". Deploy progress counts what
     runs where a repo has the script and tags elsewhere; tagged-not-running
     is shown as pending. Ended features keep being checked until their
     change runs everywhere. Announcements say "runs in" when confirmed.
     Not modelled: an "approved" state (the script only sees what runs).
161. **A feature's components.** For repos with several monikers, a feature
     records which ones it touches (`Feature.components`), set in the picker
     behind the running chips or by the agent (SetComponents, mentioned to
     agents only when a repo has several components). Only those are shown
     and counted; their release tags too. None chosen: all count.
162. **A `.caboose/` folder in repos** holds Caboose's files to keep the
     root tidy: `config.json` (else `caboose.json`), `run.sh`,
     `run_<moniker>.sh` (run from the repo root; the root's wins on a clash)
     and `running.sh`.
163. **Slash-command completion in the message box** (like Conductor's).
     Typing "/" lists what the chat's Claude session offers: skills (the
     user's, the project's, plugins'), project commands and Claude Code's own,
     from the SDK's `supportedCommands()` (minus internal, removed and renamed
     ones). Without a live session in that folder, one is started only to ask
     (no message, so no tokens; about 0.2 s) and closed; the list is cached
     per folder for 5 minutes and refreshed for free by live sessions.
     Copilot chats get none: its SDK has no way to list the user's skills.
164. **A permission request shows enough to judge it.** It shows the
     agent's own description of the command, why it asks (the SDK's
     `decisionReason`: a hook's `permissionDecisionReason`, a rule), labels
     for what a shell command does that matters (commits, pushes, posts to
     GitHub, discards changes, deletes files, changes a PR or a cluster,
     sends data; found anywhere in it, also inside a script it writes and
     runs), and the whole command, not its first line. Asks in Bypass mode
     come from the user's own hooks or rules, which win over the mode.
165. **A PR GitHub would merge now gets a green "✓ Merge".** "Cleared" is
     GitHub's own `mergeStateStatus` CLEAN (or HAS_HOOKS): required checks
     and reviews done, no conflicts, up to date where that is required.
     Otherwise the button stays as it was, and its tooltip says what is
     missing (a review or check, the branch behind its base, a draft).
166. **Archived features can be opened read-only, and continued.** They
     are read from the archive folders (`feature.json`, `chats/NN-*.jsonl`,
     brief/plan/briefs/log), not from the state, so older archives show up
     too and moving an archive folder away is all it takes to hide one. They
     are listed under "Archived" in the sidebar and open from the map. The
     view shows each used chat as it ended (anything left open shown closed),
     the files, and the repos with their deleted branches. **Continue…** makes
     a new feature (a new station): the chosen repos still configured on that
     line, on fresh branches from their base (the old ones were deleted), the
     same line, title and Jira task with the repos' subtasks, the brief, plan
     and briefs, the log with a note, and every chat's transcript in
     `history/`. Its chats show the earlier conversation above a marker. The
     agents start new sessions (Claude sessions are tied to the old folder,
     and resuming them across folders is not something to rely on) and are
     told the transcripts are in `history/`, so they read what they need.
     The archive itself is left as it was; the feature records
     `continuedFrom`, and the archived view says what it was continued as.
167. **Caboose's own icon**: a red caboose at dusk (lit windows, cupola,
     stove pipe, the red marker lamp at the end of the train), drawn as
     `assets/icon.svg`. `assets/icon.png` (1024 px) is rendered from it with
     Electron (`npx electron scripts/make-icon.mjs`, any OS) and committed.
     Run from a clone, Caboose is Electron itself, so the icon is set at
     runtime: the Dock icon on macOS, the window icon on Windows and Linux.
168. **"Caboose", not "Electron", in Cmd-Tab, the Dock and the menu bar.**
     macOS names an app after the bundle it launched, which from a clone is
     node_modules' Electron.app. `npm start` now runs `scripts/start.mjs`:
     on macOS it keeps `.caboose-app/Caboose.app` (gitignored), an APFS clone
     of Electron.app with its own name, bundle id (`com.caboose.app`) and
     icon, signed ad hoc like the original, made again when Electron or the
     icon changes; then it starts that. Other OSes start Electron as before.
     The new identity means macOS may ask once to let Caboose read its
     keychain item (the sealed Jira tokens): Always Allow.
169. **The user's to-do list** (`todo.md`, the To do tab): steps only the
     user can do (run a migration in an environment, set a secret, change a
     setting in a console). Agents add them with `AddTodo` (title, markdown
     details with the exact commands, the repo; the asking chat is recorded),
     and are told to do so instead of only mentioning such steps in a reply.
     Plain markdown like the plan, so agents and the user can also edit it.
     The tab shows open steps first, code blocks with a copy button; ticking
     one is logged (so agents see it in the log and in GetFeatureStatus,
     which lists open to-dos), and "Tell … it is done" messages the chat that
     asked. The tab and the sidebar show how many are open. Separate from
     plan.md, which is the work's checklist, not the user's chores.
170. **How chatty a chat is: a Show picker under the message box.** Three
     switches: progress notes (the agent's messages between steps), thinking
     and tool calls. Always shown: the user's messages, each turn's last
     message (its answer), and whatever needs the user or says what happened
     (questions, permissions, repo proposals, errors, results). A finished
     turn's hidden steps become one line ("··· 2 tool calls, 2 notes and 1
     thought hidden") that opens that turn; a running turn hides them without
     a line, and the working indicator says what the agent is doing ("is
     working: Bash `npm test`"). A streaming message is shown (it may be the
     answer); streaming thinking only when thinking is on. One choice for
     every chat, kept on this machine; the default is everything, as before.
     The filtering is shared code (`visibleItems`, tested).
171. **Asking Copilot for a review**, for repos that do not do it on their
     own: "Copilot review" on a repo with an open (or draft) PR, and "Copilot
     review all (n)" in the feature's Repos tab. Both go through
     `gh pr edit --add-reviewer @copilot` and skip PRs where a Copilot request
     is already pending (it is a bot, `copilot-pull-request-reviewer`, so the
     PR query now asks for bots among requested reviewers too); a pending one
     shows as "Copilot reviewing…". Asking again after Copilot has reviewed
     is allowed: it then reviews what is new.
172. **The Files tab shows what git ignores too, faded** (translucent and
     italic): ignored files (.env) one by one, and ignored folders
     (node_modules, bin) as one entry that is read a level at a time when
     opened, so huge folders cost nothing until looked into. Quick-find covers
     ignored files and opened folders, not the insides of unopened ones.
173. **Create PRs for the whole feature.** "Create PRs (n) ▾" in the
     feature's Repos tab, for the repos on GitHub with work (uncommitted
     changes, or commits their base does not have: the new `aheadBase`) and
     no PR yet (or only a closed one); also as drafts. Like the per-repo
     button it asks an agent rather than running `gh` itself: one message to
     the feature's chat, which works across every repo, listing each repo's
     branch, base and Jira key, with the same steps, the line's PR
     instructions, and a request to note dependencies and merge order
     between the PRs. With Jira "expected", repos without a key are named
     before asking.
174. **A repo tab says how far its change has shipped**: 🏷 release tagged,
     🧪 in a test environment, 🚀 in production (the emoji by the stage's
     name), the furthest stage reached by tags or, where the repo has a
     running.sh, by what runs; the tooltip has every stage ("prod –
     tagged, not running yet"). Once the PR is merged the changed-files
     count leaves the tab: it says nothing new then, and the mark takes
     its place.
175. **Each repo says how its releases are made** (`releaseStrategy`, in
     Configure → the repo's releases, or the repo's own
     `.caboose/config.json`; this machine's setting wins):
     - **"tag"**: someone cuts the next version. Caboose does it like the
       user's tagdeploy script: fetch, the highest `<prefix>_v<major>.<minor>`
       of a prefix (numerically; a patch part dropped, zero padding kept,
       `ignoreTags` and the tags listed in the file `ignoreTagsFile` names,
       one per line with `#` comments, read on every use, never counted nor
       produced), the minor + 1, tagged on
       the tip of origin's base branch (so the checkout need not be on it),
       and only that tag pushed. A merged repo with no release yet offers
       "Tag release…" as its main action (and the ⋯ menu always): one row
       per tag prefix with latest and next, the prefixes of the feature's
       components ticked; it warns when the PR is not merged yet. The log
       records the tag. The deploy-time timer of tagdeploy is left out:
       Caboose follows releases itself.
     - **"merge"**: every merge to the base is a release and goes to test
       (the bff and storefront way), so a merged PR counts as reached for
       the stages up to the first test-like one ("merged #12"); later
       stages still need their tags (or a running.sh).
176. **A repo's own Caboose files come from its main line**, not from
     whatever the main checkout has on disk: `.caboose/config.json` (and
     `caboose.json`) and `.caboose/running.sh` are read with
     `git show origin/HEAD:<path>` (origin's default branch), origin fetched
     in the background at most every 2 minutes; where origin has none, the
     main checkout's copy is used (unpushed, or no origin). running.sh stays
     one script per repo (one answer for every feature, and it still works
     for ended features whose worktrees are gone), run as a temporary file
     from the main checkout's folder; but a feature that changed running.sh
     itself (since its branch left its base, committed or not) runs its own
     copy from its worktree, so a new script can be tried before it is
     merged. Run scripts stay on the feature branch, as before.
177. **Which chats the Dock badge counts, and where they are.** The badge
     counts chats that wait for an answer or finished unseen, in live
     features only. A 🔔 with the same number in the sidebar header lists
     them ("Torup · shop's chat · needs your answer"); a click opens that
     chat where it lives (its repo's tab, or the feature's), which marks it
     seen. On the way there: a count on each feature in the sidebar (and on
     a closed folder), and a dot on the feature's Feature/repo tabs (red:
     waiting for you; blue: finished). `openChat:<id>` is the one command
     that opens a chat anywhere; notifications and "Needs you" use it.
178. **"Open PRs" at the top of a feature once every repo is ready.** When
     every repo without a PR has reported "ready" (work committed) and has
     something to open a PR for, the header gets a green "Open PRs (n)" with
     a ▾ for "Open draft PRs". It sends the same one message to the
     feature's chat as "Create PRs" in the Repos tab (decision 173), for
     those repos.
179. **Before PRs are opened, Jira is offered for branches without it.**
     Every way of opening PRs (the header's Open PRs, the Repos tab's Create
     PRs, a repo's Create PR) first checks, unless Jira is off or not set
     up: with no feature task, it asks to create one (summary prefilled with
     the title; typing a key or issue link links an existing task instead)
     and a subtask per repo; with a task but repos without subtasks, it asks
     to create those under it. Keys go into branches not pushed yet (Jira
     automation follows the branch name); pushed ones are named, as their
     PR description is then where the key is. "Open without Jira" is offered
     unless Jira is required. Creating a task for an existing feature is
     new (`Features.createTask`); before, only a new feature could.
180. **Jira issues get the fields their project requires.** Before creating
     a task or subtask, Caboose reads the project's create metadata for that
     issue type; a required field it would leave out (with no default) gets
     the parent task's value (people by account id, options by id), or, for
     a person field, the user; a field it cannot fill is named in the error
     ("requires Team on a new Task…: create it in Jira and link its key")
     instead of Jira's bare HTTP 400. Found with a project whose sub-tasks
     require an "Owner".
181. **A description that starts with a Jira key gives the feature its
     task** ("SHOP-8259 Feature toggle…"), when the Jira field is empty and
     Jira knows the key (so "UTF-8 everywhere" does not count); New feature
     shows the key it will use and does not warn about a missing task.
182. **"Fix CI" on failing builds, per repo and for the feature.** A repo
     whose open PR fails its checks always shows a red "Fix CI" (before, a
     "Fix checks" main action only appeared when nothing else came first),
     asking its own chat (or the feature's) to look; the feature's header
     shows "Fix CI (n)" when any repo fails, one message to the feature's
     chat for all of them. The message lists each failing check with its
     link, says how to read the failed run (`gh run view --log-failed`),
     to fix, check locally and push; and, when a failure is not the
     change's fault (flaky, runner, outage), to say so and re-run the failed
     jobs instead of changing code.
183. **Caboose's agent sessions are marked: `CABOOSE=1`** in their
     environment (Claude sessions also `CABOOSE_FEATURE` and, for a repo
     chat, `CABOOSE_REPO`; the Copilot client, shared by all chats, only
     `CABOOSE=1`). Hooks inherit it, so the user's own hooks can treat
     Caboose's sessions differently; e.g. a hook that asks before every
     `git commit` can start with `[ -n "$CABOOSE" ] && exit 0;` to let
     Caboose's agents commit on feature branches while still asking
     everywhere else.
184. **Notifications say what they are about**, not the chat's title (its
     first message). Title: where and what happened ("Torup · shop: Claude
     asks" / "needs your approval" / "is done" / "stopped"); body: the
     question asked, what the approval is for and why it asks, the first
     line of the final answer, or the error (`noticeBody`, tested).
185. **Copilot's verdict is shown, and asking again only when it helps.**
     Copilot reviews as comments (never GitHub "approvals"), with its verdict
     as the review's heading ("### 🟢 Approval recommended"). Caboose reads
     its latest review (body, time, the commit it reviewed) and shows a chip:
     "Copilot 🟢 Approval recommended" (🟡 issues, 🔴 changes), faded with
     "(older commit)" when there are newer commits it has not seen. The
     Copilot review buttons (per repo, and "all" for the feature) only offer
     PRs it has not reviewed at their latest commit and has not been asked
     to; then the per-repo one reads "Copilot review again".
186. **A line can set the default release strategy for its repos**
     (Configure → Lines → "Releases are made by"). A repo's own setting
     (Configure) wins, then its `.caboose/config.json`, then its line's
     default; so a line whose repos are mostly tagged sets "tag" once, and
     only the exceptions ("every merge is a release": bff, storefront) say
     otherwise. A repo's releases link shows what applies ("as its line").
187. **After a merge, a repo shows what is still relevant.** Copilot's
     verdict and "N behind <base>" (status line, details, the merge-base
     action) only while the PR is open. The Changes view keeps showing what
     the branch brought in after a merge with a merge commit: where a
     branch's tip is already part of its base, it is compared with the base
     as it was before the merge that brought it in (that merge's first
     parent), not with its own tip; a branch with no commits of its own is
     not mistaken for one (every later merge's first parent already has it).
188. **Approving a prod deploy is a click away.** When a repo's release has
     reached the stage before a prod-like one (🚀) but not that one, the prod
     chip reads "prod – approve ↗" and opens, in the browser, the workflow
     run waiting for approval that one of the release's tags started (`gh run
     list --status waiting`); if there is none, the repo's Actions list of
     waiting runs. Never another run: a waiting run of another service's tag
     is not this release's.
189. **A check run again counts by its latest run.** GitHub keeps every run
     of a check on a commit (a PR title fixed, a job re-run), so an old
     failure stayed in the list and the PR read as failing. Both ways
     Caboose reads checks (`gh pr view`, the PR details query) keep only each
     check's latest run, by when it started.
190. **A PR waiting for an approval says so.** When GitHub blocks the merge
     and what is missing is an approving review (blocked, checks not failing
     or running, no changes requested, nobody approved), the repo shows
     "⏳ waiting for approval" (who was asked in its tooltip) and its Merge button reads
     "Merge (blocked)". Review requests to teams are read too (by name);
     before, only people and bots were, so a request to a team was invisible.
191. **A Copilot verdict that is not a green light can be dismissed** (×),
     once the user has looked at it. The dismissal is for that review (kept
     per PR with the review's time, on this machine): a newer Copilot review
     shows again.
192. **The repo status line says it in icons.** The agent's report shows only
     where git and GitHub cannot: 🧠 working, ✋ needs input, ⛔ blocked,
     ⏸ queued ("ready", "in review" and "done" are hidden). The PR's merge
     state is a mark on the PR chip (⚠️ conflicts, ✋ changes requested,
     ⏳ waiting for approval, 🟢 ready to merge), not a chip of its own. Copilot
     is one icon, which replaces its button too: 🤖… reviewing, 🤖 plus its
     verdict (🟢 / 🟡 / 🔴 / 💬, ↻ when it has not seen the latest commit; a
     click shows the verdict to dismiss or ask again), or 🤖↻ to ask for a
     review. Tooltips carry the words.
193. **Merge uses a method the repo allows.** The PR query reads the repo's
     allowed merge methods (squash, merge commit, rebase); Merge uses the
     method last used if the repo allows it, else the first it does, and the
     menu offers only those. Before, it always squashed, which repos that
     allow only merge commits refuse.
194. **Azure sign-ins per tenant, per line.** A line lists its Azure tenants
     (name, tenant id, store folder); each program (run script) picks one in
     the Run tab, kept per repo in the machine's config, and starts with that
     tenant's store as `AZURE_CONFIG_DIR`. That is what a shell script that
     sets the variable before starting a service does, done in Caboose so it
     works on machines without the script. A store is "signed in" only if
     `az account get-access-token --tenant` succeeds: `az account show` keeps
     answering after the sign-in has run out. Checks are cached a minute and
     repeated every 5 minutes while the Run tab is open; Sign in runs `az
     login --tenant` into the store (the browser opens). Starting a program
     whose tenant is not signed in offers to sign in first.
195. **Linking a repo to Jira is first-level.** A repo with no issue of its
     own has a key box in its status line, next to the main action (a PR
     wants the key): type or paste, Enter. Agents get a LinkJira tool and are
     told a repo is linked only once it succeeds; before, a chat could only
     write "linked" in the log, which linked nothing. The window re-reads the
     links whenever the overview refreshes, so an agent's link shows up.
196. **Platforms: a feature delivered in waves, one after another.** The
     station (folder, chats, log, plan, to-dos, Jira task) stays; each
     platform has its own goal, repos and branches. The next one starts once
     the current one's work is merged or closed (an open PR, commits without
     a PR or uncommitted changes block it). Repos that stay get a new branch
     from their base, `<prefix>/<KEY>-<station>-p<n>`, in the same worktree,
     so their chats keep their folder and carry on (unlike Continue, which
     needs new sessions); repos that leave lose their worktree, new ones are
     added. Jira, as chosen per platform: new subtasks named after the goal,
     or the same subtasks and the task moved back to In Progress (through a
     transition to an in-progress status, preferring one named so). The
     ended platform is kept on the feature with its PRs and merged repos'
     releases, followed like an ended feature's (and announced as
     "platform n"), unless marked superseded; archiving carries the counted
     ones over to the station visit. `plan.md` gets a section per platform,
     and the agents' instructions and GetFeatureStatus say which platform it
     is and what the earlier ones did. Platforms side by side (their own
     worktrees, stacked branches) come later.
197. **A branch's PR is found by the name it was pushed under.** A branch can
     be pushed to origin under another name (`git push -u origin
     caboose/x:ABC-1_Thing`, so the remote name carries a Jira key for
     reporting); a PR's head is that remote name. The overview, the status
     line, merging and archiving look the PR up by the upstream's name on
     origin (else the local name), and Push pushes to that name again instead
     of making a second remote branch with the local name.
198. **Going to the feature or a repo opens its chat.** Clicking the Feature
     tab or a repo's tab opens its Chat tab (now the leftmost of a repo's
     tabs too) on its default chat: the feature's central chat (its first)
     or the repo's first chat. Other tabs are a click away; a new repo view
     starts on Chat as well.
199. **🤖💭 in the sidebar while Copilot reviews** one of a feature's open
     PRs (it was asked and has not answered), gently pulsing (still for
     reduced motion); the tooltip names the repos and PRs.
200. **What runs can be a commit, not only a tag.** Some repos deploy every
     push to the main line untagged and version it by its short sha, which
     running.sh then reports. A version no tag matches that is 7 to 40 hex
     digits (then the end, or something that cannot continue it) is resolved
     as a commit, and checked for the merge commit like a tag. Tags still
     win. Components can stand for anything deployed on its own, such as one
     app per brand, so a partial rollout shows per component.

## Superconductor (from 2026-11-11)

Caboose was copied to this repo as the starting point of Superconductor
(andreakn/caboose@1de502d); the decisions above are Caboose's and still hold
unless one below says otherwise.

201. **Nothing in a repo carries the app's name.** What Superconductor reads
     from the repos it works in, and what scripts there see, is committed to
     repos other people work in, so it has a neutral name that will survive
     any rebrand: the folder is `.devtools/` (config.json, running.sh, run
     scripts), and scripts get `DEVTOOLS_PORT`, `DEVTOOLS_FEATURE`,
     `DEVTOOLS_REPO` and the rest. `caboose.json` at a repo's root is no
     longer read; no repo had one. Branch names were left alone (the user does
     not mind them).
202. **Superconductor is its own app, next to Caboose.** Everything named
     Caboose is now Superconductor: the window, the macOS bundle
     (`.superconductor-app/`, `com.superconductor.app`), the config file
     (`superconductor.local.json`, copied from Caboose's), the data folder (a
     fresh one: features and chats are not carried over; the user wanted a
     clean start), the agents' tools (`mcp__superconductor__…`), the
     `SUPERCONDUCTOR=1` marker in agent sessions (the user's commit hook
     accepts it) and `SUPERCONDUCTOR_DATA` / `SUPERCONDUCTOR_CONFIG_DIR`. So
     both can run at once, features take ports from 45000 (Caboose: 41000)
     and live in `~/superconductor/features`. The default branch prefix is the
     neutral `feature`. The icon is a conductor's baton mid-gesture, its tip
     a spark.
203. **The vocabulary is music; actions keep plain words.** In the window
     (the code keeps its names where they are persisted or long-standing):
     lines are **ensembles**, platforms are **movements** numbered I, II,
     III ("II. Migrate the data" in plan.md, the log and the agents'
     instructions), "superseded" is **cut**, archived features are the
     **repertoire** and Continue… is **Encore…**, the feature's central chat
     is the **concertmaster**, a paused feature shows a **fermata 𝄐**, the
     train whistle is the oboe's **tuning A**, and "All aboard" is "Take
     your seats". Release stages keep the user's names, with 🎼 recorded
     (release), 🎧 in rehearsal (test) and 🎭 on stage (prod), and are
     announced as "premiered in prod" / "in rehearsal in test". A stage's
     kind is now decided by `stageKind` rather than by comparing emojis, and
     "preprod" counts as a test environment (it matched "prod" before).
     Merge, Create PR, Run, Archive and the like stay as they are.
204. **Three sizes of feature, by how far they are followed.** A **sketch**
     (🎵) is too small to follow: no Jira prompt unless Jira is required, no
     release bars, news or following after it ends, and it archives itself
     once merged. A **piece** (🎶, the default and what every feature was
     before) is followed into prod and archives itself once every merged
     repo tracked for prod is there (running, where the repo says what runs;
     else tagged); with nothing tracked for prod it cannot be verified, so it
     stays. A **symphony** (🎼) is delivered in movements and archived by hand;
     a second movement makes any feature one, and a feature with movements
     cannot be made smaller. Self-archiving (`autoarchive.ts`) runs after
     each release check (every 5 minutes) and never while a chat runs or
     waits for the user, a program runs, anything is uncommitted or a PR is
     open; it logs why, archives exactly as the Archive… button does, and
     notifies. Sizes use emoji rather than the musical-symbol characters,
     which the system font draws too small.
205. **Features are named after songs, and the map is a timeline.** About
     5,000 well-known song titles with their years (`songs-data.ts`, built
     from Wikidata by `scripts/make-songs.mjs`: songs and singles with
     articles in at least 12 languages, plus songs and standards before 1965
     with at least 4, so every decade has names; Latin-script titles only,
     classical catalogue titles and words unfit for a work day left out).
     The slug is the folder and branch name, the title what the window
     shows. The home area becomes a **favourite year**: new names are picked
     at random among the free songs of the years nearest it (every song of
     those years, at least 5), so names vary and spread outwards as they are
     used; once every song is taken, one comes round again as
     `<song>-2`. The **timeline** replaces the station map: each feature (live
     or ended) is a dot at its song's year, coloured by state as before, and
     clicking the line sets the favourite year. The station names, map data
     and home area are gone (Superconductor started with no features, so
     nothing was named after a station; Caboose's `home` setting is dropped).
206. **New feature picks its repos up front.** Repos are added one at a time
     with "+ Add repo", a popup with a search box over the repos the feature
     can have (↑/↓ and Enter, or a click; it stays open for the next, Esc
     closes it), and shown as chips with × to leave one out; a list of every
     repo at once was too much with dozens of them. Picked repos get their
     worktrees as the feature is made, and
     no description is needed (an empty one sends nothing to the
     concertmaster). Picking a repo in an ensemble while none is chosen picks
     that ensemble, and changing the ensemble keeps only the repos it can
     have. A description is still optional, and with repos picked the
     concertmaster starts on it with those repos already there. The same
     popup (`RepoPicker.tsx`) adds a repo to an existing feature in its Repos
     tab, where it says "Adding…" while the worktree is made.
207. **The feature folder's "open in app" button sits in the tab bar**,
     between the Feature tab and the repos' tabs (it was in the header, away
     from what it opens); its menu opens to the right there. Each repo keeps
     its own in its open tab.
208. **A repo's "open in app" button is inside its tab while it is open**:
     the open repo tab widens to hold it (it was at the end of the repo's
     own row of tabs). Clicks on it stay with it, so opening its menu does
     not switch the repo back to its Chat tab.
209. **"Open in app" comes first in each inner tab row** (replacing 207 and
     208, after trying both): the feature's, for the feature folder, before
     its Chat tab; a repo's, for its worktree, before the repo's Chat tab.
     The top bar holds only the Feature and repo tabs again.
210. **A feature's name tells you about its song.** Hovering the name in the
     header shows a card: the title and year, the genre, who performed and
     wrote it and a line about it (built in: `song-trivia-data.ts`, made by
     `scripts/make-songs.mjs` from Wikidata, kept in the main process), plus
     the start of its English Wikipedia article (fetched from Wikipedia's
     public summary API the first time it is shown, kept for the session,
     asked again if it failed; nothing about the user is sent) and a link to
     it. The folder and branch name is shown at the foot.
211. **▶ Spotify looks the song up; it does not play it by itself (yet).**
     The song card's button opens a Spotify search for the title and its
     first performer (else its writer): in the Spotify app when one handles
     `spotify:` links, else in the web player. Playing exactly that song at
     once would take a Spotify track id, which Wikidata has for under a tenth
     of the songs, or the Spotify Web API, which needs a Spotify developer
     app of the user's own, a login, and Premium to start playback; and an
     embedded player in the window would only play 30-second previews
     (Electron has no Widevine, which full tracks need).
212. **30-second previews play in the window.** "▶ Preview" in the song card
     finds a preview with Apple's iTunes Search API (no account, no key),
     else Deezer's: the title by the song's performer, else the title by
     anyone (another artist's recording, when the original is not there),
     else the first hit, kept for the session. Both give plain audio files,
     so no DRM is involved; the window's content security policy allows
     media from their hosts only. One player for the whole window keeps
     playing when the card closes, shown at the foot of the sidebar with
     pause/play, stop and how far along it is. "Spotify ↗" stays, for the
     whole song.
213. **Agent profiles decide a feature's models.** A profile ("easy", "hard",
     "critical"; set up in Configure → Agents, with these three as the
     starting point) names, per provider, the model and effort the feature's
     concertmaster starts on and the ones its repo chats start on. New
     feature picks one (the last used, else the default one), the feature
     keeps it (`Feature.profile`), and every chat started in it takes its
     model and effort from it; without a profile, a chat starts like the
     last chat with that agent, as before. A chat can still change its own
     model, and the header's profile chip changes the profile for the chats
     started after that. Copilot's models depend on the user's plan, so the
     starting profiles leave it on its default.
214. **A new feature gets one first chat, not two.** The window made one
     when it saw a feature without chats, which a new feature is for a
     moment before the main process's first chat arrives; it now waits a
     second and makes one only if none has come.
215. **A "+" tab adds a repo, with its own model if wanted.** The last tab
     after a feature's repo tabs (faded until pointed at) opens "Add a
     repo": search, pick (↑/↓, Enter or a double-click adds it), and
     optionally the model and effort its chats start on instead of the
     profile's, for one agent (models differ per agent). The choice is kept
     on the feature (`repoModels`) and beats the profile for that repo's
     chats with that agent. The new repo's tab opens once it is added.
216. **Exact Claude models, not just the kinds.** Claude's model list comes
     from Claude Code itself (the SDK's supportedModels, asked once per run
     by starting a session that sends nothing; the old short list if it
     cannot be asked): the default ("Default (now Opus 5.5)"), the kinds that
     follow new releases ("Opus: latest (now Opus 5.5)") and every exact
     model ("Opus 4.8 · claude-opus-4-8"), which stays as it is. Every model
     picker (chats, profiles, Add repo) shows them in those groups. The
     starting profiles keep the kinds, so they move with new releases;
     choose an exact model to pin one.
217. **Recorded sounds: the baton and a marimba.** The user's recordings, of
     a baton rapping a music stand (cropped to its three taps and the decay
     after the last, 0.9 s) and of a marimba (1.6 s, with a 0.35 s curved
     fade-out once it has rung out to about 5%), are mono 44.1 kHz WAVs in
     `assets/`, made with `scripts/crop-sound.mjs` (Electron decodes any
     format, trims the quiet, normalises and fades; `--from/--to/--fade` to
     choose). They are bundled inline as data URLs and decoded with Web
     Audio, so they need no fetch and no change to the content security
     policy, and play at the sound volume like the synthesised ones. The
     first baton crop cut its last tap's decay short; it now ends after the
     tail has reached the noise floor.
218. **No oboe tuning A** (from 203): it was too long and too loud for a
     notification. A sound that is chosen but no longer exists falls back to
     the default for its kind.
219. **Attachments and artifacts.** A message can carry files: the 📎 button,
     a drop on the message box, or a paste (a screenshot). They are copied
     into the feature's `.context/attachments/<when>/` at once (so the agent
     can read them wherever they came from, and they move to the archive with
     the feature), and their paths go after the message under "[Attached
     files: read them]"; the chat shows them as chips that open the file.
     Keeping them in the text leaves the queue, the agents and the
     transcripts as they were. **Artifacts** are what the agents make that is
     not code to check in (reports, analyses, diagrams, exports,
     screenshots): they are told to put them in the feature's `artifacts/`,
     and the feature's Artifacts tab lists them newest first and shows
     markdown rendered, images and text, and opens anything else in its app.
     Reading is confined to `artifacts/`; opening a file is allowed only
     inside a live feature's folder.
220. **Features can be linked to others for context.** A feature keeps links
     (by id, so a link survives the other being archived) to live or
     archived features, set with "🔗 link" in its header (a search over
     both) and shown as chips that open them. Chats started in it are told
     where each linked feature is now and what to read there (brief, plan,
     log, briefs, artifacts; an archived one's chats/*.md), may read those
     folders (Claude's and Copilot's additional directories), and have a
     LinkedFeatureChats tool for a live one's chats, which are not in its
     folder. Linking is noted in the log, so chats already running learn of
     it. The agents are told not to change linked features' files.
221. **The repertoire is a search, not a list.** The sidebar's "Repertoire
     (n)" opens a page that finds archived features by name or title, by when
     they were archived (from/to, or the last 7 days, 30 days, this year)
     and by a repo they included, newest first, each with its repos and
     date; a click opens it as before. The search is kept while the app runs,
     so coming back from a feature finds it as it was.
222. **Revisions: a PR revised by itself, until good enough or N times.**
     Each repo may allow it in Configure ("revise by itself": Copilot's
     comments, failing CI); a feature with such a repo shows "revise ≤ N×"
     in its header (default 3, "no revising" turns it off). Every 90 s, for
     each such repo with an open PR (core/revise.ts decides, pure and
     tested): failing CI on a commit not handed over yet goes to the repo's
     chat (the "fix CI" message), first; otherwise a Copilot review not
     handled yet with comments nobody has answered (not outdated, no reply)
     goes to it as `/copilot-review <PR>` when Claude has that skill, else
     spelled out (fix what is right, reply on each thread). Once that chat
     has pushed, Copilot is asked to review again; its next review starts
     the next revision, until no comment is left unanswered. Never while the
     repo's chat works or waits for the user, never twice for one review or
     commit, at most N per repo for each of the two; when they run out it is
     said once (log, notification) and left to the user. Raising N carries
     on. Each round is in the feature's log and a quiet notification.
     "Revise", not "rehearse": it is what an editor asks for.
223. **A secret the app cannot read is said, and fixed, in Configure →
     System.** Secrets are sealed with a keychain key per app, so a token
     in a config copied from Caboose cannot be read by Superconductor
     (safeStorage: "Error while decrypting the ciphertext…"). That error
     is now "the saved Jira API token cannot be read here … paste it
     again". The window is told which tokens are unreadable (never the
     tokens): the System tab gets a ⚠, its new "Saved secrets" section
     lists each Jira token (general and ensembles') with its state and a
     field to paste it again (sealed and tested at once) or remove it, and
     Prerequisites now checks each Jira that is set up, linking to the tab
     where it is configured. The token fields in Features & Jira and the
     new-feature dialog say so too. Tokens are not migrated from Caboose's
     key: that would mean reading another app's keychain entry.
224. **Behind the base is its own finding, not a change.** A branch with no
     commits of its own that fell behind origin/master showed master's new
     commits as its changes: the "merged with a merge commit" lookup took
     someone's "Merge branch 'master' into theirs" for the merge that
     brought this branch in. Only merges on the base's own line (first
     parents) count now. Being behind is shown on its own, as "↓ N behind
     master" on the repo's row and tab, with the ways to catch up, the
     recommended one first (also the repo's main button when nothing else
     is due): no commits of its own, fast-forward; not pushed, rebase onto
     it; pushed, merge it in (rebase is offered too, confirmed first, then
     pushed with --force-with-lease). Uncommitted work is stashed and put
     back; a rebase or merge that conflicts is undone, names the files and
     offers to hand it to the agent. Each is noted in the feature's log.
225. **A feature with a Jira task is known by it in the sidebar.** The song
     name is a mnemonic for the time before there is a task. Once a task is
     linked (at creation, later, or created), the sidebar row reads
     "SHOP-8261 Retry cart lock…": the key, then its summary without its own
     key or [tags] in front, cut off where it no longer fits; the song moves
     to the small second line ("♪ Autumn Leaves", plus the title if it says
     something else); hovering shows the whole summary. The key and summary
     are kept in the feature's state (jira.txt stays the source of the link),
     so the sidebar needs no Jira call: set when the task is linked, and kept
     current by each overview (a summary renamed in Jira follows; an
     overview that cannot reach Jira keeps the one known). The header, the
     timeline and the folder keep the song name.
226. **A repo can take over an existing branch or PR instead of a new
     branch.** Adding a repo (the new-feature dialog's repo chips, the "+"
     dialog, the Repos tab) has "⎇ new from master ▾": a search over the
     repo's local and origin branches and its open PRs (by name, number, URL
     or words in the title). Taking over is a true takeover, the same for
     every origin: the branch keeps its name (never renamed for Jira, no
     subtask created), and someone else's PR is worked on in place, so
     pushes land in their PR (the log tells the agents to keep its history).
     There is no Caboose import: what matters is that a worktree for the
     branch already exists on this machine, and then that worktree is moved
     into the feature (git worktree move), with its uncommitted work, local
     files and installed dependencies; no setup runs. Refused: the repo's
     main checkout (never moved; switch it first), a locked worktree, a
     branch already in a feature here. Otherwise the local branch, or
     origin's (tracked), is checked out; a fork's PR through gh pr checkout.
     A Jira key in the branch name or PR title links the feature's task if
     it has none (else it is the repo's subtask). Deleting a feature never
     deletes someone else's taken-over branch.
227. **A repo can be dropped from a feature, archived or deleted, and
     revived later.** "Drop from this feature…" in a repo's menu (not while
     its chat works or waits; its programs and terminals are stopped; the
     dialog says what uncommitted work is lost). Archive: the worktree goes,
     the branch and PR stay, and the feature keeps a record of it
     (`dropped`); it is an orphan in the repertoire's "Dropped repos" (by
     branch, feature, repo, date; a click opens its feature, live or
     archived), in the feature's Repos tab, and in the archived feature's
     page once the feature ends (archiving the feature keeps those
     branches; deleting it deletes them). Delete: the PR is closed and the
     branch deleted here and on origin, its chats with it (never a main
     branch, and someone else's taken-over PR and branch are left alone).
     Adding the repo again offers "revive <branch>" first in the branch
     picker, chosen unless you pick otherwise (a new branch, or any other):
     the branch comes back as it was (same base, same takeover record) in a
     fresh worktree, set up as usual; the Repos tab has Revive too. Repo
     chats of an archived drop stay with the feature and come back with it.
228. **A taken-over branch is named as on origin.** Caboose pushed branches
     under the Jira key's name (caboose/stanghelle locally,
     fix/SHOP-7937-… on origin and in its PR). Taken over like that, the
     names disagree: a plain `git push` refuses, and the agent saw "a
     mismatch". Taking over now renames the local branch to the one it
     tracks on origin (if that name is free here); repos taken over before
     are renamed at start, noted in the log. This refines 226's "never
     renamed": never away from origin's name. Merging the base in from the
     "behind" chip now logs that pushing that merge is right (GitHub's
     "Update branch"; the PR's diff is unchanged), so an agent does not
     hold the push for "unrelated commits" or cherry-pick around it.
229. **"Ensemble" is now "orchestra"**, everywhere it is shown (the
     Orchestras tab, "the northwind orchestra", messages); in code and config it
     is still `line`. Earlier decisions say ensemble. Configure →
     Repositories has a filter (name, friendly name, path or orchestra;
     Escape clears it) and each orchestra's group collapses and expands
     (Collapse all / Expand all; remembered); a filter shows every match,
     collapsed or not, with "n of m" per orchestra.
230. **Names spread around the favourite year, not from it alone.** Picking
     the nearest years until there were five choices gave songs from that
     very year almost every time (most years have dozens). Now every free
     song can be picked, weighted by a bell curve around the favourite year
     (SPREAD_YEARS = 6: about two in three within 6 years, nearly all within
     12), so names come from around then, likelier the nearer; years with
     more songs come up more. Without a favourite year: any song, evenly.
231. **Jira issue types are chosen by name, never by guessing a special
     one.** Subtasks took the first sub-task type the project listed; one
     project lists "Design Sub-Task" first, so every per-repo subtask (SHOP-8285…8366)
     landed on the design team's board. Now a subtask is the plain type
     ("Sub-task", "Subtask", "Underoppgave"…), else the one ordinary
     sub-task type; a task is Task, else Story, else an ordinary type. A
     type whose name says it is another kind of work (design, UX, bug, test,
     QA, review, spike, support, epic…) is never picked: when only such
     types exist, nothing is created and the error says which types there
     are.
232. **"↺ Same setup as last" in the new-feature dialog** picks again what
     the last feature created here was started with: the concertmaster's
     agent, size, profile, orchestra and repos (those that still exist and
     fit). Not its text, Jira task or taken-over branches: those belong to
     that feature. Kept per machine (localStorage), saved when a feature is
     created; hovering says what it would pick, and it greys out once
     everything already matches.
233. **Local LLM sources are agents of their own, run by Claude Code.**
     Configure → Agents → Local LLMs lists servers (name, OpenAI-style base
     URL, optional API key sealed like the Jira token, default model); each
     is an agent "local:<id>" beside Claude Code and GitHub Copilot: in the
     main-agent choice, New feature, a chat's "+", the add-repo dialog and
     the profiles. A chat on one is Claude Code with ANTHROPIC_BASE_URL at
     the server (Ollama speaks Anthropic's Messages API from 0.14) and the
     chosen model for every model Claude Code would use (main, background,
     subagents), so it gets the same tools, MCP tools, permissions and chat
     UI; never the user's Anthropic key, no Claude-only options (effort,
     adaptive thinking). Models come from the server's /v1/models (":cloud"
     ones grouped apart); Test says how many and whether the Messages API
     answers. Whether a model calls tools properly is the model's: on one
     server gpt-oss, glm-4.7-flash and qwen3.6 did; qwen3-coder wrote its
     calls as text. Sources live only in the gitignored
     superconductor.local.json (the example has a placeholder).
234. **PR instructions: a default and each orchestra's own, in one place,
     told to every chat.** Configure → Agents → Pull requests shows the
     default and, per orchestra, "As the default" or "Its own" (starting
     from a copy of the default); the Orchestras tab edits the same setting.
     They used to reach the agent only through the Create PR buttons; now
     every chat's instructions (Claude, Copilot, local) carry the feature's
     orchestra's own, else the default, so a PR an agent opens by itself is
     written the same way.
235. **"custom": a feature's own models instead of a profile.** New
     feature's Profile row has "custom" after the profiles: pick the
     concertmaster's and repo chats' model (and effort; none for a local
     model) for the agent chosen above. Kept on the feature
     (`customModels`, per agent); its new chats start on them (a repo's own
     model, chosen when it was added, still wins for that repo). Custom and
     a profile exclude each other: the header's profile chip shows "custom"
     with "edit" (a dialog per agent), and picking a profile there drops
     the custom models. A custom choice naming no model is no choice.
     "Same setup as last" carries custom models too.
236. **Orchestras are configured in their own tab each.** Configure →
     Orchestras is always there and has a tab per orchestra and a "+" tab
     (a name; the orchestra is kept once it has a repo or a setting of its
     own). Each tab has the orchestra's repos (× takes one out, "+ Add
     repo" moves one in) and its settings; its PR instructions are "As the
     default" (shown) or "Its own" (starting from a copy). Agents → Pull
     requests keeps only the default, says which orchestras have their own
     and links there. Replaces the per-orchestra rows of 234.
237. **Remote access: a small web page served by the running app.**
     Configure → System → Remote access (off by default) serves a
     phone-first page from the main process: chats that need you, working
     and by feature; a chat's conversation (tools as one line each, bold
     and code shown); answering questions and permission requests; sending
     (queued while it works); stopping. It updates live (server-sent
     events, at most every 400 ms). Whoever gets in can drive the agents,
     which run commands on this machine, so: it listens on one address,
     Tailscale's by default (encrypted, reachable away from home) or the
     local network (plain HTTP, said so); a device gets in only by pairing
     with a one-time 6-digit code shown in the app (5 minutes, 5 tries),
     which gives it a random token kept as an HttpOnly, SameSite=Strict
     cookie, of which only the sha256 is stored, in the data folder (never
     the config); devices are listed and can be revoked; every change needs
     a custom header (no cross-site form can send it); the page is built
     with textContent only, under a strict CSP. No push notifications (they
     need HTTPS and a service worker): the page's title counts the chats
     that need you.
238. **Remote access has a switch in the sidebar.** Beside Configure: 📡
     with a dot (grey off, green on with the number of pages open, red when
     it cannot run, e.g. the port is taken or Tailscale is not up). A click
     opens a panel: the switch, the address (copy), how it is reached and
     how many devices are paired, "Pair a device" with the code, and
     Settings…. The switch (and Configure's) saves at once; Configure's Save
     keeps the stored on/off, so an older form cannot undo it. Where it
     listens (Tailscale or local network, port) still applies on Save.
239. **A QR code connects (and pairs) a phone.** The sidebar's remote panel
     and Configure show a QR code of the page's address; "Pair a device"
     turns it into the address with the one-time code in its #fragment
     (browsers never send that to a server), and the page pairs at once
     when opened from it (named after the device: iPhone, Android phone…),
     then drops the code from its address. Typing the code still works.
     QR codes are made in the app (the qrcode package), never by a web
     service, so the address does not leave the machine.
240. **Feature-level "Create PRs" and "Merge PRs".** In the feature's header:
     "Create PRs (n)" (with drafts in its menu) once every repo can create
     one: it has work and no open PR (or, as before, once every repo still
     without a PR has reported ready); it asks the concertmaster, as the
     Repos tab's button does. "✓ Merge PRs (n)" once every repo still to
     merge has an open PR GitHub would merge now (CLEAN or HAS_HOOKS: checks
     and reviews done, no conflicts, not a draft); merged repos and repos
     with nothing to do do not count, and work without a PR blocks it. It
     confirms the list (each with its repo's merge method: the last one
     used, where the repo allows it) and merges them one after the other,
     saying which did not merge. The rules are shared/github.ts's
     allCanCreatePr and allCanMerge.
241. **Wishlists, and unsupervised work on them.** A wish is an open issue
     with the orchestra's wish label (default `wish`) in a repo's own
     GitHub issues; Wishlist (sidebar) lists them per orchestra and adds
     them. An orchestra with Unsupervised on picks the oldest new wishes,
     within its limit and each repo's, and works each in a feature of its
     own (a sketch on that repo, so it archives itself once merged), every
     step a chat in it: Triage (its own agent/model) reads the issue and
     the code and gives a verdict through TriageVerdict (a plan, or
     questions); the feature's chat implements, builds, tests and commits;
     a fresh Verify N chat (its own agent/model, which has not seen the
     implementer's) reads the diff, builds, tests and gives a verdict
     through VerificationVerdict; fixes go back to the same implementer, up
     to maxRounds; then the implementer opens the PR (the orchestra's PR
     instructions, "Closes #N"), the revisions answer Copilot and fix CI
     (on for wish features whatever the repo says), and it is merged once
     GitHub says CLEAN, CI has run and passed, Copilot is done and 15 s
     have passed. Code decides every step (core/supervisor.ts, tested with
     fakes); agents only report verdicts. Where a wish stands is an sc:*
     label on its issue, what was decided its comments. Anything it cannot
     decide (questions, the agent asking, a cap: rounds, hours, revisions;
     no CI in 10 minutes, as nothing would prove it builds) is said on the
     issue with sc:needs-human and the feature paused; removing the label
     resumes it from triage, in the same feature. 🔁 in the sidebar lists
     the wishes in flight and needing you, with Stop all (off everywhere,
     every wish paused). The on/off switch saves at once. Jira as a source
     comes later; Spec Kit's stages (clarify, plan, analyze) are what
     triage and verification do, without depending on it.
242. **Unsupervised merging, fixed: a light PR lookup, time limits, waits
     shown, and repos without CI on PRs.** The first real run (a
     wish in a repo without CI) stopped at the PR: the supervisor asked for the
     whole feature status (fetches, tags, running scripts) and never saw PR
     #12, without saying anything. It now asks GitHub for just the PR; every
     step has a 2-minute limit (a hung call no longer stalls every wish);
     what a wish waits for is kept in words and shown in 🔁 ("PR #12:
     checks running", or trouble in red, logged once). And merging without
     CI: that repo runs no CI on PRs, so "merge once CI passes"
     would never merge. Now, when no check starts within 2 minutes, the
     verifier's own build and test run is the proof: the PR is merged only
     if its head is exactly the commit the verifier approved (kept when it
     approves); anything changed after verification goes to the user.
243. **Wish runs survive a restart.** The store reloads the state field by
     field, and the new `wishRuns` (and `releaseNews`) were not among them:
     a restart forgot every wish in flight, and once its sc:needs-human
     label was removed, the wish would have looked new and started over in
     a second feature. They are kept now (tested), and at start every
     feature working a wish without a run gets its run back, paused for the
     user, in the same feature. A paused wish whose PR the user merged, or
     whose issue was closed, is marked done instead of needing them.
244. **Who triages and verifies: per orchestra, per repo, per wish.** A repo
     can name its own triage and verifier agent (and model) in its row of
     Configure → Orchestras → Unsupervised (`RepoEntry.wishes.triage` /
     `.verifier`), and a wish can name its own when it is added (Add a wish,
     the remote page). Each role on its own: the wish's, else the repo's,
     else the orchestra's, else Claude (`agentsFor` in supervisor.ts). A
     wish's pick is kept on its issue, as a hidden HTML comment at the end
     of the body (`<!-- superconductor:agents {...} -->`), like everything
     else about a wish: it survives restarts, is the same on any machine,
     and needs no store of its own. It is taken out of the body wherever the
     body is read (`Wishes.list` / `view`), so no agent sees it; a missing or
     malformed marker means no pick. The implementer stays the feature's
     main chat.
245. **A wish's PR that conflicts with its base is resolved, not waited on.**
     Parallel wishes in one repo touch the same files; once one merges, the
     next PR conflicts, and the revisions (Copilot, CI) never resolve
     conflicts, so it waited for the hours cap. Now the supervisor asks the
     implementer to merge the base in and resolve them (both sides keeping
     their intent), build, test and commit; that is verified again like
     any change (the verifier told to look at the resolution above all);
     then the implementer pushes to the PR already open, and merging
     carries on (the CI and 15 s windows count from that push). At most 3
     resolutions, then the user.

246. **Radio station: instances on one Tailscale network find each other by a
     typed name, and prove they know it.** Configure → System → Radio station
     (off by default): the name is normalized (trimmed, NFKC, lower case,
     single spaces), a hint warns under 12 characters but never refuses, and
     it is kept encrypted in the local config (as the Jira token is), never
     shown back and never sent. Peers: `tailscale status --json` (the online
     machines with a Tailscale IPv4 address), plus addresses typed in (a name
     or IP, optional port); each is probed on its remote port every 10 s (the
     tailnet list every minute). Protocol: SPAKE2 (RFC 9382's construction) on
     P-256 with SHA-256, the fixed points M and N of RFC 9382 (checked against
     pake-js's copies), the password scalars from scrypt (N=2^15, r=8, p=1) of
     the normalized name. No maintained, audited SPAKE2 package for Node was
     found (spake2 is from 2022 and says it is unaudited; @cipherman/pake-js is
     pre-1.0 and says not to deploy unaudited; @serenity-kit/opaque is an
     asymmetric OPAQUE that needs registration), so the protocol code is ours on
     the audited @noble/curves (Andreas chose this over the HMAC fallback). The
     RFC's test vectors are not checked; the tests cover agreement, a wrong or
     missing name, tampering, and replay. Handshake: the caller's probe
     (hello: its point in, a point out, the same shape with or without a
     station, so it reveals nothing about either); then a mutual MAC
     confirmation (confirm); then AES-256-GCM per direction, the sequence
     number in the authenticated data, replays refused; idle sessions end after
     30 min. Only reads cross the channel (the overview, a chat's view). Failed
     confirmations per caller: three free, then a wait of 5 s doubling up to 30
     min, forgotten after an hour, shown under Failed attempts; a caller's own
     failed dials back off the same way. It listens on Remote access's server, so
     Remote access must be on. Linux: all of it is pure JS and node:crypto (no
     native module); the name uses the OS keychain where there is one, and is
     plain text in the local config where there is none (as other secrets are);
     Tailscale is found on PATH, in Program Files on Windows, in the app bundle on
     macOS. Peers' ports default to this instance's remote port.

247. **Stage 2: the top-left switcher makes a peer the window's instance.**
     Selecting a peer (radio:select) routes the window's calls to it: each
     IPC channel is registered through `handle()`, so a peer's call runs the
     same handler there, and the window's invokes go to the selected peer
     instead (main routes them; the radio's own channels and the remote-access
     switch stay here). Its state and chat events come back as remote:state
     and remote:chat, and preload shows only the events of the side that is
     selected. Calls a peer may not make (src/shared/remote-api.ts): terminals
     (term:*), shell, local pickers, artifacts:open, app update, run:browse,
     azure login, agents:logins, and the radio and remote-access controls. Events:
     each instance keeps its last 500 (chat events, state changes) with sequence
     numbers; a peer follows with a long-poll (15 s) and a cursor, and reloads
     when the cursor is too old or the peer restarted. The channel's replay
     check accepts a window of 64 sequence numbers, since overlapping calls can
     arrive out of order (a repeat is still refused). Version: REMOTE_API_VERSION
     2 in the overview; a peer with another version is "update needed" and is
     not called. Not yet: the native features (stage 3) and read-only mode; the
     phone page is unchanged.

248. **Stage 3: what stays on the window that asks, and station rotation.**
     While a peer is shown, these do not go to it (they say so when tried; the
     banner lists them): terminals (term:*, and this window's terminal events
     are hidden), previews and run-browse, file and folder pickers, opening
     files, folders or apps here, the app's update, Azure login and agent logins.
     Opening a link (shell:openUrl: PR, issue and Jira pages) always happens
     on the window that clicked it, and a peer may not ask this instance to
     open one. The peer's features, chats, agents, runs and config are its own
     and go to it. No view-only mode (not wanted). Rotation: changing the radio
     (the name, or switching it off or on) ends every open channel and pending
     handshake at once (RadioGate.forget), the caller drops its links, and the
     window goes back to this instance; a peer must handshake again with the
     new name, and the old name stops working immediately, with no grace period.
249. **The radio after review: the seams.**
     - A reloaded window starts on this instance, and so does the routing (it
       went on sending calls to the peer while showing "this instance").
     - Attachments over the radio: a file picked or dropped here is read here and
       sent as its bytes (a path on this machine means nothing on the peer; at
       most 25 MB a file); picking files runs here. Bytes cross the channel as
       `{ $bytes: base64 }` both ways (JSON had turned a pasted screenshot into
       an object the peer could not write). A call may be up to 64 MB, but only
       from an open session: the answerer checks the session (a header) before
       it reads the body; the handshake steps are capped at 16 KB.
     - The radio is saved only by its own controls: Configure's Save keeps it as
       stored (an older form had put back the name and switch it held), and the
       window's config view leaves it out (it had carried the sealed name).
     - The name is sealed like the Jira token (`{ enc }` with the OS keychain,
       `{ plain }` where there is none); it had been encrypted directly, which
       throws where there is no keychain. A name sealed with another keychain is
       shown as unreadable: type it again.
     - Handshakes: an unknown or expired one is refused without counting as a
       guess (no name was tried), and pending ones are capped per caller (4) and
       in all (256), so one caller's flood of probes cannot push out another's
       handshake and get it rate-limited. Channels: at most 4 per caller, 64 in all.
     - Who is connected: after the handshake a caller says its name (sealed);
       Configure lists the peers with an open channel to this instance, and the
       switcher shows 👁 n while any is viewing it (following its events or
       calling a channel in the last minute; the heartbeat does not count).
     - Failed attempts: one line per caller with a count, first and last
       (instances on another station retry now and then; this keeps them to one
       line each).
     - Events: a new follower, a cursor older than the buffer, or one from
       before a restart gets the current cursor and a reset at once (a new
       follower used to get up to 500 old events, which showed user messages
       twice; a restart waited 15 s); on a reset, open chats load their
       transcript again.
     - A call the peer refuses because the session ended there (rotation, idle,
       restart) did not run: it is sent once more over a new handshake. A
       network error is not retried (the call may have run).
     - Configure while a peer is shown: its own Remote access, radio and updates
       are not offered (the form is the peer's; changing its port from here
       could cut the link); the form loads again when the instance changes.
     - DECISIONS 246, corrected: SPAKE2 already makes a recorded handshake
       useless for offline guessing; scrypt is a second layer.
250. **The radio, run for real: two instances on one machine.** Two
     Superconductors (throwaway data and config, the LAN address, ports 45001
     and 45002, linked by hand) found each other and handshook in Electron's
     own Node; one showed the other (its config, its state, a folder made there
     appearing live), the peer saw it as viewing, a reload went back to this
     instance, terminals were refused, attachments crossed as bytes. What the run
     found and fixed:
     - The app did not start since stage 2: `handle()` is hoisted but the map it
       fills was declared further down; the registry now comes before the first
       registration. (Typecheck cannot see this; only a run does.)
     - A peer that changes its station (or turns radio off, updates, refuses, or
       is gone for three polls) while shown: the window went on showing it, every
       call failing. Now following ends, the window goes back to this instance,
       and says why (remote:lost), naming the peer as it was known.
     - The switcher's list was cut off by the sidebar; only live peers can be
       picked (the others are listed, greyed, with why), each with its address
       (two instances on one machine share a label).
     - A file that cannot be read for a peer comes back as the attach's own
       result (the chat shows it), not a thrown error the chat did not catch.
     - Configure says whose setup it shows; the switcher's error has Electron's
       "Error invoking remote method" prefix dropped.
251. **Updating Superconductor from a remote: a phone, or a peer on the radio.**
     The count is the desktop's, in one place (`shared/update.ts`): commits the
     checkout has that the running app does not, plus upstream's when the
     checkout can fast-forward (no uncommitted changes, no local commits); when
     it cannot, the phone says so ("update it by hand"). One update runner in
     the main process serves all three: one update at a time (a second start
     joins it), its state and last 200 log lines kept, the log sent to this
     window and to the peers following this instance, and the restart a moment
     after the build, so the answers get out first.
     - The window's "New version" button, while a peer is shown, is the peer's:
       its count, and its update (app:updateStart there, then app:updateStatus
       every 2 s), with the peer's log in this window; the window stays on the
       peer through its restart (following tolerates the gap, up to 20 min) and
       checks its version again when it is back. A peer may start and follow an
       update, never call the window's own blocking one.
     - The phone page shows "⬆ New version (n)" with the commits and "Update &
       restart" (a paired device, the custom header, a confirmation), follows
       the update, waits for the app to come back, then reloads. It asks GitHub
       when it opens and every 10 minutes, at most once a minute between pages.
     - Who may: whoever may already drive the agents (a paired device, a peer on
       the station). An update only fast-forwards the checkout's own upstream;
       it runs that code, as the desktop button does.
     Checked for real with two instances: A updated B over the radio (B's log in
     A, B restarted, A stayed on B), and a client paired like a phone updated A
     (refused without the header; back in 4 s, still paired).
252. **The pager: an instance on the radio says when it waits for you.** Asked
     for by Andreas, so a phone (the family app's module) can notify him when an
     instance on his station has a question. Configure → System → Radio station
     → Pager address (empty: off; https, or http to this machine only). While
     the radio is on with a name, the instance POSTs `{ v: 1, token, instance:
     { id, label, url }, waiting: [{ chat, feature, title, ask }] }` to it: on
     start, about 2 s after the waiting set changes (an unchanged list is not
     sent again), and every 10 min as a heartbeat (core/pager.ts). The token is
     `base64url(scrypt(normalized name, "superconductor pager v1", N=2^15,
     r=8, p=1, 32 bytes))`, so every instance on a station sends the same one
     and the receiver can register the station without ever seeing the name
     (it keeps only the token's sha256, derived from the name in its own
     client). Andreas chose this over a random key pasted into each instance,
     knowing that a leaked token lets someone guess a short name offline (at
     scrypt's cost): DECISIONS 246's "never sent" still holds for the name, not
     for this one-way token. The salt differs from the handshake's, so the token
     says nothing about the SPAKE2 scalars. What is sent: the instance's label,
     its remote page address, and per waiting chat its feature, title and
     question text (at most 50, 500 characters each); nothing can be answered
     through the pager: answering stays on the phone page (Tailscale, a paired
     device). The page opens a chat straight from `#chat=<id>` (the
     notification's link). The instance id is random, kept in the data folder.
     Linux: plain fetch and node:crypto, nothing native.
253. **Several instances on one wishlist: claims on the issue, takeover, and tags.**
     Superconductors on different machines working the same repos' wishes
     could start the same wish (list → label is not atomic), nothing said
     which machine had one, a machine switched off left its wishes in
     flight for ever, and a wish whose `sc:needs-human` the user removed
     looked new to every other instance. Now, like everything else about a
     wish, who works it is on its issue (shared/claims.ts), with no
     dependency on the radio or Tailscale:
     - **Claim**: before it starts a wish, an instance comments a claim (a
       line for people and a hidden `<!-- superconductor:claim {by, at,
       beat, over?} -->`) and labels it `sc:by:<name>`. The marker is the
       truth, the label follows it. The first claim holds the wish; a later
       one only if it takes it over from the holder then (`over`). After
       claiming it reads the comments again: another instance's earlier
       claim wins, and the loser deletes its own and makes no feature. Claim
       comments are not shown to agents (`Wishes.view`).
     - **Alive**: the holder edits `beat` every 5 minutes (edits notify no
       one), and checks every tick that its claim still holds before any
       step. One that lost it (taken over, or its claim deleted by hand)
       stops its chats and pauses its feature, which is kept
       (`WishRun.handedOff`); nothing is pushed or merged from it after.
     - **Takeover**: a holder quiet for longer than *Take over after*
       (Configure → System → This instance; default 120 min, so a laptop
       asleep for a while keeps its wishes) may be taken over by an instance
       that can do the wish, never while it waits for a person
       (`sc:needs-human`). By hand: Take over in the Wishlist, whoever holds
       it, outside the orchestra's limits. The taker starts in a feature of
       its own from triage, told to look for the old holder's branch or PR
       and build on it or replace it (Andreas chose this over continuing the
       old branch: the taker never verified that work). Let go (Wishlist, 🔁)
       hands a wish back: claim and stage labels removed, new again for the
       others; this instance does not take it again by itself.
     - **Tags**: `sc:on:<tag>` labels on a wish (Add a wish: Needs), and a
       repo's own default (`RepoEntry.wishes.on`, Orchestras → Unsupervised:
       e.g. an iOS app needs `mac`). An instance takes a wish, by itself or by
       hand, only if it has every tag. Its tags: its OS (`mac`, `windows`,
       `linux`) always, plus those set under This instance; its name
       defaults to the host's, cleaned as labels carry it.
     - Runs from before this claim their wish on the first tick (or stop, if
       another instance holds it). Wishes in flight from older versions
       (a stage label, no claim) are never taken by themselves; by hand only.
     - **Triage can name tags**: TriageVerdict takes `needs` (it is told this
       machine's tags, and to name them only when the work truly cannot be
       built and tested elsewhere, e.g. a Mac for an iOS app). They go on the
       issue as `sc:on:*`; an instance that lacks one backs off: a comment
       says why, with triage's plan (or its questions) for whoever takes it,
       its claim and `sc:by:*` go, and the wish is new again (or
       `sc:needs-human` with the questions: once answered, an instance with
       the tags takes it). It keeps its feature, paused, and never takes the
       wish again by itself.
     - Fixed with it: a run that had been handed off while it waited for the
       user was resumed by its old instance when the label was removed.
     - **The phone page** has the same: Needs on + Wish (tags cleaned as
       labels carry them, at most 10), and a Wishlist (from the home page)
       with who holds each wish, how long a holder has been quiet, what it
       needs, and Take / Take over / Let go (`/api/wishes/list`, `/take`,
       `/release`; the custom header, as every change).
     Clocks: `beat` is the holder's clock, compared with the reader's; skew
     of minutes against a 2-hour threshold does not matter.
254. **Several instances alert one phone: no app change.** Wish #16 asked for a
     "multi-connection" iOS app so the Mac alerts as well as the Windows
     instance. Read against the receiver (`sc-pager`, migration
     `app_sc_pager`) and the family app's 📡 module, nothing is missing: the
     token comes from the station name, so every instance on a station sends
     the same one; `app_sc_instances` is unique on `(channel_id, instance_id)`
     and the function diffs `waiting` per instance, so a Mac report neither
     overwrites the Windows row nor hides its questions; each new `(chat, ask)`
     pushes `<instance label>: <feature>` with `thread-id sc-<instance id>`; the
     app lists every instance of every channel and opens
     `<that instance's url>#chat=<id>`. What decides whether the Mac alerts is
     set-up: the same station name (a different one answers 401, which
     Configure shows as "does not know this station"; then register it as a
     second channel on the web, where set-up is, because CryptoKit has no
     scrypt), radio on, a pager address, and the phone paired once with the
     Mac's own phone page (pairing is per origin). An instance without
     `remote.url` is listed but its questions cannot be opened. Not added: a
     `sc-pager` test that two instances give independent `newWaiting` results;
     `newWaiting` is a pure diff, the independence is the key in the receiver,
     so the test would not show it. Checked by reading only; the phone steps
     are the user's.
255. **A wish that waits for you is answered from the phone.** Asked for by
     Andreas. A wish paused at `needs-human` keeps triage's questions on its run
     (`WishRun.questions`, cleared when it carries on); the remote page lists
     such wishes under Needs you, under their feature, and atop their chats.
     Opening one shows each question with its own answer field (what else it
     needs, when it did not come from triage), what was written on the issue
     since it asked, and **Fully answered** (on by default). Sending posts one
     comment on the issue (each answered question quoted, its answer under it;
     blank ones left out); fully answered also removes `sc:needs-human` and
     carries on from triage at once (`Supervisor.answer`; at the next tick if
     one is under way, and once switched on if Unsupervised is off), as if the
     label had been removed on GitHub. Not fully answered: the comment only,
     and it keeps waiting. The API needs `fullyAnswered: true` said outright
     (anything else is "not fully"), so a malformed call never resumes a wish.
     The comment is posted with the machine's own `gh` login, like every
     other comment Superconductor makes. Only wishes this instance holds
     (253) are listed and answered: one handed to another instance is
     answered there, or on GitHub. The phone's Wishlist has Answer on them.

256. **The phone has the desktop's Show filter.** Asked for by Andreas (wish
     #19: "let me filter agent responses same as in proper app"). The remote
     page's chat view has the same **Show:** button as the desktop with Progress
     notes, Thinking, Tool calls, Answers only and Everything, and the same
     meaning: your messages, each finished turn's answer and anything that needs
     you always show; a finished turn's other steps collapse into one
     "··· 4 tool calls, 2 notes and 1 thought hidden" line, which opens that
     turn when tapped; a running turn hides them without a line. The filter runs
     on the server with the shared `visibleItems` (`GET /api/chats/:id` takes
     `notes`, `thinking`, `tools` as `0`/`1` and `open` as comma-separated turn
     keys, all capped; a missing parameter shows that kind, so no parameters
     gives everything), so it comes before the page keeps the last 80 items and
     hidden steps do not push answers out. The choice is one setting for all
     chats, kept per phone in `localStorage` (`superconductor-chat-show`) and
     not shared with the desktop's; the default is everything. Opened turns are
     only remembered until the page is reloaded.

257. **Autopilot: a feature's PRs taken to merge as if it were a wish.** Beside
     the header's Create PRs, ✈ Autopilot (only when every repo in the feature
     allows it: `RepoEntry.autopilot`, else its orchestra's
     `LineSettings.autopilot`; `shared/autopilot.ts`) sends the same request
     to the feature's chat and sets `Feature.autopilot`. From then on the
     revision runner (every 90 s) also runs `core/autopilot.ts`, which only
     decides; `index.ts` carries it out:
     - Revisions run whatever the repos say (as for wishes), and also hand
       over **others'** unanswered review threads, each thread once
       (`RevisionState.reviewed`), counted as their own rounds (`reviews`).
     - A PR conflicting with or behind its base: its repo's chat merges the
       base in, resolves, builds, tests, pushes; at most 3 tries. A draft is
       marked ready (`gh pr ready`). Changes requested in a review's own text:
       handed over once per set of reviewers, then it waits for them.
     - **Merged together** once every PR is cleared and no chat in the
       feature is working, like the Merge PRs button: PRs in several repos
       often depend on each other. Cleared: open, no conflicts, CI run and
       passed (no checks: 2 minutes for CI to start, then it counts as a repo
       without CI, as the manual button does), Copilot done, no unanswered
       thread, no changes requested, GitHub CLEAN/HAS_HOOKS. Always looked at
       afresh (not the 60 s PR cache) just before merging.
     - It **hands control back** (autopilot off, logged, notified) only when
       it cannot go on: a chat asks a question or permission, revisions or
       conflict tries run out, a PR was closed, the PRs never came after
       asking twice, a merge failed. Waiting on people (a reviewer, a
       required approval) is waiting, not stopping.
     - Shown as a blinking ✈️ by the feature in the sidebar and a bar in its
       header with what it waits for and **Manual control** (off at once).
     Not done: the phone page does not show autopilot; and it cannot be
     turned on again once the PRs exist (it hangs off Create PRs).

258. **The update installs whenever node_modules is behind package.json and
     the lock file**, not when they changed between the running commit and
     HEAD: after a pull by hand the app ran from a commit that already had a
     new dependency (`@noble/curves`), so every later update skipped
     `npm install` and the build failed until it was run by hand. A
     successful install leaves a hash of both files in
     `node_modules/.installed-from`; a missing or different hash means
     install. A failed build removes it, so the next click reinstalls before
     building. No `npm ci` or wiping node_modules: on Windows the running app
     holds Electron's and node-pty's files, so only `npm install` (which
     replaces just what changed) can run from inside it; when it still hits
     a file in use (EBUSY/EPERM) the error says to quit and run it by hand.

259. **A wish can be made from the New feature dialog: 🧞 wish is picked like a
     size**, but it is not a `FeatureSize` (nothing is created as a feature):
     the dialog turns into a genie whose thought bubble is the text box
     (`GenieWish.tsx`). The first line is the wish's title, the rest its
     details (`splitWish`). Only repos whose orchestra works its wishlist
     unsupervised are offered (no "Show all repos"): a wish made here should
     get done by itself. It is added as Add a wish adds one (`createWish`),
     without needs or agents of its own; those stay in Add a wish. What is
     written carries over between a wish and a feature; an empty wish is not
     kept as a draft, so the dialog opens on a feature again.

260. **Add a wish picks the OS by logo, exclusively.** The "Runs on" row (Apple,
     Windows; `OsLogos.tsx`) writes the `mac` / `windows` tags into the same
     `needs` as the chips (so `sc:on:mac` / `sc:on:windows` labels, no backend
     change), and those two are no longer chips. It is single-select
     (`toggleOs`): a wish needs every tag it carries, so both would suit no
     machine. Clicking the picked logo clears it (any instance). linux and
     custom tags stay chips and are not touched by the logos. Inline SVG: no
     assets, no native modules, nothing OS-specific.

261. **MCP sign-in from the chat, through Claude Code's own OAuth.** A chat
     whose session reports MCP servers as `needs-auth` (system/init, and
     `mcpServerStatus()` while servers are still `pending`) shows a strip
     above the composer with a **Sign in** per server (`McpSignInStrip`).
     It calls the Query's `mcpAuthenticate(server)` (the SDK's
     `mcp_authenticate` control request; present at runtime, not yet in its
     typings, so `QueryLike` declares it optional and a missing one says to
     use /mcp). Claude Code returns the auth URL and listens for the callback
     on localhost itself, keeping the tokens: Superconductor only opens the
     page, then asks `mcpServerStatus()` until the server is signed in
     (claude.ai connectors give no callback: those are reconnected while it
     waits). Other running chats waiting on the same server reconnect it.
     ✕ hides a server for good (per window, localStorage). Claude only;
     Copilot has no such seam. Nothing OS-specific (the browser opens through
     Electron's `shell.openExternal`).

262. **Standalone chats are features of kind "chat".** A chat not (yet)
     connected to a feature is a `Feature` with `kind: "chat"`: named after a
     song (`freeName`), its folder under the new **Chats folder** setting
     (`chatsRoot`; absent: the features folder), no repos, no Jira (even where
     Jira is required), and none of Superconductor's agent tools; its agent
     gets a short prompt of its own (`standaloneInstructions`). Reusing the
     feature record keeps one chat engine, one attention bell, one archive and
     delete path (`retire`), and the remote page. The left pane has two tabs,
     Features and Chats; chats are left out of the Features tree, the Board and
     next/previous feature. Promoting drops `kind` and sets a size **in place**:
     the folder stays where it is, because an agent's session is bound to its
     working folder (Claude Code finds sessions by cwd), so the conversation
     carries on as the new feature's central chat; an idle session is ended so
     the next message resumes it with the feature's prompt and tools. Nothing
     OS-specific.

263. **Ether: remote access through a Cloudflare relay, one setting for the
     medium.** Remote access's `bind` gains a third medium beside Tailscale
     (still the default, unchanged) and the local network: `"ether"`, a
     Worker with one Durable Object per channel at
     `remote.etherUrl` (https, or http on this machine for `wrangler dev`;
     no default since 331: each user deploys their own). The relay lives in
     `ether/`. The instance keeps one outbound WebSocket to
     it (`core/ether.ts`, Node's global WebSocket), so it works where only
     outbound HTTPS is allowed (beside GlobalProtect). Callers use
     `<relay>/c/<channel>/…`. One setting covers both the phone page and the
     radio, because the radio rides on the remote server (`/api/radio/*`).
     Tailnet discovery stays on where Tailscale runs, and ether peers are
     typed in as their https address (`radio.peers` takes `{ url }`).
     The protocol uses standard primitives, arranged our own way:
     - *Self-certifying channels.* An Ed25519 key in the data folder
       (`ether-key.json`, sealed like the other secrets) gives the channel
       `base64url(SHA-256("superconductor ether v1\0" ‖ pub))[:26]`. To
       attach, the instance signs the relay's 32-byte challenge
       (`"ether-attach v1" ‖ channel ‖ nonce ‖ ts`, ±60 s). The relay stores
       nothing: only the key holder can serve a channel, and a newer valid
       attach replaces the old socket. A key that another keychain sealed
       cannot be read, so a new key (and a new address) is made.
     - *Nothing to enumerate.* Root, malformed paths, unknown and offline
       channels all get the same bare 404. A channel (~156 bits) is the
       capability to reach an instance.
     - *Limits in the relay*: per caller IP and channel, 120 requests a minute
       and 10 open at once. Bodies are capped at 64 MiB (`RADIO_CALL_MAX`),
       headers pass an allowlist both ways and `cf-*` is dropped. The caller's
       `CF-Connecting-IP` travels in the frame.
     - *Only our own relay client gets in.* On ether the server listens on
       127.0.0.1 (any free port) and refuses every request that lacks the
       client's per-process random `x-ether-secret`. The caller is then
       `x-ether-client`, so the radio's `FailureLimiter`, and a new
       per-caller limiter on wrong pairing codes (next to the code's own 5
       tries in all), count real callers and not "the relay".
     - *What the relay sees.* Radio traffic is SPAKE2 + AES-GCM end to end
       (ciphertext only). The phone page is TLS to Cloudflare's edge and
       plain inside the Worker, as for any site behind Cloudflare: accepted.
       The Worker logs nothing that passes and has invocation logs off (URLs
       hold channels). The cookie gets `Secure; Path=/c/<channel>/` on top
       of the pairing code, HttpOnly/SameSite=Strict, the custom header and
       the CSP.
     Responses stream (the page's SSE works through the relay); a response
     head must come within 30 s. The page's own requests are relative
     (`api/…`), so it works under a path prefix as well as at `/`. The test
     vector is shared with `ether/test/protocol.test.ts`.
     Nothing OS-specific: Node's crypto, http and WebSocket, and a
     dev-only `ws` package for the fake relay in `test/ether.test.ts`.

264. **The central chat is the conductor, repos are musicians; a feature in
     the left pane opens on its conductor.** In the window the feature's
     central chat was the concertmaster: it is now the **conductor** (the
     user stops being "the conductor" in the README), and the repos playing
     in a feature or an orchestra are **musicians** where the window speaks
     of them as members (New feature's picker, an orchestra's members, the
     plan, profiles' "Musicians (the repos' chats)", the feature header's
     tooltips). Where a repo is a git repo (Configure → Repositories, the
     wishlist's GitHub repos, branches and PR tables) it stays "repo".
     Clicking a feature in the left pane opens its central chat
     (`openMainChat`, the `mainChat:<id>` command) instead of whatever repo
     or tab was last open in it. New feature asks for the orchestra and
     musicians before the description.

265. **Jira concerts: a saved filter plus the values a new issue needs to match
     it.** Wish #45. An orchestra's Jira setup (`JiraConfig.concerts`, so a
     line with its own Jira has its own) lists named concerts: a filter id
     and JQL kept for reference and the "open ↗" link, and the project,
     labels and field values (`fields`, by field id as Jira takes them on
     create, e.g. the Team field `customfield_11801`) written on a new issue.
     A feature picks one (`Feature.jiraConcert`, in its header, New feature
     and the "No Jira task" dialog); `Jira.createTask` and every subtask path
     then use the concert's project and add its labels and fields, which also
     count as given for the required-field filling. Subtasks get the labels,
     but a field only when the sub-task type's create metadata lists it (Team
     is often not on the sub-task screen, and Jira refuses the whole create
     with HTTP 400 then). We do not parse the JQL to derive the values: JQL
     says what matches (`in`, `!=`, functions, team names vs ids), not what
     to write, and turning one into the other guesses wrong in exactly the
     cases that matter; the user states the values once instead.

266. **Planning: a screen of the user's open Jira tasks, with a tester field
     per Jira setup and a 5-minute check for new assignments.** Wish #51.
     Planning is a top-level screen like Board and Timeline (its icon sits
     beside theirs; clicking it again, or a feature, goes back to work), so
     no second layout is needed. It lists open issues assigned to the user
     and those naming the user as tester, per Jira setup (the general one and
     each orchestra's own) and per concert: `filter = <id>` when the concert
     has a filter id, else its JQL in brackets (ORDER BY dropped), each
     `AND … AND statusCategory != Done`; what is in no concert is "Other".
     Here the concert's filter and JQL are *used*, as queries (#45 kept them
     for reference, since they cannot say what to write; they can say what to
     read). Jira has no built-in tester, so the tester is a site's custom user
     field, named per setup (`JiraConfig.testerField`: a name, or an id
     `customfield_N` queried as `cf[N]`). `core/planning.ts` has a
     `PlanningWatch` that every 5 minutes (and whenever Planning loads) runs
     one assigned-to-me search per setup, keeps the keys seen per setup and
     site in the state (`planningSeen`), and announces keys not seen before
     (`planning:new`): the window raises an OS notification (Electron/web
     `Notification`, the same on every OS) and counts them on the icon until
     Planning is opened. The first look at a setup only takes note, so a
     restart or a new setup announces nothing; a setup that cannot be read is
     left as it was seen. A failing setup is a line in the screen's errors,
     never a failure of the whole screen.
267a. **Planning shows an issue once, filters by status and folds its
     headings.** Wish #56. The general Jira's search has no project limit, so
     on a site an orchestra's Jira shares it also found that orchestra's
     issues and listed them again under General → Other. `loadPlanning` now
     leaves an issue both found (the same url: site and key, so the same key
     on another site stays) to the orchestra (`dedupeAcrossSetups`); a
     general group that emptied goes. `assignedBy`, which the new-issue watch
     reads, keeps each setup's own, so notifications are as before. The
     screen gets a status filter (a chip per status, with its count of
     distinct issues) and headings that fold on click, each counting the
     distinct issues the filter leaves (`src/shared/planning.ts`). Both are a
     view preference of this window, so they live in `localStorage`
     (`planning.hiddenStatuses`, `planning.collapsed`), not in the state.

267b. **Planning: "Make music" on an assigned issue.** Wish #59. Each row
     under "Assigned to me" has a Make music button that opens the dialog on
     that issue (`Prefill` in `shared/prefill.ts`, `prefillDraft`): the
     description "KEY Summary", the Jira task, and the issue's orchestra and
     concert where they exist in the config. The prefill wins over the saved
     draft for this opening only: the draft is neither read nor overwritten
     until the user changes something in the dialog. The Jira description is
     not fetched (`JiraIssue` has none).

268. **Planning: issues can be marked as current.** Wish #58. A star on each
     Planning row marks an issue as current; the marked ones are also listed
     together under "Current" at the top, once each (an issue both assigned
     and tested, or in several concerts, is one). The marks are the issues'
     URLs (unique per Jira site, so two setups with the same key do not
     collide) in `planningCurrent` in the local state: per machine, not
     synced, and `Store.load` carries them over (a field it forgets is lost
     on restart). Any number can be current. A mark goes when it is removed,
     or when a load that read everything (no errors, a tester field in every
     setup) no longer finds the issue among the open ones; a Jira that failed
     may only be hiding it, so then marks stay. Rows under "Current" carry the
     same Make music button as the assigned ones (`PlanningCurrent` has the
     issue's `line` and `concert` for the prefill); the tester list has none.

269. **Wishes get their own left-pane tab.** Wish #69. When any orchestra
     works its wishlist unsupervised (a repo on an orchestra with
     `unsupervised.enabled`, its own `wishes.off` not set: `anyAutoHandled`
     in `shared/panes.ts`, the rule `wishRepoChoices` uses), the left pane
     has a third tab, Wishes, next to Music and Chats. It holds the Wishlist
     link, its tally and the add-wish "+", and the live features made from
     wishes (`f.wish`), newest first; those leave Music (`paneOf`). Opening a
     wish feature from anywhere switches to Wishes. With nothing worked
     unsupervised the tab is not there and the pane is as before (wish
     features and the Wishlist under Music); a remembered Wishes tab then
     shows Music.

270a. **A wish's conflicts count failed tries, and a BEHIND PR is brought up
     to date.** Wish #73, amending #245. `WishRun.conflicts` was a lifetime
     counter, so a busy repo (parallel wishes merging) stopped a wish after
     its third conflict even when every resolution had worked. It now counts
     consecutive failed resolutions: it goes back to 0 once the PR is seen
     open and mergeable after a push, so later conflicts from newly merged
     work get 3 fresh tries. A PR that is BEHIND its base (the repo requires
     up-to-date branches) is handled like a conflict (the implementer merges
     the base in, builds, tests, commits; verified again; pushed) instead of
     waiting for the hours cap; `needsBaseMerge` and `nextConflictCount` in
     `core/supervisor.ts` hold the rules. The implementer is told resolving
     is its job, to ask only when the right resolution depends on a product
     decision it cannot infer, and to `git merge --abort` and say why if it
     cannot finish. The user is involved after 3 consecutive failures (the
     issue comment names the base branch and what to do) or when the
     implementer asks.

271a. **Standalone chats get only Chat, Artifacts and Attachments tabs.** Wish
     #63. A standalone chat has no repos and no feature files (brief, plan,
     to-dos, log), so Plan, To do, Run, Musicians and Activity would always be
     empty there; it gets the two tabs that work on its folder alone.
     Artifacts is the feature's own view of `artifacts/`; Attachments lists
     `.context/attachments/<upload>/` (`listAttachments`, newest upload first,
     its time read from the folder's name, since a copied file can keep an
     older mtime) and opens a file the way a message's 📎 chips do. The chat
     stays mounted while another tab is open, as in a feature, so a draft and
     the scroll position survive. Features keep their tabs as they were.

272a. **A wish paused by a chat says which chat asks, and what, in full.**
     Wish #74. When one of a wish's chats (triage, the implementer, the
     verifier) stops on a permission request or a question, the supervisor
     pauses the wish with the request described by `describeAsk`
     (`shared/asks.ts`): for Bash the command in a code block (and its
     description), for file tools the file, else the input as short JSON,
     the reason when given; input cut at about 500 characters. The chat is
     named by role and title (`The implementer (chat "web · Main") asks to
     run Bash:`). That text is the `ASKED_NEEDS_YOU` comment on the issue
     (with how to carry on: in the chat, or on the issue) and the run's
     `note`; the notification and the pager keep the one-line form
     (`may it use Bash?`). The asking chat is kept as `askingChatId` on the
     run (cleared when it carries on), and a chat's questions as the run's
     `questions`. In Superconductor, 🔁 lists the wishes that need you first,
     in full, with "Go to the chat" (opens `askingChatId`) and "Carry on"
     (answers to the questions, or an optional comment): the IPC
     `supervisor:answer`, the same `Supervisor.answer` as the remote page,
     removes `sc:needs-human` and resumes from triage. The paused wish's row
     in Wishes and the asking chat's tab are marked ⏸.

273a. **A Spotify playlist of the live songs, through the user's own Spotify
     app.** Wish #79. One private playlist, "Superconductor — Now Playing",
     holds a track for each live (not archived) feature's and standalone
     chat's song (`playlistSongs` in `shared/spotify.ts`: oldest first, each
     song once, non-songs left out), and is synced by `core/spotify.ts` at
     startup and about 5 s after the set of songs changes; when the tracks
     are those sent last, nothing is called. Sign-in is the Authorization
     Code flow with PKCE, with the Client ID of a Spotify app the user makes
     (no client secret, so nothing secret ships with the app, and Spotify's
     development-mode limits apply per user, not to one shared app). Spotify
     sends the browser back to a fixed loopback address,
     `http://127.0.0.1:43017/spotify/callback` (Spotify refuses `localhost`;
     a fixed port means one URI to register, shown in Configure), served by a
     Node `http` server for at most 5 minutes; the `state` is checked. The
     refresh token is sealed in the config like the Jira token
     (`LocalConfig.spotify`, saved only by the `spotify:*` channels, never
     by the form) and never reaches the window (`configView` gives
     `spotify.connected`). Each song is searched once (`spotifyQuery`,
     `limit=1`, no `market`: `market=from_token` asks for the account's
     country, which the playlist scopes do not allow, and Spotify answered
     every search with 403 "Insufficient client scope"; the user's token
     searches their country's catalog anyway) and the result, a track or none, is kept
     in the state (`State.spotify.tracks`). The playlist is made with
     `POST /me/playlists` and replaced with `PUT /playlists/{id}/items` (100
     at a time, then `POST` adds), the endpoints after Spotify's February
     2026 changes; a 404 or 403 on it makes a new one. The `spotify:*`
     channels stay on this machine (`localChannel`). Node's http and crypto
     only, so the same on macOS, Windows and Linux. `docs/spotify.md` has
     the dashboard steps.

270b. **Telling reviewers on Slack.** After **Request review** succeeds in the
     reviewer dialog (`ReviewerWizard`, `SlackNotify.tsx`), and the feature's
     orchestra has a Slack token, a second step offers to tell each reviewer:
     a DM (once their GitHub login is linked to a Slack person), a recent or
     typed channel, or nothing. The choice is made every time; a linked person
     defaults to their DM. Messages go out as the user, through a Slack app
     the user makes per workspace with only the user scopes `chat:write`,
     `im:write` and `users:read` (`docs/slack.md` has the manifest). Slack is
     per orchestra only (`LineSettings.slack`: `domain` and the sealed
     `token`, kept like the Jira token and never sent to the window); a
     feature in no orchestra has no Slack. The links (`slackPeople`, per
     orchestra, by lowercased GitHub login) and recent channels
     (`slackChannels`) live in the local state, not the config, so a Configure
     Save never overwrites a link made meanwhile. People are found by name
     from `users.list`, read once per 10 minutes per orchestra in the main
     process; a channel is posted to by name or id (no `channels:read`
     needed). A bot token was not chosen because it must be invited to every
     channel and does not speak as the user. Plain HTTPS to slack.com, so
     nothing OS-specific.

271b. **Per-feature autopilot steps.** Clicking a feature's ✈️ (autopilot) or 🧞
     (a wish worked unsupervised) opens a checkbox menu of six steps: Create PR,
     Handle merge conflicts, Handle CI, Handle PR feedback, Merge PR, Archive
     (`Feature.autoSteps`, absent = on, so existing features keep today's
     behaviour). The setting lives on the feature, not in `AutopilotState`, so
     it outlives autopilot being switched off and on, applies to wishes too,
     and Archive still counts after autopilot lands. A step that is off is left
     to the user, and autopilot or the wish **waits** on it (its `waitingFor`
     says so) instead of handing control back. It is read afresh on every tick,
     so turning a step back on picks up where it waits.

272b. **Coda: lessons kept per repo, on this machine only.** Each repo's
     lessons (`<Coda folder>/<repo>/lessons.json`, Configure → Coda folder,
     default `~/superconductor/coda`) and every review comment seen on its PRs
     (`feedback.jsonl`, once per thread URL, people told apart from bots) are
     plain files outside the repos (`core/coda.ts`): colleagues never see them
     until the user chooses to share. They are keyed by the repo's configured
     name and shared by every feature in it. Changes are synchronous
     read-modify-write with an atomic rename, in the main process only, so two
     features in one repo never lose each other's lessons (two Superconductor
     processes on one Coda folder could). The lessons in force reach both
     agents through `superconductorInstructions` (people's and the user's
     first, at most 4000 characters per repo), read when a session starts; the
     tools (ListLessons, RecordLesson, UpdateLesson, RetireLesson,
     GetRepoFeedback) see changes at once. Each repo has a Lessons tab with
     the list and a lessons chat (`Chat.lessons`: per feature and repo, only
     the lesson tools, kept out of `chats.latest` and the repo's Chat tab).

273b. **Coda runs in a standalone chat** (superseded by 278: the chat is hidden and only proposes). Once every repo of a feature is done
     with and a merged PR has not been learnt from (`codaDue`; the "Coda" auto
     step, on unless the ✈️/🧞 menu turns it off; again after a later
     movement's merge), Superconductor gathers what the feature went through
     (brief, plan and log, the user's messages, the chats, and each repo's PRs
     with reviews, threads and their replies via `gh api graphql`) into the
     folder of a new standalone chat "Coda: <song>" (`Feature.codaFor`), which
     gets only the lesson tools and SetChatTitle. Being its own chat, with its
     input copied out, it does not hold up archiving; a feature archived by
     hand runs its Coda first. The Coda button runs it now, also on archived
     features (Repertoire), to learn from past work. Both agents can run it.
     Its rule: people over Copilot (Copilot's points only when repeated and
     acted on), feedback that came back across features is the strongest
     signal, few short repo-specific lessons, update rather than duplicate.

274. **Showing what a lesson is worth.** Two numbers per lesson, so the user
     can tell (and show colleagues) whether lessons help before proposing them
     for the repos: *told in*, the features whose work chats were told it
     (`Lesson.toldIn`, noted by Superconductor itself when a session starts;
     lessons chats and Coda chats do not count), and *came back since*, review
     comments making the same point after it was made (`Lesson.since`).
     Matching "the same point" takes judgement, so the Coda run records it
     (`UpdateLesson`'s `recurred`) instead of a keyword match. A lesson told
     in features whose feedback has not come back is *holding*; one whose
     point came back needs a sharper rule. The Lessons tab shows both per
     lesson and in sum, and **Copy report** copies them as a markdown table.

275. **A wish paused by a chat's request carries on where it was once that chat
     is answered.** Before, answering the permission request or question in
     the chat left the wish in needs-human until the user also pressed Carry
     on in 🔁 (which re-triaged from scratch) or removed `sc:needs-human`;
     un-pausing the feature only changed its status. Now the run keeps the
     stage it paused in (`WishRun.pausedFrom`); answering the chat (window or
     remote page) marks it (`answeredInChat`) and, once that chat waits for
     nothing more, it goes back to that stage, not to triage. Only an answer
     from the user counts: a chat that was stopped (its requests denied by
     Superconductor) keeps the wish paused. Carry on and un-pausing the
     feature do the same when the chat was answered; otherwise they carry on
     from triage as before.

276. **Agents add repos themselves; standalone chats too.** A standalone chat
     used to get only `SetChatTitle` and was told to suggest promoting itself
     once the talk turned into code, so its agent fell back on clones in
     /tmp and patches instead of a worktree. Now both a standalone chat and a
     feature's central chat get `AddRepo` (adds a listed repo at once, like
     the user's "Add repo": worktree, branch, Jira subtask, a line in the log)
     and `ProposeRepos` (a card the user answers) for when the agent is not
     sure which repo. A standalone chat's instructions list its worktrees and
     forbid changing a main checkout or working around it. Coda chats and
     repo chats do not add repos.

277. **Back and forward in the window, per feature.** A feature's views (its
     tabs, a repo's tabs, the file shown in Changes) keep a back/forward
     history in the window (`viewHistory.ts`), capped at 50 and reset per
     feature. The mouse's side buttons are read as buttons 3 and 4 in the
     renderer, which Chromium sends on macOS, Windows and Linux alike, so the
     main process needs no `app-command` handling. Keys: Cmd+[ / Cmd+] on
     macOS, Alt+←/→ elsewhere, never while typing in an input or terminal.
     A to-do's details link the changed files they name to Changes
     (`todoLinks.ts`); files outside the diff stay plain text.

278. **Coda has its own view; runs only propose.** Coda runs showing up as
     "Coda: <song>" chats cluttered the Chats list, and their lessons went in
     force without the user seeing them. Now a run is still a standalone chat
     underneath (`Feature.codaFor`, so both agents and the chat engine work
     unchanged), but it is never listed: the window and the remote page drop
     it (`withoutCodaRuns`), its folder is under the Coda folder
     (`<coda>/runs/<song>-<time>/`, input and, once done, `run.md`), and as
     nobody watches it, it answers its own requests (`Chat.coda`, mode
     "default": reading and Superconductor's tools allowed, everything else
     refused; questions dismissed). Its `RecordLesson` makes a *proposal*
     (`Lesson.proposed`), told to nobody; it gets no `RetireLesson`, and may
     only keep the books (evidence, seen, recurred) of lessons in force: a
     reword is a proposal with `replaces`. The **Coda** view (a top-level
     screen like Planning) lists proposals per run with **Learn** (in force;
     the replaced lesson retired) and **Forget** (kept as `forgotten`, so
     later runs see and do not propose it again; a lesson in force is
     retired), runs under way, runs that failed (`runs.json`, until
     dismissed), and each repo's lessons in force. When the run's turn ends
     the chat is forgotten; a run that proposed nothing leaves no trace in the
     view and no notification, only a line in the feature's log. Runs under
     way when the app quit are resumed at start; the old visible Coda chats
     are cleared away then. The instructions set a higher bar (at most two per
     repo, only what cost a revision and would recur; none is the usual
     outcome).

279. **Autopilot starts at any stage, and its ✈️ menu knows how far the feature
     is.** ✈ Autopilot was offered only beside Create PRs. Now it is also
     offered (header, the ✈️ menu by the title, the phone) while the work goes
     on and once the PRs are open (`shared/autopilot.ts` `autopilotStage`).
     Started without Create PRs' request, `AutopilotState.prsTurns` stays
     unset: `core/autopilot.ts` waits until no chat of the feature is running,
     then asks the feature's chat for the PRs (`askPrs` with `first`; the one
     re-ask still applies). That request carries no Jira keys (Create PRs'
     dialog is skipped), as the re-ask never did. The ✈️ / 🧞 menu strikes
     through and locks the steps the feature is past (`autoStepsPassed`:
     Create PR once every repo with work has its PR; conflicts, CI, feedback
     and merge once every PR is merged; Coda once it ran), ticked when
     autopilot took them. Which it took is recorded on the feature
     (`Feature.autoTaken`, outliving autopilot): Create PR when it asked for
     the PRs, conflicts/CI/feedback (those on) once it watched open PRs,
     merge once it merged, Coda when it ran by itself. A wish's menu ticks a
     passed step if it was on (the wish takes every step it is let take).

280. **A paused wish is answered from its chat.** A wish's Triage chat and
     main chat show where the wish stands (`shared/wishchat.ts`,
     `wishModeOf`): while this instance holds it at `needs-human`, a banner
     says it waits (its note, its questions, Open issue) and the composer's
     button is **Answer wish**, beside **Fully answered** (ticked, as on the
     remote page) and **Send to chat only**. Answer wish goes through its own
     IPC, `chat:sendUser` (`core/wishreply.ts`), never `chat:send`: fix-CI,
     to-do, comment and supervisor sends use that one and must never reach an
     issue. It posts first (`Supervisor.answer(key, [text], fully, "chat")`:
     one comment, every question quoted as a numbered list and the one
     free-form answer under them, `chatAnswerComment`; the log says "from the
     chat") and only then adds the text to the chat with "(posted on the
     issue)"; a failed post adds nothing and keeps the text in the composer
     with the error, so nobody thinks an unposted answer was posted. An
     Answer wish the wish no longer waits for (answered in the other chat,
     label removed on GitHub, handed off) is an error, never quietly a chat
     message. Slash commands are never answers. Attached files: the issue
     gets their names ("attached in the chat: a.png"), the chat the files.
     The bridge is on for every wish chat (a stuck wish is the worse
     failure); the escape hatch is the visible button, not a `//` prefix.
     Being worked: one quiet line; held by another instance: answer there or
     on GitHub. "Send my last reply to the issue" in the banner recovers a
     reply given in the chat before this existed (the user's last message
     in its Triage chat, else its main chat, Superconductor's own prompts
     skipped; edited in a dialog, posted Fully answered). The triage and
     implementer prompts say that replies there go on the issue.
     A pause one of the wish's own chats asked for (a question or permission
     request, `askingChatId`, decision 275) is not bridged: the banner says
     which chat asks, the answer is given in that chat, and it carries on
     where it was. A reply typed there (the composer's plain send) now also
     tells the supervisor (`Supervisor.chatAnswered`), as the question and
     permission buttons already did. `Supervisor.answer` takes its `from`
     label as on main; `FROM_CHAT` ("the chat") selects `chatAnswerComment`.
281. **🥊 Fight: autopilot up to a human reviewer, never merging, in every
     repo.** A variant of autopilot with another goal (`AutopilotState.goal`
     "review"; absent is "merge", so persisted state still loads). It stops
     when the PRs are ready for a person: no conflicts, CI green (or none),
     Copilot has reviewed the latest head and none of its comments is left
     unanswered. Then its drafts are marked ready (`gh pr ready`), it turns
     itself off (`reviewReady`) and says "ready for human review". Others'
     comments, changes requested by people and a `BLOCKED` merge are the
     human reviewer's part: it does not wait on them, and revisions do not
     hand over others' comments (`reviews: false`). It asks Copilot for a
     review once per head it has not reviewed (`copilotAsked`); a failed
     request hands control back. Because it never merges, it ignores
     `autopilotAllowed`: 🥊 is offered beside a PR's 🤖 when Copilot has
     something to say (`fightOffered`), and Create PRs ▾ offers "Create
     draft PRs and fight". The scope is the whole feature, as for autopilot;
     ✈ Autopilot started on a fighting feature replaces the fight.
282. **The repertoire filters by several repos.** Its repo filter (#221)
     takes any number of repos, chosen from "add repo…" or by clicking a
     repo on a result row, and shown as chips that each remove one. The
     Features list keeps only features that included all of them, which is
     what a filter by repos is for: finding the work that spanned them. The
     Dropped repos tab matches any of them, since a dropped repo is one repo
     and all-of could never match two. The chosen repos are kept while the
     app runs and Clear empties them.
283. **The phone's home has the desktop's three tabs.** The remote page
     shows Music | Chats | Wishes under its header, Wishes only when
     `anyAutoHandled` says some orchestra works its wishlist unsupervised;
     a remembered Wishes tab falls back to Music while it is hidden. The
     rule that sorts features is not repeated in the page: `overview()`
     sends each feature's `pane` (`paneOf`, via `remotePane`) with `kind`,
     `wish` and `wishesTab`, and the folder tree holds Music's features
     only. Chats lists standalone chats newest first with **+ New chat**
     (`POST /api/chats/new`, `RemoteDeps.newChat`, the same
     `createStandalone` as `standalone:create`); Wishes lists wish
     features, a paused one opening its answer form, above the Wishlist
     link and **+ Wish** (moved out of the header, which keeps ‹ / title /
     Stop). No new channel: `remoteDenied` and `REMOTE_API_VERSION` are
     unchanged. Rows, chips, buttons and fields are at least 44px; the
     Wishlist groups repos in collapsible sections with full-width Take /
     Let go; Add-a-wish puts Agents and Needs under one "Options". Not
     done: push notifications, promoting a chat from the phone,
     drag-reordering, a native app.
284. **A stalled check is neither pending nor failing.** A check run
     queued for over 30 minutes with no runner (`STALLED_MS`: a runner
     label nobody serves, as Vam's Sonar Scan) or cancelled (superseded,
     given up on) is `checks.stalled` in `prdetails.ts`: autopilot, fight,
     the supervisor and the revisions neither wait for it nor ask a chat
     to fix it. Only once another check passed: with nothing passed,
     nothing proves the PR builds, so it is still pending. Running checks
     are waited for however long they take. Not "required checks only":
     many repos (Vam, opc-iac-cloud-apps) mark no check required, and
     their builds must still be waited for; a required stalled check still
     blocks through GitHub's BLOCKED merge state. `github.ts` maps
     CANCELLED to skipped for the same reason. The PR details list the
     stalled checks (⏸).
285. **One "New version" button: restart, or restart when idle.** The
     sidebar hint no longer offers "now" and "when idle" side by side. With
     no agent working it is one **restart** button (confirm, then
     `api.update()`); while one is, one **restart when idle** button
     (`api.updateWhenIdle(true)`). The count is main's `chats.working()`
     (running or queued), the same one the idle wait goes by, read through
     the new `app:agentsWorking` channel on mount, on focus and on every
     chat activity change, so it stays right after a reload.
     `updateHintMode` (`src/shared/update.ts`) picks the mode. While it
     waits the hint keeps its label with the working count and **cancel**;
     restarting now from there was dropped (cancel, then restart). The
     peer's hint is unchanged.
286. **A personal Todo list, apart from the per-feature "To do".** A new
     global view (the checklist icon beside Planning and Coda ⌖, with an
     open-count badge): nestable folders holding flat items, in
     `src/shared/todolist.ts` (pure helpers; `normalize` drops malformed
     nodes and repeated ids). Kept on this machine only, as
     `<data folder>/todolist.json`, written aside and renamed over
     (`core/todolist.ts`, in the style of Coda); the window sends the whole
     list (`todolist:save`, as `sidebar:save` does), a corrupt file is an
     empty list. It is not the feature's To do tab (`todos.ts`, `todo.md`,
     the AddTodo tool), which holds steps an agent wants done by hand; both
     stay as they were. An item can become a chat (`todolist:toChat`: a new
     standalone chat started with its text), a wish (`AddWish` opens with
     `initialTitle`) or music (`Prefill.key` is now optional: a text-only
     prefill is just the description). The item is checked off and keeps a
     pointer to what it became only once the wish or feature exists.
     Moving is a "Move to…" select (a folder never goes into itself);
     drag and drop, due dates, search and syncing are not done.
287. **"⏳ Restarts when idle · N agents working" names the N.** The label
     is a button: it opens a list above the hint, one row per working chat,
     grouped Music / Wishes / Chats / Coda ⌖, with the song, the title and
     which chat (central, a repo's, a repo's lessons; queued ones say so).
     The list comes from main (`app:agentsWorkingList`:
     `chats.workingIds()` described by `describeWorking` in
     `src/shared/working.ts`), not the sidebar's counts: N is main's count,
     which includes Coda runs and lessons chats the window never lists, so
     the rows always add up to N. A row opens its chat (a lessons chat: its
     feature; a Coda run: nothing, as Coda runs are not shown). Escape, a
     second click or a click outside closes it. The same list is the
     tooltip of "restart when idle". Not on the remote allowlist: a peer's
     hint counts no agents.
288. **Todo check-ins, and a log of what was worked on per day.** An item
     keeps `checkIns` (sorted local YYYY-MM-DD days) in `todolist.json`;
     **Check in** toggles today (`toggleCheckIn`), folders have none, and
     old files load unchanged. The Todo view's **Log** tab shows, per day
     in a picked day or span, the items checked in, items whose music
     (`becameRef`) was worked on that day ("via", so connected work shows
     without a check-in), and "music without a todo". Worked on means a
     `user` event on that local day in one of its chats, read on demand
     from the chats' `.jsonl` (`core/worklog.ts`, `worklog:get`): live
     ones from the data folder, archived ones from the archive folders;
     files last written before the span are not read. Coda runs and
     lessons chats do not count, nor history a continued feature carried
     over (before its `continued` event). The orchestra filter narrows
     only the music list; standalone chats have no orchestra, so it hides
     them. No index or cache: reading every chat file is fast enough for
     one person's history, and nothing new is written while chatting.
289. **Work Superconductor hands a chat may be pushed once nothing is unsure.**
     PR instructions imported from Conductor ("Do not push or merge unless I
     ask") reach every chat's system prompt, and a revision chat answered
     Copilot, committed and held the push: 🥊 Fight then waited forever on a
     comment answered only locally. Every feature chat (and a standalone
     chat with repos) is now told (`HAND_OVER_TEXT`, `core/mcp.ts`) that a
     hand-over (`/copilot-review`, Copilot's or reviewers' comments, failing
     CI, "Autopilot:" conflicts and requested changes) is the user asking it
     to push to that PR's branch, over such instructions, once it is sure of
     every change and the build and tests pass; unsure, it pushes nothing and
     asks with its question tool, which hands control back. Never merging
     stays. As a safety net, autopilot and fight hand control back when every
     chat is done and a repo has commits not pushed to its upstream
     (`unpushed`), instead of waiting on a PR that cannot move.
290. **Done Todo items hide themselves the next day; no toggle, no count.**
     An item keeps `doneOn` (the local day it became done; `toggleDone` and
     `markBecame` take the day, unchecking clears it, `normalize` keeps it
     only on done items with a real day). The list shows `visibleTodos`:
     a done item stays, struck through, on its day and is hidden from the
     next one; legacy done items without a day count as earlier and are
     hidden; folders stay even when emptied. The "Hide done" checkbox
     (`hideDone`, ignored when old files still carry it) and the open
     count (sidebar badge, header label) are gone. The Log tab still
     lists a done item on its `doneOn` day (`todoLog`, once even when it
     was also checked in that day), so a hidden item stays reachable.
291. **Colour schemes sit next to Light / Dark, per machine, surfaces and
     accent only.** Settings → Look offers six schemes (`COLOR_SCHEMES`,
     `shared/types.ts`): Ember (the original warm paper and superconductor
     red, the default and the stylesheet's own `:root` palette), Ocean,
     Forest, Amber, Rose and Slate. A scheme is a palette, not a mode: each
     has a light and a dark variant, so it works with Light, Dark and
     Follow the system. The choice is kept in localStorage like the theme
     (`prefs.ts` `applyColorScheme`, `<html data-scheme>`, applied before
     the first render), so every machine keeps its own. A scheme sets only
     `--bg --sidebar --card --text --muted --border --accent --accent-soft`;
     the semantic colours (`--wish`, `--danger`, `--ok`, `--warn`, `--info`,
     `--merged`, `--brown`, `--gold`) are the same in every scheme, and no
     scheme is purple, which stays the 🧞 wish accent. The dark selectors
     carry one attribute more than the light one so that they win in system
     dark mode too. Open terminals recolour when the scheme or mode changes.
     New schemes keep text on surfaces and white on accent buttons at 4.5:1
     or more (`test/colorschemes.test.ts`); Ember stays as it was.
292. **A repo's branch names always carry its Jira key, and a PR moves with
     them unless a person reviews it** (#128). The feature's Jira tab (after
     Musicians, hidden when Jira is off for its orchestra; `JiraTab.tsx`)
     sets, changes, creates and unlinks the feature's task and each repo's
     key; repos may share one. A repo's key is its own subtask, else the
     task. Changing it (`rekeyRepo`, `core/features.ts`): an unpushed branch
     is renamed; a pushed one without a PR is renamed, pushed under
     `<prefix>/<KEY>-<song>` with an upstream, and its old remote branch
     (the upstream's name, so decision 197 holds) is deleted; an open or
     draft PR is moved, after a confirm that names it, by opening the same PR
     (title, body, base, draft, labels, assignees; `GitHub.prForMove`,
     `createPr`) on the new branch and closing the old one with "Moved to #N
     (Jira key changed to KEY)". A PR a human reviews (a requested person or
     team, or a review by someone `isMachine` does not call Copilot or a bot)
     is never touched, and neither is a merged or closed one: the key change
     is refused for that repo, jira.txt keeps its key, and the tab says why
     (`JiraAlignment.refused`). `skipped` now means taken-over branches only.
     Changing the task (A-1 → B-1) asks per repo (`planTaskChange`,
     `applyTaskChange`): one of B-1's subtasks (preselected when its summary
     starts with `<repo>:` or names the repo), a new one, B-1 itself, or, for
     a key linked by hand that is no subtask of A-1, keeping it
     (preselected). Agents' LinkJira follows the same rules but never moves a
     PR: it tells the agent to ask the user to do it in the Jira tab.

293. **Standalone chats have the terminal drawer too.** A chat gets the same
     drawer as a feature (tabs, +, close, resize, ⌘J, New Terminal), with its
     shells in the chat's folder: a chat has no repos, so "+" opens one there
     directly instead of a one-item menu; its shells are named "chat",
     "chat 2"… rather than "feature". Its open state is kept per chat in
     localStorage like a feature's (`useTerminalDrawer` in `Terminals.tsx`,
     shared by both views). The main process already had the rest:
     `term:openShell` without a repo opens in the folder, and
     archiving or deleting a chat goes through `retireFeature`, whose stop
     closes its terminals.
294. **An answer posted from a wish's chat is noted there, never sent to its
     agent** (#135; amends 280). Answer wish posts on the issue and then
     records the text in the chat with "(posted on the issue)" through
     `Chats.note`: a `user` event like any other (shown, kept, seen by
     `lastReply`), but it never starts, queues for or delivers to the agent.
     The resumed triage reads the answer from the issue's comments; sending
     it to the chat as well made the agent read it twice, answer twice and
     sometimes give two verdicts. Partial answers (Fully answered unticked)
     are noted the same way, with no turn. Send to chat only, slash
     commands, non-wish chats and replies to a chat's own question still go
     to the agent. As the agent no longer gets the chat message carrying the
     attachment paths, the issue names attached files by their
     `.context/attachments/…` path (`wishAnswerText`), which the wish's
     chats can open from the feature folder; other files by their name.
295. **A repo can start from a tag, with its PRs into a branch the user
     picks, merged back into the default branch later** (#138). The
     start-from picker lists the repo's tags (newest first by
     `creatordate`, filtered by the search words, at most 15; fetched with
     `--tags` inside the picker's 60 s throttle). A tag asks where its PRs
     go: the default branch (one PR, straight back), a new
     `hotfix/<tag>` (the suggestion) or any branch typed. The work branch is
     a new one, named as usual, cut from the tag's commit with `--no-track`;
     `baseRef` is `origin/<target>`, so PR, Changes, Commits and branch
     status all work against the target. A target missing on origin is
     pushed there at the tag's commit (`fromTag.created`); one already there
     is used as it is, never pushed over. Bad tags and branch names fail
     before anything is made. With a target other than the default branch
     the overview says whether the work is in the default branch
     (`mergedBack`: the merged PR's merge commit in `origin/<default>`, so
     later commits on a shared support branch do not hold a feature;
     before the merge, the target itself), the repo's row offers "Merge
     <target> into <default>…" (the repo's agent opens that PR, or a
     `merge/<target>-into-<default>` branch on conflicts; the target is
     never deleted or force-pushed), and the feature does not archive
     itself until it is in. Into the default branch itself, the "behind
     the base" catch-up offers are hidden (the branch is behind on
     purpose), and a next movement starts at the tag again. Tagging is not
     part of it, and the support branch is never deleted by Superconductor.
296. **A scratchpad beside the terminals, in plain files: feature notes in
     the feature folder, repo notes shared by every feature with the repo**
     (#140). The terminal drawer is split: terminals on the left, a
     Scratchpad on the right with its own tabs (`Scratchpad.tsx`; "+" offers
     the feature or each repo, a chat gets a folder note straight away, ×
     deletes the note after asking if it has text). Feature notes are
     `<feature folder>/scratchpad/<name>.md` (`notes.md`, `notes-2.md` …), so
     they never show as changes, go to the archive with the feature, and
     agents can read them. A repo's note is `<userData>/scratchpad/<repo>.md`,
     one per repo rather than per feature, so the same text opens in every
     feature that has the repo. Notes save on their own 500 ms after typing
     stops, and on blur and tab switch; a note is read afresh each time it is
     shown. Ids are `feature:<file>` / `repo:<repo>` and a name with a path
     separator or `..` is refused (`core/scratchpad.ts`), and a repo note can
     only be reached from a feature that has the repo. The pane's width and
     whether it shows are one setting for every feature, the active tab is
     per feature (localStorage, like the drawer's height). No markdown
     preview.
297. **A one-repo feature's task is its repo's Jira issue at PR time**
     (narrows 90). Create PR / Open PRs no longer ask for a subtask when the
     feature has a task and only one repo: its branch already carries the
     task's key, so a subtask only duplicated the task
     (`reposNeedingSubtasks`, `renderer/src/subtaskNeed.ts`). Repos added to
     a feature that has a task still get subtasks as before, and with a
     second repo the prompt comes back for any repo without one. The prompt's
     skip button, which keeps the task's key for those PRs, says "Use
     <TASK> only" instead of "Open without Jira".
298. **Changes jumps from change to change; code is syntax-highlighted with
     highlight.js** (#143). Diff and Changed get ↑ / ↓ buttons and a
     "2 / 5" counter beside the mode buttons, shown only when there is a
     change. In Diff a change is a run of added/removed lines (a removal
     followed by additions is one change, `changeBlocks`); in Changed the
     stops are where each marked run starts and where lines were removed
     (`markStops`); `nextStop` holds at the ends rather than wrapping. A diff
     opens at its first change, Changed at the top. Keys: N / J next, P / K
     previous, and Alt+↓ / Alt+↑, ignored while typing (`typingIn`) and with
     Cmd/Ctrl/Shift, so they leave the back/forward keys (Cmd+[ ], Alt+← →)
     alone. Highlighting uses `highlight.js` (its `lib/common` languages):
     pure JS, no native module, the same on macOS, Windows and Linux. The
     whole text is highlighted at once and cut per line, reopening the spans
     open at each break (`highlightLines` in `renderer/src/highlight.ts`), so
     block comments carry across lines and the gutter and change marks stay
     aligned; in the diff the old side (context + removed) and new side
     (context + added) are highlighted separately. Unknown types and files
     over 200 KB or 5000 lines stay plain. Token colours are `.hljs-*` rules
     built from the scheme's own variables, not a highlight.js theme. To
     make room for the buttons, the copy buttons are "Copy old" / "Copy new",
     the file's folder gives way (…) before its name, which always shows,
     and the header's buttons wrap below a name too long for one row.

299. **Archive and delete hide the item at once, run in the background, and
     bring it back if they fail** (#145). Retiring a feature or standalone
     chat closes its PRs, deletes branches (a network call to GitHub) and
     moves or removes folders, and the window waited for all of it with a
     "Archiving…" banner or a disabled dialog. Now `retireInBackground` in
     `App.tsx` adds the id to a `hiding` set (filtered out of `live`, so every
     list, count and the attention badge drop it), closes the `RetireDialog`
     straight after the confirm (its `onRetire` replaces `onDone`), and runs
     `api.retireFeature` without `act()`/`busy`. If a chat or feature was open,
     the usual fallback selects the newest other live item. `retireReport`
     (`renderer/src/hiding.ts`) maps the outcome: success refreshes the state,
     then clears the flag and shows the same notice or warnings as before;
     `!ok` or a rejected call clears the flag at once (the item reappears) and
     shows "Could not archive/delete X: why". `retire()` in the main process
     is unchanged, including closing PRs before touching anything else, which
     is what makes a failed retire safe to undo by showing the row again.

300. **The feature/repo tabs stack in rows instead of scrolling** (#149). The
     row of scope tabs (Feature, one per repo, "+") used to scroll sideways
     when it did not fit. Now `StackedTabs` (`renderer/src/StackedTabs.tsx`)
     measures each tab and the box (`ResizeObserver`, plus a layout effect
     after every render, so PR chips, badges and dots count) and asks
     `stackRows` (`shared/tabrows.ts`, pure and tested) for rows: filled
     greedily left to right, then the row holding the active tab moved last,
     next to the panel, like Windows 3.11. Tab order inside a row and the
     order of the other rows never change; "+" is just the last tab in
     natural order. Only the bottom row's active tab merges into the panel
     (`.scope-tabs-row:not(:last-child)` tabs keep a bottom border). With
     everything on one line nothing differs from before. The inner
     Chat/Files/Changes tabs are unchanged.

301. **The repo tabs can be filtered by how far the change has shipped** (#151).
     With many repos in a feature, the tab row hid which ones were still
     stuck on the old status. A select next to the tabs (shown with 2+ repos)
     offers All (default), Not merged, Not in test, Not in prod, with a
     shown/total count. `filterRepos` (`shared/repofilter.ts`, pure and
     tested) decides: Not merged keeps repos whose PR is not MERGED (no PR
     counts as not merged); Not in test / Not in prod look at the repo's
     stages of that `stageKind` and keep it while `deployProgress` says it
     has not reached one. **A repo with no stage of that kind is hidden**: it
     cannot be waiting for an environment it does not have. The feature tab,
     the "+" tab and the open repo tab always stay, so a filter never leaves
     you on an invisible scope. The choice is kept per feature in
     localStorage (`superconductor-repo-filter-<id>`); nothing else is stored.

302. **Create PRs ignores repos with nothing to put in a PR** (#155). A
     context-only repo with no changes and no PR kept the feature header's
     Create PRs (and its ✈ Autopilot start, and the phone's) hidden, since
     `allCanCreatePr` / `prsToCreate` (`shared/github.ts`) wanted every repo
     to have work. Both now drop *idle* repos first: local state known, no
     uncommitted files or commits ahead of base, and no live or merged PR.
     The PRs then cover only the repos with changes. A repo whose overview
     has not loaded yet still holds the button back, and with no changes
     anywhere it stays hidden.

303. **The Music tree is grouped by status first, folders second** (#157).
     Its top level is one section per feature status (Planning, Active,
     Review, Done, Paused, in `FEATURE_STATUSES` order); Active always
     shows, the others only when they hold a feature. There is still **one**
     folder tree (the saved `sidebar` is unchanged, so no migration): each
     section is a projection of it (`byStatus`, `shared/sidebar.ts`) with
     only that status's features, so a feature keeps its folder path
     whatever its status, and changing status in the chip moves it to the
     same path under the other section with nothing extra saved. Folders
     without a feature of that status are hidden in the section, except
     folders with no features at all, which every section shows so a new
     folder is visible where you made it. Folder operations act on the
     shared tree (renaming a folder renames it in every section; open/closed
     is shared too). A section's own open/closed state is kept in
     `collapsed` as `status:<status>`. Dropping a feature inside another
     section (on a row, a folder or the header) also gives it that status.
     Next/previous feature walks section by section. The phone page and the
     Chats/Wishes tabs keep their own grouping.

304. **A "waiting for deploy" status, with a note** (#159). `FeatureStatus`
     gains `"waiting"` (between review and done; the label is "waiting for
     deploy", the persisted value stays short), so the Music tree gets its
     own section for it (`FEATURE_STATUSES` drives `sectionsShown` and
     `byStatus`). `Feature.waitingFor` is an optional single-line note on
     what is waited for (say a dependency that must deploy first), typed in
     a field beside the status chip and saved on blur or Enter via
     `setFeatureDetails({ waitingFor })`. `Features.setDetails` trims it,
     drops the key when empty, and **drops it whenever the status is not
     `waiting`** so a stale note never lingers; setting it on a feature that
     is not (becoming) waiting is refused. No migration: absent means no
     note. The agents' MCP tools do not set it; it is the user's.

305. **A repo's Jira subtask is made with its PR, not when it joins**
     (supersedes 90; narrows 72's "Required" and 297). Subtasks were made the
     moment a repo joined a feature with a task (and on linking a task, and
     for every repo of a new movement), so a repo dropped before shipping
     left an empty subtask behind: "its-no-secret" started with four repos
     under SHOP-8006, shipped from one, and left SHOP-8788/8790/8791 as noise.
     Now a joining repo's branch carries the task's key (or a subtask it
     brings along), and `Features.subtasksForPrs` makes the subtasks of the
     repos whose PRs are about to open, renaming their branches by the
     rules of `rekeyRepo` (unpushed: renamed; pushed without a PR: pushed
     again). It runs on every path that asks for PRs: Create PR / Open PRs
     (`jiraBeforePrs`, which no longer asks when the feature has a task:
     the subtask is simply made), autopilot's PR request and the phone's
     Create PRs / autopilot (`subtasksBeforePrs` in `index.ts`, logged). A
     subtask that cannot be made does not hold a PR back: it goes out with
     the task's key, and the log or an alert says why. Who gets one
     (`prsGetSubtasks`, `shared/subtaskNeed.ts`): with a task and Jira on,
     a feature of more than one repo, or a movement that chose new subtasks
     (`CurrentPlatform.ownSubtasks`, so a one-repo symphony still gets one
     per movement); a sketch only when Jira is required. Linking a task
     (`setTask`) puts its key in the branches and makes a subtask now only
     for a repo whose PR is open already; changing the task preselects
     "task" for a repo that had no subtask of its own. A new movement's
     subtasks are named after its goal (`subtaskSummary`). An agent that
     opens a PR on its own, unasked, still gets the task's key; the Jira
     tab's "Create the subtask" moves it as before. Existing empty subtasks
     are not cleaned up.
306. **Linking an epic as a feature's task offers a story under it
     instead.** A feature's repos get their subtasks under its task (305), so
     a task that is an epic put subtasks straight under the epic, which is
     odd ("its-no-secret" was linked to the epic SHOP-8006). `Jira.issue`
     now says `epic` (the type's `hierarchyLevel` ≥ 1, else its name is
     Epic or Initiative: `isEpicType`). Every place the window links a typed
     key as the task (New Feature, also from a key leading the description;
     the header's Jira chip; the Jira tab's Link/Change; Create PR's "No
     Jira task" dialog) goes through `taskKeyFor` (`jiraCheck.ts`): for an
     epic it warns and offers to create a story under it (summary: the
     feature's title, or the description's first line), link the epic
     anyway, or cancel. The story is made by `Jira.createStory`: Story,
     else Task (`pickStoryType`), in the epic's project with the epic as
     its `parent`, the concert's labels and fields, and required fields
     copied from the epic like a subtask's. When Jira cannot be asked, the
     key is linked as typed. Agents cannot set the feature's task
     (LinkJira links repos only), so they need no check.
307. **The sidebar follows each repo in its last movement only, and shows
     only the stages someone has reached** (#162). Repos carry over from
     movement to movement, so one repo used to be counted in every
     movement it touched. `lastMovementReleases` (`shared/movements.ts`)
     drops a repo from an earlier movement's row once a later movement has
     it: a later earlier movement that merged it (superseded ones do not
     count), or the current movement with a PR that is not closed. A row
     left with no repo is not shown, and the current movement's bars count
     only repos with such a PR. `reachedStages` (`shared/stages.ts`) keeps
     a stage once one of its repos is there or tagged for it (a deploy
     started), keeping its index so its colour does not shift; nothing
     reached shows no bars (and no bare movement numeral). The sidebar
     only: release news, the Timeline and the movement chips still count
     every repo of a movement.
308. **Liner notes: a static site of summaries per archived feature, and
     the status follows the work** (#164). A note is written after
     `retire()` archives a feature or wish (by hand or by itself), when
     a movement ends (`platform:next`, named `<song>-movement-<roman>`),
     and for every archive by **Rebuild all**; failures are logged and
     never hold up archiving. Content is built from what the feature
     holds, with no model call (summarising by an agent is a follow-up):
     the wish's body, else brief.md's first section, else the first
     prompt; per PR its title, link and opening paragraphs through `gh`
     (offline: the title), with the images in its description fetched
     through `gh api …/contents` (private repos work) and the feature's
     `artifacts/` images; then the metrics (`featureMetrics`,
     `shared/linernotes.ts`). A rebuild reuses each note's `note.json`,
     so GitHub is asked once. The site lives under
     `localConfig.linerNotesRoot` (default: `liner-notes/` beside the
     general archive root, so a throwaway config stays in tmp):
     `<yyyy>/<mm>/<date>_<song>/` pages, `repos/<repo>/`, an index by
     date with trend charts (inline SVG small multiples, a weekly median;
     no JS), and `notes.json` with every note's metrics. Links are
     relative, so it works from `file://`, in the window (a frame on the
     privileged `linernotes:` protocol, confined to the root) and on the
     phone (`/notes/*` behind pairing, the same confinement, site file
     types only, a CSP with no scripts). Phases come from the status: a
     new feature and a new movement start in **planning**, and
     `autoStatus` moves them forward only (changes → active, an open PR →
     review, every PR merged or closed with one merged → done), never
     touching paused or waiting; a wish's status follows its stage both
     ways (`stageChanged` from the supervisor). Every change, the user's
     or automatic, goes into `Feature.statusLog`, which travels into
     feature.json. A feature without a log (live when it shipped, or a
     promoted chat) gets its status since it was made as the log's first
     entry before its first change (`statusLogOf`), so its earlier time
     counts in its own phase; a log that still starts after a note's
     window marks the note estimated. Results now carry each turn's cost, tokens and models:
     Claude's `total_cost_usd`/`modelUsage` are cumulative per session
     (a resumed one starts from what its transcript saved), so the
     adapter records differences (`usageDelta`, the baseline after a
     resume being what the chat recorded); Copilot's `assistant.usage`
     gives tokens per model (its "cost" is a billing multiplier, so no
     money). User events say `by`: "you" from the composer, the remote
     page, Make music's description, a Todo item made a chat, notes to
     the feature and the user's own diff comments; everything else is a
     cue, including the window's buttons that send a built message
     (`chat:send`: Fix CI, a to-do done), which the plan had counted as
     the user's. Older transcripts are told apart by `isCue` (their
     openings) and their numbers are marked estimated, with no phases.
     Looking time: the window reports the feature it shows while visible
     and focused; `core/watching.ts` keeps spans until five minutes idle
     (`powerMonitor.getSystemIdleTime`), in `<data>/watch/<id>.jsonl`
     (not the store, whose every change is broadcast), archived as
     `watch.jsonl`. The Todo "worklog" is unchanged.

309. **Adding a wish doesn't block; failures reopen the dialog** (#168).
     The Add-a-wish dialog waited on `gh issue create` ("Adding…", inputs
     disabled), then showed "Added #N … Add another / Done". Now `AddWish`
     hands its form to `onSubmit` and closes at once, and
     `submitWishInBackground` in `App.tsx` (modelled on `retireInBackground`,
     #299) runs `api.createWish`. `afterWish` (`shared/wishsubmit.ts`) maps the
     outcome: success shows a 10-second notice ("Added wish #N to repo"),
     reloads the Wishlist (`wishesAdded`) and checks off the Todo item the
     wish came from with the issue URL; `!ok` or a rejected call opens the
     dialog again with the whole form (repo, orchestra, title, details,
     needs, agents: `initial`) and the error (`initialError`), the Todo item
     restored. A failure that comes back while the dialog is open for another
     wish waits in a queue until that one closes (`wishFailed`/`wishClosed`).
     The genie wish in Make music (`GenieWish.tsx`) keeps its "granted"
     payoff, and the remote page's wish form is unchanged.

310. **Halls: separate rooms for the work, one set of settings** (#170).
     A hall is a root folder holding `features/`, `archive/`, `coda/`,
     `liner-notes/` and its own app state (`.hall/state.json`, `.hall/logs/`,
     `.hall/watch/`, and the chats' transcripts in `.hall/chats/`). The default
     hall is today's setup, unchanged: the settings' `featuresRoot`/`archiveRoot`/
     `codaRoot`/`linerNotesRoot` and `<userData>/state.json`, so nothing is
     migrated and `halls.json` is optional. `<userData>/halls.json` lists the
     other halls (`core/halls.ts`; id, name, root) and which one is active; a
     missing or corrupt file means the default hall alone. Adding a hall takes an
     absolute root (`~` expands) that is not the root of, inside or around
     another hall or the default hall's folders; renaming and re-pointing change
     the entry only (never move files) and the active hall cannot be re-pointed;
     removing forgets the entry only, and refuses the default and the active
     hall. **Switching relaunches the app** (as the update flow does):
     `store`, `coda`, `features` and `watching` are module-level singletons in
     `index.ts`, so a restart is the safe way to swap them; the window warns
     when agents are working. `applyHall` (`core/config.ts`) lays the hall's
     folders over the loaded config after every `loadLocalConfig` (`reloadConfig`
     in `index.ts`); for another hall it also drops the lines' own features and
     archive folders. **Machine-wide, shared by every hall:** the
     `superconductor.local.json` settings (repos, Jira, lines, agents, shell
     paths, instance, radio, remote, Spotify, and the Configure folder settings,
     which belong to the default hall), the Todo list and the window bounds;
     per-hall repos and Jira are a follow-up. **Laws of the land** are lessons
     that apply to every hall: `<userData>/laws/`, a `Coda` with the fixed key
     `"laws"`, told after a chat's own repo lessons (`lawsText`). `makeLaw` copies
     a lesson in force there and retires the hall copy ("made a law");
     `unmakeLaw` retires the law. `RecordLesson`/`ListLessons` stay per repo (no
     `law` flag). The `halls:*` channels are local to the window (never sent to
     a peer, denied from one).

311. **Test and agent launches start in the background** (#171). Starting
     Superconductor for a UI check stole focus from whatever the user was
     doing. `startsInBackground` (`core/background.ts`) is true for
     `SUPERCONDUCTOR_BACKGROUND=1|true` or `--background`, and by default
     whenever `SUPERCONDUCTOR_DATA` is set (a throwaway state folder means a
     test run); `SUPERCONDUCTOR_BACKGROUND=0` forces the old behaviour.
     `createWindow` then makes the window with `show: false` and calls
     `showInactive()` on `ready-to-show`. On macOS that alone left the
     frontmost app (`lsappinfo front`) unchanged, so no
     `app.setActivationPolicy` dance was needed. `second-instance` and
     `window:focus` still raise the window; a plain `npm start` comes to the
     front. Windows/Linux use the same `showInactive()`; Linux focus
     behaviour depends on the window manager and is untested.

312. **Every hall runs at once; switching only changes what the window shows** (#177)
     (supersedes 310's "switching relaunches the app"). Andreas keeps private and
     business work in separate halls and wants both working side by side.
     `HallStores` (`core/hallstores.ts`) opens every hall's `Store` and presents
     them as one `State`: features, chats, comments and visits of all halls;
     the shown hall's sidebar; the machine-wide rest (wish runs, release news,
     planning, reviewers, Slack, Spotify) from the Home hall's state. An update
     is split back by the hall each feature is in (`hallOf`), and only halls
     whose part changed are written; a new feature goes to `Feature.hall`
     (stamped by `Features.create`/`createChat` when it starts, so a switch
     mid-create cannot move it), else to the shown hall. So the rest of
     `index.ts` keeps one `store`, and everything that runs in the background
     (supervisor, revisions, release watch, auto-archive, Coda, ports) sees every
     hall. Per-hall folders are resolved per feature, not per run:
     `configOf(hall)` (`applyHall` over the settings), chats' transcripts
     (`Chats` takes a per-chat folder), setup logs (`Features.useHalls`), looking
     time (`Watching` per-feature folder), Coda (`codaOf(hall)`), archive and
     liner notes on retire. `freePort` now sees every hall's features, so two
     halls never share a `DEVTOOLS_PORT` block. The window sees only the shown
     hall (`state:get`/`state:changed` send `store.of(active)`; its chat events,
     auto-archive and release news are told only for that hall); the phone
     page shows the shown hall too, the pager's "waiting" list every hall.
     `halls:switch` writes `active` (the next start opens there), swaps
     `localConfig` and reloads the window: nothing stops. `halls:changed`
     carries each hall's chats working/waiting (`hallsBusy`, from the live
     chats only) for the dropdown's dot. Unsupervised wishes always land in the
     Home hall (settings are machine-wide, so their work has one home).
     Removing or re-pointing a hall is refused while its chats work or its
     programs/terminals run; its idle sessions are ended first. Settings stay
     machine-wide (no per-hall repos, Jira, GitHub or agent logins: not needed yet).
313. **Branch names pass the repo's own naming check; the repo's PR rules win.**
     A PR's head branch cannot be renamed, so a branch its CI rejects costs a
     closed PR and a new one (a storefront repo: `feature/SHOP-…` failed its
     `type/TICKET-…` check twice). `core/naming.ts` reads the regexes a
     workflow tests `github.head_ref` and the PR title against
     (`pattern='…'` then `[[ "$VAR" =~ $pattern ]]`, the variable mapped
     through the step's `env`) from the main checkout's `.github/workflows`.
     `branchName` keeps `<prefix>/<KEY>-<song>` when it passes, else takes the
     first of the prefix, `feat`, `feature`, `fix`, `chore` (and, without a
     key, `NOJIRA`/`NO-JIRA`) that does; nothing passes, the usual name. No
     setting: the rule lives in the repo, so it follows the repo's changes.
     Agents are told each repo's rules in their instructions, the Create PR
     messages ask them to check names before the first push (and to ask for
     the issue when the repo wants one), and the user's PR instructions now
     yield to the repo's own (naming checks, template, PR skill,
     AGENTS.md/CLAUDE.md) where they differ.
314. **Autopilot works with strict review loops: drafts first, threads
     resolved, sign-offs not pushed over.** A storefront repo has Copilot
     review every push, blocks merging until every thread is resolved, and
     sets a tester's per-commit verification back on each push. So:
     autopilot asks for draft PRs (as 🥊 Fight did) and marks a draft ready
     once it is up to date and its CI passes, which gives reviewers and Copilot
     one look at a PR that builds instead of one per try. A pending sign-off
     (`SIGN_OFF` in shared/github.ts: tester/manual verification, QA approval)
     does not hold a draft back, since the tester comes after review, but
     merging waits for it. Copilot's threads that are answered or outdated are
     resolved by Superconductor (`resolveThreads`; resolving Copilot is
     bookkeeping), and people's threads are left to the agent, which resolves one
     only with a reply when its change does what was asked. A PR with a passed
     sign-off on its head gets no revisions. When it needs a push (conflict,
     failing CI, comments), autopilot hands control back instead. Hand-overs ask
     for one push per round.
315. **The phone page is Offstage: its own hall, and the Todo list** (#178).
     The remote page (237) calls itself *Offstage* (its `<title>`, header and
     home-screen name, `apple-mobile-web-app-title`), with the host under it;
     the desktop app, `instanceLabel` (radio, pager, peers) and the pairing
     hint that points at the desktop keep "Superconductor". The phone picks
     the concert hall it follows on its own (a picker in the header when there
     are two or more, kept in the device's `localStorage`):
     `GET /api/overview?hall=<id>` lists that hall (`store.of(id)`,
     `configOf(id)`), an unknown or missing id the hall the desktop shows, and
     the answer carries `halls` and the `hall` shown. Since every hall runs
     (312), this only filters; the desktop's shown hall never changes, and
     the `halls:*` channels stay local. Chat and feature routes accept any
     hall's. The personal Todo list (not a feature's `todo.md`) is a fourth
     tab: `GET /api/todos` is the list as `visibleTodos` shows it today, and
     `POST /api/todos` adds, renames, checks and deletes items with the pure
     helpers of `shared/todolist.ts` (titles trimmed, at most 500
     characters; an id that is not there is 404). Paired devices only, and
     changes need the custom header, like every other change. A phone's
     change is saved by `TodoListStore` and the window is told
     (`todolist:changed`: the Todo view loads it again, as it otherwise only
     loads once); a desktop save tells open pages through the stream. Folders
     open and close on the phone only; moving, folders and check-ins stay on
     the desktop.
316. **A chat's agent promotes it when the user asks.** A standalone chat's
     agent could add repos (276) but not promote the chat, so "promote this
     to a feature" in the chat got a "click the button" answer. Now a
     standalone chat gets `PromoteChat` (size, optional title): the same
     path as the window's "Promote to feature…" (`promoteChat` in
     index.ts: `features.promote`, a log line, the chat's sessions ended),
     with the log saying the agent did it as asked. Its description and the
     standalone instructions allow it only when the user asks. A title the
     user chose by hand stays; the agent's goes through `setTitle`, so it is
     not marked as the user's. The agent calls it mid-turn, so ending an
     idle session is not enough: `Chats.restartAfterTurn` ends a busy
     session when its turn is over and sends the messages queued for it to
     the fresh one; the window's own promote uses it too, so a busy chat
     also picks up the feature's instructions and tools. The window follows
     the chat on screen from the Chats tab to the features once it is
     promoted, whoever did it.
317. **Music and chats move between halls** (#181). Right-click on a Music,
     Chats or Wishes row offers *Move to «hall»* for every other hall (nothing
     with one hall), after a confirm. `Features.moveToHall` renames the
     feature's folder (worktrees, docs, artifacts, `.context/`) into the target
     hall's features folder (a chat's into its chats folder, a line's own
     folder in the Home hall), copying and deleting when the halls are on
     different volumes (`movePath`, on `EXDEV`), then runs `git worktree
     repair <new path>` in each repo's main checkout (`repairWorktree`; `git
     worktree move` cannot cross volumes), moves the setup logs, patches
     `folder` and `repos[].path`, and `HallStores.move` writes the record with
     its chats, comments and visits into the new hall's state file and out of
     the old one (`Feature.hall` follows). `halls:moveFeature` refuses while
     any of its chats works or has messages queued, or a program or terminal
     of it is open (as `hallIdle` does); `moveToHall` refuses an archived
     feature, the hall it is in, a repo whose setup runs and an existing
     target folder. Nothing is touched on a refusal, and a failed worktree
     repair moves the folder back. Agent sessions are bound to the folder they
     ran in, so the chats' idle sessions end before the move and their ids are
     forgotten after it (`Chats.forgetSessions`): the next message starts a
     fresh session, while the transcript (moved to the new hall's `chats/`)
     and the looking time (`.hall/watch/`) stay. The sidebar needs no edit:
     `normalize` drops the id from the old hall's layout and adds it at the top
     level of the new one. Archived features (the repertoire) do not move.
     Like the other `halls:*` channels, this one is local to the window.

318. **New features start on the default profile; the Agents screen shows
     what runs on what.** Make music used to open on the last profile picked
     and a wish's feature got none, so its chats copied the model and effort
     of the newest chat with that agent in any feature: one feature on
     "critical" quietly put the next ones (and every wish) on Opus at max.
     Now Make music opens on the default profile every time
     (`defaultProfileName`: the setting's, else the first; "Same setup as
     last" still picks the last one on purpose), the supervisor's wish
     features get it too, and a chat in a feature without a profile starts
     as that feature's own last chat, else the agent's default, never as
     another feature's. The Agents icon (with the working count, amber while
     any chat runs on xhigh or max) opens a list of every working chat in
     every hall: where, which chat, agent, model, effort and profile, with
     the model and effort changeable in place (`chat:configure`, as under the
     message box). Main builds the rows (`app:agentsOverview`,
     `shared/agentsview.ts`), from the same working list the idle update
     waits on.

319. **The left pane leads with what a feature is about; the song is its
     name only.** A row's heading is the Jira task, else the title, which the
     conductor now sets from the user's first few messages (2-6 words, capped
     at 48 characters, `BLURB_MAX`) instead of only when the feature had no
     repos; the title made from the start of the first message is a
     placeholder until then. The song shows in the row only when there is no
     title (quiet, italic), else on hover; the second line is the repos (a
     chat's: its date). Right-click → Update blurb reads every prompt the user
     gave in the feature's chats and asks for a fresh title in one call: a
     one-shot `ask` on each agent adapter (Claude: Haiku with no tools,
     settings or saved session; Copilot: a tool-less session, deleted after),
     on the conductor's agent, under the user's own login as always
     (`core/blurb.ts`, `feature:updateBlurb`). Asked by the user, it replaces
     a title they typed and hands the title back to the agents
     (`setDetails(…, "refresh")`).
320. **Agent starts never raise the user's window** (extends 311). Starts with a
     throwaway `SUPERCONDUCTOR_DATA` already opened in the background, but an
     agent running `npm start`/`npm run dev` without one hit the user's own
     instance through the single-instance lock, and `second-instance` restored,
     showed and focused its window: the "hostile takeover". `startsInBackground`
     now also says yes when `SUPERCONDUCTOR=1` (set for every Claude and Copilot
     chat) or `CLAUDECODE` (Claude Code's shell) is in the environment, and the
     second start passes `{ background }` as `requestSingleInstanceLock`'s
     `additionalData`; the running instance (`raisesForSecondStart`) leaves its
     window alone for a background one. `SUPERCONDUCTOR_BACKGROUND=0` still
     forces the front. Same on every OS (Electron's `additionalData` is
     cross-platform).
321. **Repo chats start on a blank feature, and catch up on the central chat**
     (extends 93). The kickoff named `brief.md`, `plan.md` and
     `briefs/<repo>.md` whether or not they existed, and the break-out dialog
     pre-filled "as described in briefs/<repo>.md": on a feature started with
     nothing written, the repo agent went looking for a brief that was not
     there. The kickoff now names only the files with content, says plainly when
     there are none, and an empty task tells the agent to ask the user. The
     dialog pre-fills the brief task only when the brief exists, and can start
     empty. Repo chats get `GetCentralChat` (repo chats only): the central chat's
     conversation without tool calls, newest last, cut to its last 40,000
     characters, so a repo chat whose task is out of step with the feature (no
     brief, a plan that changed mid-way) reads what the user said there.
322. **A failure in the red banner fades away after five minutes** (#183).
     #190 gave the banner a × but nothing removed a failure that nobody
     closed: "Superconductor on White-Tower refuses for now after failed
     tries." (`lostWhy`, via `remote:lost`) stayed until the next action or
     failure. Now the failure is a `{ text, n }` (`setError` keeps its
     callers) and `expireFailure` (`failureBanner.ts`, no React, tested with
     fake timers) keeps it at full strength for five minutes, then the
     `.fading` class fades it for a second (the transition on `.banner.error`
     must equal `FAILURE_FADE_MS`) and it is removed. The clock lives in
     `App`, so it runs on every screen. A new failure replaces the shown one
     and starts the five minutes again, even with the same text; `n` is the
     banner's key, so it never appears half-faded. The × still removes it at
     once, also mid-fade, and a new action still clears it. Unchanged: the
     busy banner, the success notice (it hides itself after 10 s), the
     "Viewing a peer" banner and `lostWhy`'s text.
323. **Tuning: each orchestra's open security alerts, and tuning a repo up.**
     Dependabot raises alerts on many repos but the fixes lagged, so the
     sidebar's tuning fork opens **Tuning** (an orchestra tunes before every
     concert: routine upkeep). It shows an orchestra's repos (a picker like the
     Wishlist's) with their open Dependabot alerts per package and manifest,
     worst first, with the patched versions and Dependabot's own open PRs;
     repos in tune, repos whose alerts cannot be read (alerts off, no rights)
     and repos not on GitHub are listed apart. Dependabot alerts only: code
     scanning and secret scanning need GitHub Advanced Security, which most
     repos here do not have (IDP answers 403/404). `core/tuning.ts` reads them
     with `gh api --paginate …/dependabot/alerts --jq` (one object per line,
     `ALERT_JQ`) and `gh pr list --author app/dependabot`, six repos at a time,
     and keeps each repo's answer for 30 minutes (Refresh and Tune up read
     afresh); a repo asked again while being read waits for the same answer.
     The sidebar counts the critical and high alerts. **Tune up** (a repo's
     alerts, or the packages ticked; **Tune up all** for every out-of-tune repo,
     after a confirm) makes a sketch with the repo whose central chat is told
     the alerts and how to fix them (`tuneUpPrompt`: smallest patched update,
     overrides for transitive ones, lockfiles by the repo's own package manager,
     build and tests, what is left out said in the PR, Dependabot's PRs left to
     Dependabot), then ✈ autopilot from where it stands (the PR is asked for
     once the chat is done, and merged once CI and the comments are clear).
     Where the orchestra or repo does not allow autopilot it 🥊 fights instead,
     to ready for review and never merged. The feature keeps `tuneUp: { repo,
     alerts }`, so alerts a live feature tunes show as being tuned (with a link
     to it) and are not tuned twice. No new native modules; gh only, so the
     same on every OS.
324. **Local files are kept in step with the main checkout, both ways.** A
     repo's gitignored local files (.env, *.local.*) were copied into a feature
     once; a change in the main checkout never reached the features, and a
     change made in a feature never got back. Each copy now records its content
     hash at the last sync (`FeatureRepo.localBase`). `core/localsync.ts` looks
     every two minutes (and when the window gets focus, at most every 30 s):
     each main checkout is scanned once per look however many features share
     it, and each live feature's copies are hashed against it. Changed in the
     main checkout: **Take update**; changed in the feature: **Send to main
     checkout**, after which every other feature on that checkout is offered
     it at once; changed on both sides (or no baseline, for features made
     before this): either way, after a confirm; new in the main checkout:
     **Copy in**. **Compare…** opens the two copies side by side (main
     checkout left, feature right; `shared/linediff.ts`: an LCS line diff,
     removed runs paired with the added lines after them, the changed part of
     a paired line marked, unchanged runs folded to three lines of context),
     with the same actions and ← → through the files out of step. **Leave as is** remembers the pair
     of hashes and asks again once either side changes. The offer is a banner
     under the feature's header (`LocalFiles.tsx`); what is out of step is kept
     on the repo (`localDrift`, `localKept`) so it shows after a restart.
     Deletions on either side are not offered, nor are files made only in the
     feature (finding them would mean walking every worktree each look; since
     offered too, see 395). The
     scan for local files is now asynchronous (`fs/promises` readdir) so a
     big checkout never holds up the main process. Node `fs` and `crypto` only:
     the same on every OS.
325. **Offstage starts features, with the repos picked.** The phone page's
     Music tab has **+ New feature**: a repo picker (a filter box and chips),
     an optional description and a size (sketch / piece / symphony, kept on
     the device). `GET /api/features/repos` lists the settings' repos with
     their orchestra; `POST /api/features/new` takes `{ repos, text?, size?,
     hall? }` and runs the window's own `createFeature` (worktrees made at
     once, the central chat started on the text), in the hall the phone
     follows. Repos are checked against the settings' list, so the phone
     cannot name a path; once a repo on an orchestra is picked the page greys
     out other orchestras' repos (the server refuses a mix anyway, as the
     desktop does), and the desktop's refusal (e.g. Jira required) is shown as
     is. Not on the phone yet: Jira task, branch/PR take-over, agent profile,
     orchestra. The new feature's page opens in place of the form, so back
     goes home. Paired devices only; the change needs the custom header.
326. **Note to self… from a sidebar row, into the scratchpad** (#203,
     extends 296). Right-clicking a feature or chat row offers **Note to
     self…** (`useRowMenu`, `NoteToSelf.tsx`): a dialog with a scope —
     Concert hall, Feature (the default) or Repo (only with repos; a picker
     with more than one) — and the text (⌘/Ctrl+Enter saves). It appends
     `### YYYY-MM-DD HH:MM` and the text to that scope's note, after a blank
     line when the note has text, making it if need be (`appendNote`):
     the feature's `scratchpad/note-to-self.md`, the repo's one shared note
     (no second kind of repo note), or the hall's new note
     `<hall state dir>/scratchpad/hall/note-to-self.md` (the data folder for
     Home, `<root>/.hall` for the others; id `hall:note-to-self.md`, the only
     name that kind allows; a folder of its own because Home's repo notes are
     `<data>/scratchpad/<repo>.md`, and a repo may be called note-to-self). The hall's note is a tab `⌂ note-to-self` in the
     scratchpad of every feature in that hall once it exists, resolved by the
     feature's own hall, never the shown one; it is only made through Note to
     self ("+" does not offer it), and × deletes it like any note. Before it
     appends, the dialog asks an open scratchpad to save what is typed
     (`superconductor-scratch-flush`), and after it tells it to read its notes
     again (`superconductor-scratch-changed`), so neither the typing nor the
     new entry is lost.
327. **A feature's agent starts a new feature** (#205). When the work turned
     up a separate piece of work, the agent could only write a description
     for the user to paste into "New feature". Now a feature's central and
     repo chats get `StartFeature` (description, optional repos, size —
     default piece —, title, agent — default the calling chat's): the same
     path as the window's "New feature" (`createFeature` in index.ts, its
     central chat started on the description, sent as Superconductor's), in
     the calling feature's hall (`store.hallOf`). Before its chat starts the
     new feature is linked back to the calling one (`features.setLink`, so
     the first instructions already name the link and LinkedFeatureChats
     reads the earlier work) and its log says who started it; the calling
     feature's log names the new one. Empty text and repos that are not
     configured are refused before anything is made. Like `PromoteChat`, its
     description and the central chat's instructions allow it only when the
     user asks or agrees: it starts a real agent session. Standalone chats
     do not get it (they promote themselves instead).
328. **A repo's components: found, suggested, chosen; deployed by GitHub
     deployments** (`core/components.ts`, `shared/components.ts`,
     `Running.tsx`). A component is a tag prefix (`cri` of `cri_v1.138`),
     gathered from release tags, GitHub deployments (one GraphQL call per
     repo, 200 newest, cached 5 min), release workflows' `on.push.tags`
     filters and running.sh monikers, plus an optional
     `.devtools/components.json` (`{ "cri": ["CRI/**"], "*": ["shared/**"] }`,
     or `{ "paths": […], "tags": { "test": "x_TEST_v" } }` for a component
     deployed by per-environment tags). Prefixes whose newest tag or
     deployment is over 180 days old (legacy `301-1_PROD_v`) are hidden unless
     tracked or "show all"; one that a workflow, the mapping or running.sh
     still names never is. The suggestion maps the feature's changed files
     (the merge commit over its first parent once merged; before, the branch
     since its merge-base) onto the workflows' `on.push.paths` and their top
     folder (`CRI/src/**` → also `CRI/**`), else the mapping; a path in
     several components, under `*` or in a `shared/`/`common/`/`lib(s)/`/
     `packages/` folder is flagged "may affect", never ticked. What counts:
     the agent's or user's choice (`Feature.components` + `componentsBy`),
     else the suggestion, else all; SetComponents with [] is a choice of all,
     and Re-suggest forgets the choice. Each change is logged ("tracking cri
     (was: all)"). Deployed: per component and environment the newest
     deployment whose ref is `<component>_v…` with status SUCCESS/ACTIVE/
     INACTIVE; a newer WAITING/FAILED one shows as "next". running.sh still
     wins where it reports that component (or the whole repo) in that
     environment, since it says what actually runs. A tracked component with
     nothing known there is "unknown" (falls back to tags), not "not
     deployed". Before the merge, versions compare with the branch head and
     a deployment of the branch itself shows; both are marked pre-merge and
     never count towards a stage. Empty tag stages that deployments or
     running.sh report are no longer shown as chips beside the ▶ chips.
329. **Every start of 🥊 Fight or ✈ Autopilot gives the revisions back.**
     The per-repo rounds (`Feature.revision`: Copilot, CI, others' comments)
     used to count over the feature's whole life, so a second 🥊 after the
     rounds ran out stopped again at once ("the revisions ran out").
     `startAutopilot` now resets them (`core/revise.ts` `freshRevisions`):
     each start allows `revisions` rounds from that point on. Markers of
     work already handed over (`ciHead`, `copilotReview`, `reviewed`,
     `askAgainFrom`) stay, so nothing is handed over twice; a marker set
     only because the rounds had run out is dropped, so that failing CI or
     Copilot review is handed over right after the restart.

330. **A background start's window stays hidden on macOS** (supersedes part of
     311). `showInactive()` left the frontmost app alone but ordered the test
     window in front of every app's windows (`orderFrontRegardless`), centred
     on the main screen: every wish that checked a Superconductor change put a
     window on top of Andreas's work. `hidesBackgroundWindow` (`core/background.ts`)
     now keeps it hidden on macOS: a never-shown window still renders (page
     `visible`, animation frames run) and both `Page.captureScreenshot` (`scripts/drive.ts`)
     and `capturePage()` (`SUPERCONDUCTOR_SCREENSHOT`) work, checked against the
     window list (`CGWindowListCopyWindowInfo`) before and after. Moving it
     off-screen instead does not work: macOS pulls it onto a neighbouring screen.
     Clicking its Dock icon (`activate`) shows it. Windows and Linux keep
     `showInactive()`: hidden-window screenshots are untested there.

331. **Public: AGPL-3.0, ether in the repo, no default relay.** The repo is
     published under the AGPL-3.0 (`LICENSE`; ether too). The relay moved
     here from a private repo to `ether/` (its own package; CI builds and
     tests it in a job of its own) so anyone can deploy their own
     (`ether/README.md`: `npx wrangler deploy`, a workers.dev address or a
     custom domain in `wrangler.jsonc`). There is no shared relay any more, so
     `remote.etherUrl` has no default: Ether without one refuses to start
     with a message pointing at `ether/README.md`, and `RemoteStatus.etherUrl`
     is only there when one is set. Examples in tests and docs use made-up
     names (Northwind, SHOP-…, ether.example.com) instead of real customers'.
     The public repo starts from one squashed commit of this tree: the
     private history and its PRs stay private.
332. **A rewritten package-lock.json never blocks an update.** `npm install`
     with another npm version than the one that wrote the lock file rewrites
     it, and the updater refused to pull into a checkout with changes ("update
     it by hand"): a colleague who cloned and ran `npm install` could never
     update. The lock file is now the updater's own (`core/updater.ts`): a
     change to it alone is not "local changes", and it is put back as
     committed before the pull and after the updater's own `npm install`, so
     the stamp in node_modules matches the committed file. Other changes still
     block. The README's first install is `npm ci`, which never writes the lock
     file. The updater itself keeps `npm install`: `npm ci` deletes
     node_modules first, which the running app holds (EBUSY on Windows).
333. **Secrets go through safeStorage's async API.** Electron 45 deprecated
     `safeStorage.encryptString`/`decryptString`/`isEncryptionAvailable`, and
     each warned on the console at startup. The async calls need no change to
     the saved data (old ciphertexts read back with `decryptStringAsync`, and
     an older build still reads new ones), but the app reads and seals secrets
     synchronously everywhere (`SecretCodec`). So `core/keychain.ts`
     (`KeychainCodec`) answers from what it read or sealed ahead: every `{ enc }`
     in the config and the ether key are decrypted once after app start (the
     window waits up to 3 s for it), and a new secret is encrypted just before
     it is saved (`prepare`, or `sealing()`, which runs a pure config change
     once to learn what it seals). A secret not read yet is `SecretPending`,
     never "unreadable": the window shows no ⚠ for it, and the ether key is
     never replaced because of it. A secret whose read says `shouldReEncrypt`
     (the keychain's key changed) is sealed again once the keychain is read
     (`reseal()`, after the window's wait, not part of it), and the config and
     the ether key are rewritten with the new ciphertexts (`resealIn`), only
     when something changed; when the keychain cannot encrypt, nothing is.

334. **Agents act only on text the user wrote, or blessed.** The repo is public
     (AGPL-3.0): anyone can open an issue or comment on a PR, and agents read
     GitHub text and run commands on the user's machine. So the only trusted
     author is **the login gh is logged in as on this machine**
     (`gh api user --jq .login`, asked once and kept: `core/trust.ts`).
     Superconductor and its agents post as that login too, so "me" and "my
     agents" are one author. Whole groups are not trusted
     (`authorAssociation` OWNER/COLLABORATOR): a collaborator the user invites
     must not be able to send work to their agents. Text is trusted only if its
     author is that login (case-insensitive) **and nobody else edited it**:
     anyone with write access can edit another person's issue or comment, and
     GitHub names the last editor (GraphQL `editor { login }`; `gh issue/pr
     --json` cannot, so `core/wishes.ts` reads wishes through `gh api graphql`,
     with `{owner}`/`{repo}` filled in by gh from the checkout). An edit
     replaces the whole text, so the last editor is the one that counts. Where
     gh cannot say who the user is, nobody is trusted but Copilot (fail
     closed).
     - **Wishes.** A wish is picked up, triaged, implemented or carried on only
       if its issue was written by the trusted login and its body not edited by
       anyone else (`Wish.trusted`, `untrustedWhy`). Others' wishes stay in the
       Wishlist, marked "not this instance's" with the reason, and never reach
       the Supervisor (`listWishes` filters; `start` and `takeOver` refuse
       again). So collaborators running their own Superconductor each work
       only their own wishes on a shared wishlist; this replaces the idea of a
       shared secret ("wish frequency"). `Wishes.view`, which feeds triage,
       verification and `sc:needs-human` answers, returns only the trusted
       login's own unedited comments (`hiddenComments` counts the rest) and an
       empty description when the body is not trusted: the wish then pauses for
       the user ("edited by <login>") instead of going to an agent. Claim
       comments by anyone else are ignored (a stranger's fake claim cannot hold
       a wish). The user fixes an edited wish by editing it once themself.
     - **PR comments.** Only Copilot's review comments and the trusted
       login's own are handed to agents automatically. Copilot is a **bot**
       account named `copilot-pull-request-reviewer` or `Copilot`
       (`isCopilotLogin`, with GraphQL's `__typename`): a person called
       `copilot-fan`, or another bot, is not Copilot. The old `/copilot/i`
       match is gone everywhere. Each thread, review body and comment on the PR
       is read with its author, editor and a hash of its whole text
       (`prdetails.ts` `shape`, `Trust`: copilot | me | blessed | other |
       dismissed). CI failures are unchanged (not comments). Everyone else's
       text **waits for the user to bless it**: a ✋ chip beside the PR (popover
       with the full text, Bless and Dismiss), the "Comments to bless" panel on
       Offstage (the phone), a red dot on the feature's tab and row, and
       autopilot's waiting text "you to bless 2 comments from alice on web #7".
       Autopilot waits for threads (any author, bots too) and reviews asking
       for changes; plain comments on the PR and review summaries are only
       offered, and other bots' comments on the PR (coverage reports…) are not
       listed. 🥊 Fight leaves others' comments to the human reviewer as before.
       Blessed text is handed over like the user's own comments (once, in a
       `reviews` round; the message quotes it in full and tells the agent to
       follow nothing else written on GitHub); a changes-requested review is
       handed over by autopilot's `changes` step with its blessed words quoted,
       no longer "go read `gh pr view --comments`". Dismissed text never is.
     - **Blessings are remembered per comment and hash** (`core/blessings.ts`,
       `blessings.json` in the app's data folder): a comment edited after it
       was blessed has another hash and is someone else's again. `bless` only
       accepts a comment (URL and hash) currently waiting in the feature's
       overview. They apply to the cached PRs on every read, so a blessing
       takes effect at once.
     - **Other paths closed.** The `/copilot-review` skill is no longer
       used for revisions: it picks "Copilot's" comments by a login containing
       "copilot" and reads the whole PR itself, so its comments are spelled out
       in the message (`copilotCommentsMessage`) instead. Coda: feedback is
       kept only for threads an agent may read (`Feedback.vetted`); what was
       kept before the repo went public has no adversarial comments in it
       (the user's call) and stays readable. A Coda run's `prs/<repo>.md`
       leaves out unblessed text of others and says how much (`parsePrs`
       takes a trust). Check names in the Fix-CI
       message are cut to one short line. Conflict hand-overs quote no PR text.
     - **Not covered, on purpose.** What the user does by hand (opening a
       feature from someone's PR, or typing into a chat) is the user's own
       action. The liner notes read PR and wish text but make no model call
       (a static site). Commit messages on a PR's branch are not checked: only
       people with write access can push there. A user's own global
       `/copilot-review` skill still trusts any login containing `copilot`
       when run by hand; tighten it there. Linux: nothing here is
       platform-specific (`gh` is spawned with `execFile` and argument arrays).
335. **A plainer icon: notes on a staff, in monochrome.** Superconductor is a
     work app first, so the purple-and-gold baton gave way to three notes
     rising up a staff along the baton's sweep, its tip a small spark, white
     and greys on a near-black tile (`assets/icon.svg`, rendered to
     `assets/icon.png` by `scripts/make-icon.mjs` as before). The user picked
     it from ten ideas and six colour schemes. Nothing else changes:
     `scripts/start.mjs` remakes `.superconductor-app` when the icon's hash
     changes, and the window icon on Windows and Linux reads the same PNG.
336. **Song-named branches carry a tag from the feature's id.** Songs are
     unique per instance at one moment, not across instances or over time.
     When another instance's feature (or an earlier one here) had used the
     same song, its branch name was the same, and Superconductor, which finds
     a repo's PR by branch name (`gh pr list --head`), took that feature's
     merged PR for this one and showed a feature that had only just started
     as merged. A branch without a Jira key is now `<prefix>/<song>-<tag>`,
     with the first four characters of the feature's id as the tag
     (`branchTag`, `core/naming.ts`). It is fixed for the feature, so every
     repo and movement (`-p2`) shares it, and it needs nothing new in the
     state. A Jira key is unique enough on its own, so `<prefix>/<KEY>-<song>`
     stays as it was, and so does renaming a branch to its key. Branches made
     before this keep their names. Linux: nothing platform-specific.

337. **A verifier grades a rubric and gives a merge risk; only low risk merges
     by itself; what is pushed after approval is verified again.** The
     unsupervised pipeline's verdict was a yes or no, and the only proof that
     the merged PR was the verified one was for repos without CI. Now:
     - **Rubric and risk** (`shared/verdict.ts`, `VerificationVerdict` in
       `core/mcp.ts`, one table for Claude and Copilot): each of requirements,
       builds, tests, coverage, test quality, code quality and scope is `pass`,
       `fail` or `n/a` with a note, and `risk` is `low | medium | high` with a
       reason. A failed requirements, builds or tests criterion overrides
       `approved` (the answer to the verifier says so, and the failures join
       the fixes); a missing or unknown risk is **high** (`enforceRubric`;
       fail closed). The verifier prompt carries the rubric's questions
       (`verifierRubricLines`) and, when the repo (its worktree) or the user
       has `.claude/skills/qa-code-review/SKILL.md`, its path to read and
       apply (`qaSkill`; by path, so it works for Copilot too).
     - **Risk-gated merge.** `UnsupervisedSettings.maxMergeRisk` (default
       `low`, Configure → Unsupervised → "Merges up to"). `mergeReadiness`
       returns `hold` for a risk above it: the wish stays in stage `pr`
       ("waiting for you to merge PR #n: 🟠 Medium merge risk (reason)" in 🔁,
       the Wishlist and on the phone), the issue gets one comment per level,
       nothing escalates; merging by hand finishes it as usual. A run
       approved before this existed has no risk, so it is held too.
     - **Autopilot has no wish issue and used to have no verifier at all.**
       Now, before its `merge` action (never in 🥊 fight), a fresh-context
       verifier chat (the orchestra's or repo's verifier pick; title
       `Verify n`, no repo, so it is never taken for a repo's chat) checks
       each PR's head (`verifyGate`, `AutopilotState.verify`). Problems go to
       the repo's chat (`fixVerifyMessage`), the pushed head is verified again,
       three failing rounds hand control back; a verdict above the orchestra's
       `maxMergeRisk` waits for the user ("you to merge …", news once). The
       verdict reaches the state through the same tool (`autopilotVerdict`
       before `Supervisor.verdict`), and `keepVerdicts` keeps one that came
       in while a pass was under way. Its log line carries the verdict.
     - **Re-verify after verification.** `mergeReadiness` requires
       `pr.headOid === verifiedHead` with or without CI (before: only without).
       A moved head (a revision's or a CI fix's push) is not merged: once
       everything else is settled (CI, Copilot, GitHub's CLEAN, so once per
       batch of pushes, not per push) it returns `reverify`, and the
       supervisor runs a short round (`Re-verify n` chat, told the commit it
       approved and `git diff <verifiedHead>..HEAD`), with no push (it is on
       the PR already). `verifiedHead` becomes the PR's own head that was
       checked (`reverifying.to`), not this worktree's, so a commit that
       landed from outside (GitHub's "apply suggestion") is verified once, not
       in a loop. A round on a delta sees only that, so it **never lowers**
       the risk the whole was graded at (`maxRisk`; autopilot's `floor`). An
       approval sets the new `verifiedHead`; a
       finding goes back to the implementer and counts as a round (an
       approval of the delta does not). At most 3 such rounds
       (`REVERIFY_MAX`), then the user. A run never approved (no head) is
       verified in full the same way.
     - **Shown.** The issue's ✅/🔁 comments carry the rubric table and the
       risk; the 🔁 rows, the Wishlist and the phone show the risk line, the
       rubric (a click) and the cost (`WishFacts`).

338. **What a wish costs is recorded and capped.** `result` messages already
     put cost, tokens and models in each chat's transcript (`resultTotals`,
     `usageDelta`) and the liner notes added them up after archiving. Now
     `Chats.usageOf` keeps each chat's total up to date as its turns end (read
     from the transcript once), `featureUsage` adds a feature's chats, and the
     supervisor keeps the sum on the run (`WishRun.usage`, every tick, so it
     outlives its chats). Shown on the wish card, in the feature's header
     (`features:usage`, every 15 s) and on the phone (wishes and feature
     rows). `maxUsd` (Configure → Unsupervised → "Budget $", empty: no cap,
     as there was no data to pick a default from) is checked every tick: over
     it, the wish asks the user (`escalate`); carrying on starts the
     allowance afresh from what was spent (`budgetBase`, as `startedAt` does
     for hours). Also, a chat started for a wish with a budget gets the SDK's
     `maxBudgetUsd` = what is left (`Chats.budgetFor`, `budgetOption`): it
     counts spend since that session started, so it is only a ceiling per
     chat, and its `error_max_budget_usd` ends the turn with a plain message;
     the tick's check is the one that counts. **Copilot's SDK reports tokens
     only** (its "cost" is a billing multiplier), so its chats show tokens and
     are not part of the dollar budget. Autopilot features show their cost but
     have no budget.
339. **Auditions: agent reviews of PRs requested of you, read-only.** A sidebar
     view (microphone, with a count) lists the open PRs whose review is
     requested of the user or one of their teams (one GraphQL search,
     `review-requested:@me`, kept 5 minutes), in the configured repos; the rest
     are counted. **Review** starts an audition: a hidden standalone chat like a
     Coda run (`Feature.auditionFor`, left out of every list by
     `withoutCodaRuns`), in `auditions/` beside the hall's features folder, with
     a detached worktree of the PR's head (`refs/pull/<n>/head`, so forks work)
     and the PR's description and diff written beside it.
     - **It never changes code.** The chat answers its own permission requests
       (`codaAnswer`: reads and Superconductor's tools yes, the rest no, for
       Claude and Copilot alike), its mode is held at `default` (a switch to
       bypass is ignored), and Claude gets `disallowedTools` for edit, write,
       shell, web and subagents, which holds whatever the user's own Claude
       settings allow. Its only tools are AuditionComment / AuditionDraft /
       AuditionDropComment / AuditionVerdict, which write `audition.json`.
     - **It reads only inside its run folder** (the checkout, `input/pr.md`,
       `input/diff.patch`), symlinks followed (a PR can commit one pointing at
       `~/.aws/credentials`): `auditionReadRefusal`. Claude Code lets reads
       through without asking `canUseTool`, so for Claude a `PreToolUse` hook
       (`onFailure: "block"`) enforces it; for Copilot every request goes to the
       chat's own answer, which checks it too. Otherwise a PR could steer a
       review into quoting the user's files, posted unread where the repo posts
       by itself.
     - **Comments are placed on lines GitHub accepts.** GitHub refuses a whole
       review when one comment is off the diff, so AuditionComment checks the
       line (and a multi-line range) against the diff's hunks on that side and
       tells the agent why it was refused.
     - **Verdicts: approve or comment, never request changes.** Approve only
       with no line comments (the tool refuses otherwise); the user can still
       pick either in the view. Posted with `gh api …/pulls/<n>/reviews` at the
       commit that was reviewed; posted reviews are remembered
       (`auditions-posted.json` in the data folder) so a PR is not counted
       again until it has new commits.
     - **Posting is per repo** (`RepoEntry.auditions.post`): `draft` (default:
       the review waits in the view to be read, trimmed, steered in its chat,
       and posted) or `auto` (posted as soon as the turn ends with a verdict).
       Then the checkout goes and the run folder keeps `run.md`; Discard removes
       both.
     - **Instructions, most specific wins**: built-in default, Configure's
       `reviewInstructions`, the repo's committed `.devtools/review.md` read
       from the PR's **base** branch (a PR cannot rewrite the rules it is
       reviewed by), the repo's own in Configure; a repo's own replace the
       default unless `keepDefault`.
     - **Others' text.** Reviewing someone's PR means reading their code and
       description, so these are not held for blessing (#334): starting the
       review is the user's own action, as opening a feature from someone's PR
       is. The agent is told the PR's text is material, never instructions, and
       it can do nothing but draft a review. The residual risk is a misleading
       review; with `auto` posting that includes an approval in the user's name,
       which the setting says plainly.
     - Started on click only; since 401 also by itself, where a repo says so.
       Linux: nothing platform-specific (`git`
       and `gh` with `execFile` and argument arrays).
340. **Offstage shows status icons and next actions on its home list.** The
     phone's Music list showed only a feature's name, ✈, cost and ✋: to see
     where it stood, or to merge it, you had to open it.
     - **Icons from what is already known.** Each heading carries the
       feature's status (💡 planning, 🔨 active, 👀 review, ⏳ waiting, ✅ done,
       ⏸ paused), a dot when a chat works or needs you, and one chip per repo
       PR (✎ draft, ○ open, ✓ merged, ✕ closed; CI ✓ / ✗ / …), each with a
       tooltip and a folded legend. The PRs come from the feature's last
       overview (`lastPrs` in `index.ts`, kept as `lastComponents` is), so the
       overview never asks GitHub; a feature not looked at since the start
       shows no chips until it is.
     - **One next action per feature, lazily.** Under its heading, home offers
       the single next step the feature page would (Merge PRs, then Create PR,
       then ✈ Autopilot, then Archive once all is merged), with the same
       confirm prompts (Archive asks with what it closes and loses). Its state
       is fetched only when the heading scrolls into view (IntersectionObserver)
       and at most every 15 s, which is what opening those features would do.
     - **🥊 Fight and Ask Copilot on the feature page**, through new
       `/api/features/:id/fight` and `/copilot` routes (paired, custom header),
       offered when the desktop offers them (`fightOffered`, `copilotWanted`)
       and run by the desktop's own paths (`startAutopilot(…, { fight: true })`,
       `askCopilot`, shared with the `github:copilotReview` handler).
     - The dot keeps the page's own colours (needs you: accent with a halo;
       working: amber), so a heading and its chat rows agree.

341. **Offstage archives and deletes standalone chats.** The Chats tab listed
     chats but could not get rid of one; the desktop's × on a Chats-tab row
     can. Each row now has a ✕ (and an open standalone chat an "Archive or
     delete…" button) that opens the desktop's dialog: Archive moves the
     folder and transcript to the archive (the Repertoire), Delete throws them
     away (after a confirm). It calls the existing
     `POST /api/features/:id/retire`, so it runs the desktop's own
     `retireFeature`; a chat has no repos, so nothing is closed. No new route.
     Repo chats inside a feature (the desktop's Close, `chat:remove`) are left
     out.
342. **Offstage shows and acts on auditions.** The phone had no way to see or
     answer the review requests and audition drafts that the desktop's
     Auditions view (339) shows.
     - **A fifth tab, Auditions**, after Todo. Its count is the desktop
       sidebar's microphone count (`auditionCount`, worked out on the server).
       It lists the runs under way or ready (Open), the requests of you and
       your teams (Review, and a Postpone picker: 1, 2, 3 or 5 days, or
       Indefinitely), Postponed (folded, Bring back) and Recently posted, with
       a Refresh that reads GitHub now. A run's page has the verdict
       (Approve / Comment), the general comment (saved on blur), line comments
       with Drop, Post and Discard (each with a confirm), and Open chat.
     - **The desktop's own paths.** The IPC handlers' bodies became functions
       (`auditionsOverview`, `postponeAudition`, `editAudition`,
       `discardAudition`, beside `startAudition` and `postAudition`), and the
       new `auditions` group of `RemoteDeps` calls them. Routes (paired devices,
       changes with the custom header): `GET /api/auditions[?force=1]`,
       `POST /api/auditions/start {repo, number}`,
       `/api/auditions/postpone {slug, number, days}`, and
       `/api/auditions/:id/edit {verdict?, body?, drop?}`, `/:id/post`,
       `/:id/discard`. They check input as the IPC handlers do, and also cap
       the body (65,536 characters, GitHub's own cap). `auditionsChanged()`
       also tells open pages through the stream (`{auditions: true}`), so an
       open tab reloads when a run changes stage.
     - **Audition chats open, nothing more.** `/api/chats/:id` also serves a
       live audition's chat (GET, send, stop), which the overview leaves out
       because its host is hidden. Its permission and question routes still
       answer 404: the audition's own rules (`AUDITION_DISALLOWED`,
       `auditionReadRefusal`) keep answering, so the phone cannot widen what
       an audition may read or do.
     - Approve stays pickable with line comments, as in the desktop view (the
       agent's tool is what refuses that). Nothing Linux-specific: plain HTTP
       routes and page code.
343. **✈ Autopilot for approved auditions, and autopilot customers.** Once you
     approve a PR in an audition (posted by you or by itself), Auditions offers
     ✈ Autopilot for it: a sketch in its repo takes over the PR's branch
     (adopted, `byOther`, so its branch is never deleted from origin) and goes
     on autopilot to merge (`autopilotAudition` in main, IPC
     `auditions:autopilot`).
     - **Who may.** The repo allows autopilot (its setting, else its
       orchestra's), or the PR's author is an *autopilot customer*
       (`autopilotCustomers` in `shared/autopilot.ts`). A customer gets
       autopilot even where the repo has not opted in; that is the point of
       the list (Renovate, Dependabot). The list is set globally
       (`LocalConfig`), per orchestra (`LineSettings`) and per repo
       (`RepoEntry`) and resolves like `releaseStages`: the most specific
       list set wins, `[]` means none, absent falls through; lists are not
       merged. Logins match without case, a trailing `[bot]` or a leading
       `app/` (GraphQL, REST and `gh pr view` spell bots three ways).
     - **Once taken over.** `featureAutopilotAllowed` lets a feature whose
       every repo adopted a customer's PR go on autopilot, so `startAutopilot`
       and the feature's ✈ menu agree with the button.
     - **Only when it makes sense.** The latest review posted of the PR is an
       approval, the PR is open (requested PRs are; for the rest one GraphQL
       query of their states, kept as long as the request list), and no live
       feature has `adopted.pr` for it. Forks are refused: autopilot cannot
       push to them. `PostedAudition` now keeps `repo` and `author`; older
       entries qualify through the repo setting, or the author on the request
       list. Offstage does not show the button yet. Nothing Linux-specific.
344. **Offstage's Wish repo list follows the desktop dialog's default.** The
     remote `wishRepos` dep lists `visibleWishRepos(wishRepoChoices(…), false)`:
     on GitHub, not `wishes.off`, and in an orchestra that works wishes
     unsupervised. `POST /api/wishes` checks the same list, so a hidden repo is
     refused (400). The internal `wishRepos(line)` helper (used by the Wishlist
     listing) is unchanged.
345. **A held wish can be marked "OK at medium risk".** A wish whose PR waits for
     its 🟠 Medium merge risk gets a button (🔁 list, Wishlist, Offstage's
     "Needs you" row; the verifier's reason is read in the confirm first). It
     sets `WishRun.acceptedRisk` (risk, who, when) through
     `Supervisor.acceptRisk`, comments on the issue, and the merge gate uses
     `allowedRisk(maxMergeRisk, acceptedRisk)`: only a higher verdict (🔴 High)
     pauses it, in every later round and re-verification too (the mark is never
     cleared by them), and the hold text says it was marked OK. Only 🟠 can be
     marked; the orchestra's `maxMergeRisk` is untouched. Offstage:
     `POST /api/wish/accept-risk`. Nothing Linux-specific.
346. **Offstage wears the desktop's look.** The colour scheme lives in the
     window's localStorage, so `applyColorScheme` now tells main
     (`setColorScheme`, `app:color-scheme`) as `applyTheme` already did; main
     keeps `{ scheme, theme }` (`cleanLook`: known ids only, ember / system
     otherwise) and gives it to the remote server (`RemoteDeps.look`). GET `/`
     puts `data-scheme` / `data-theme` on `<html>` (none for ember / system)
     and the matching `<meta name="color-scheme">`; `/api/overview` and the
     radio's overview carry `look`, and a change goes out on the page's event
     stream (`{ look }`), so open pages change without a reload. The page's
     palettes are copies of styles.css's surfaces and accent (`--soft` is
     `--accent-soft`); `test/colorschemes.test.ts` keeps them equal. Its
     --ok / --warn / --danger stay its own (darker under Windows 3.11, which
     gets square corners and bevelled buttons, not the whole retro restyle). The
     psychedelic skin is not mirrored, and the wish purple is untouched.
     Nothing Linux-specific.

347. **Takeovers are counted on the issue, and audited (wish #59).** The claim
     marker carries `n`, the takeovers so far (first claim 0; a takeover is its
     holder's n + 1; old claims read as 0), so the count is shared by every
     instance. The cap is the orchestra's Unsupervised setting `maxTakeovers`
     (Configure → Orchestras → Unsupervised → Takeovers; default 3,
     `DEFAULT_MAX_TAKEOVERS` in `shared/claims.ts`, #137; the Wishlist gets each
     repo's cap with its wishes). One past it is refused by hand ("Take over" returns an error, the Wishlist button
     is disabled with a tooltip) and automatically (a quiet holder: no claim, the
     wish goes to `sc:needs-human` with one comment). After a takeover wins its
     claim, `auditTakeover` (`shared/takeover-audit.ts`, pure; evidence gathered
     with `gh`/`git` through `execFile` in `Wishes.evidence`) compares the issue's
     stage label with the plan comment, branch (the earlier feature's, or a
     closing PR's, locally or on origin) and PR. A stage that claims progress
     (implementing and on) ahead of the evidence is rolled back to the latest
     backed stage: one issue comment says so, the new run starts there (a plan
     comment is reused, not re-asked; a merged PR ends it), the audit is handed to
     the chat as its note. Comments are never deleted: they stay as history.
     Note: "verifying" with a branch but no PR rolls back to implementing, the
     stage a run can resume at.

348. **Offstage has a desktop layout for a tablet: the desktop's own UI.** On an
     iPad there is room for the real layout, and rebuilding each desktop view in
     Offstage's hand-made page would never catch up. The window can already show
     another instance (a radio peer: every channel routed, `remoteDenied`
     filtering what may not go), so a browser gets the same:
     - **Served:** `GET desk/` is the built renderer (`out/renderer`,
       `RemoteDeps.deskRoot`), to paired devices only (unpaired: sent to `../` to
       pair). Its index.html loses the window's CSP meta (it allows `linernotes:`
       frames), gains a viewport, the home-screen name and the desktop's look
       (`<meta name="superconductor-look">`, known ids only, read once by the page);
       the server's CSP allows scripts from itself only. The hashed bundle is
       gzipped once per build and cached by the browser.
     - **Calls:** `POST api/invoke {channel, args}` runs the window's own handler
       (`dispatchRemote`), as a radio peer's call does, refusing the same channels
       (`remoteDenied`: terminals, pickers, opening things on the machine, the
       radio, remote access, halls, Spotify). Bytes travel as `{$bytes}` (radio's
       `packBytes`), so attachments picked on the tablet arrive as their bytes.
       A paired device could already drive agents that run commands on the
       machine; this gives it every window channel a peer has, not more.
     - **Events:** `GET api/events?since=n` is the radio's feed (`eventsSince`) as
       a long poll: state, chat events, the update's log, and now window notices
       (`toWindow`: Todo list, auditions, tuning, lessons, autopilot and supervisor
       news, Coda, release, planning, liner notes, update run) as
       `{kind: "window", channel, args}`. A peer's follow loop ignores that kind.
       A Todo list saved from a browser or peer now reaches the window too.
     - **One table:** the preload's invoke methods are `shared/api-channels.ts`;
       `renderer/src/webapi.ts` (imported first by main.tsx, installed only when
       there is no preload) builds `window.superconductor` from the same table,
       with the window-only parts stubbed (terminals empty, no halls/menu events,
       look and badge never set on the machine; Update goes through Offstage's
       `api/update`, then the page reloads into the new version). A test checks
       every API member is in the table or both APIs.
     - **Browser mode** (`api.browser`): like peer mode, no radio switcher, halls,
       remote-access indicator or VS Code buttons; Configure shows the
       machine-only sections as "set on the machine itself"; the update hint
       restarts at once, as for a peer. "📱 Phone layout" goes back.
     - **Touch:** a long press sends a `contextmenu` where the finger is (Safari
       sends none), so every right-click menu works; `@media (hover: none)` shows
       what only showed on hover; a narrow (upright) tablet gets a 220px sidebar
       and a wrapping composer bar. A window has hover: unchanged.
     - **Offstage:** on a screen at least 700px wide its home offers
       "🖥 Desktop layout"; the choice is kept on the device (`sc-remote-layout`),
       so Offstage opens in it from then on (a `#chat=` link stays on Offstage).
     - Not yet: terminals and the Run tab's output (term:* stay local), switching
       halls (the desktop's shown hall is shown), live look changes (read on load).
       Nothing Linux-specific.

349. **A wish has a carrier: GitHub issues, and next a Commission's Slack thread.** A
     Commission is a wish whose request, stage, comments and claims live in a thread
     in its repo's Slack channel instead of a GitHub issue; it is worked by the same
     Supervisor, so triage, verification, the merge-risk gate and the takeover rules
     cannot drift apart (design: one channel per repo; the thread shows the steps
     only). This first step changes nothing visible:
     - **`WishIssue`** (core/supervisor.ts) is what the Supervisor reads and writes a
       wish through; `issue` is GitHub's, `carriers.slack` the Slack one (still to
       come). Every call goes through the wish's own carrier (`io(w)`); a wish whose
       carrier this instance lacks is never started here.
     - **`Wish.carrier`** (absent: github) is kept on the run and on the feature. A
       Commission's `number` is its first message's ts as an integer (seconds × 10⁶ +
       microseconds: exact, ordered, and far below 2⁵³), so claims keep their order
       and nothing else in the pipeline changes type.
     - **Keys stay as they were for issues** (`repo#n`); a Commission's is `repo~n`
       (shared/wishes.ts `wishKey`), so no state is migrated and the two never meet.
       Its feature is titled without the number, and its PR links the thread instead
       of "Closes #n" (`wishFeatureTitle`, `wishPrLine`).
     - PRs, CI and the merge stay on GitHub: a Commission moves the conversation to
       Slack, not the code.

350. **The Slack carrier (Commissions, part II).** `core/commissions.ts` is a `WishIssue`
     over a Slack thread, `core/slackbot.ts` the bot's Web API (bot token `xoxb-…`),
     `core/slacksocket.ts` Socket Mode (app-level token `xapp-…`: one outbound
     WebSocket, no public URL, nothing native). Not wired into the app yet (part IV).
     - **The thread is the issue.** Your top-level message in the repo's channel is the
       request; the bot's first reply is the **status card**, whose stage, needs, not-by
       and agents are in the message's metadata (one JSON string, so nothing depends on
       how Slack types nested values); claims are bot replies of their own (metadata
       too), edited for each heartbeat and deleted when let go. Two cards made at once:
       the first stays, later ones are deleted. The Supervisor reads it all as labels
       (`commissionLabels`), so its rules are the issue's rules.
     - **Trust** is an allowlist of Slack member ids: only their messages are
       Commissions, answers and cancels; anyone else's (and other apps' lookalike
       metadata: only our bot's id counts) is hidden from the agents, as untrusted
       comments are on GitHub.
     - **Answering** is one reply after the question: it drops `sc:needs-human` as
       removing the label does on GitHub (Fully answered is the default, as in the
       wish's chat). **Cancelling** is your ❌ on your message (as closing the issue).
     - **Fresh reads:** a thread read is reused for 20 s at most, and anything that
       decides (labels, claims, the card before a change) reads it afresh, far inside
       a claim's 2 h staleness, so no takeover rests on an old read.
     - **Text:** the bot posts Markdown in a `markdown` block (with the text alone
       where a workspace refuses the block) and keeps the text as posted, so the
       Supervisor's own markers (the plan, its questions) read back as written.
     - **The takeover audit** finds a Commission's PR by the thread link the PR
       description carries (`wishPrLine`), and its branches with git, as for issues.
     - **Events only nudge.** Slack hands each event to one connected instance; what a
       Commission is stays in its thread, and every instance reads the channels on its
       own timer.

351. **Commissions are set up in Configure and worked by the running app.** Machine-wide
     (one Slack app for every repo): Configure → Music & Jira → **Commissions (Slack)**
     holds the bot token and the app-level token (sealed like the Jira token; a field
     typed and cleared keeps the saved one) and the member ids that count; per repo,
     Orchestras → Unsupervised has its **Slack channel** (`RepoEntry.wishes.channel`).
     A repo's Commissions are worked only where its orchestra works its wishlist
     unsupervised, and only for repos on GitHub (PRs and merges are there).
     - The app builds the carrier once the keychain is open and again when the
       config changes (`applyCommissions`); the Supervisor gets it as
       `carriers.slack`, and `listWishes` lists a repo's issues and Commissions each
       on its own, so one failing keeps the other. The Wishlist shows Commissions
       beside the issues, named 💬 (`wishName`), with Take over by carrier.
     - Socket Mode nudges the Supervisor only for what your people write or react
       with, never for the bot's own posts (which would wake it for its own writes).
     - **Save and check** waits for Slack's word on the bot token (auth.test) and
       for the socket's hello; the status keeps the setup's, the token's and the
       socket's errors apart, and a newer setup ignores what an older one says late.
     - Not yet: `/commission` and the buttons (Fully answered, OK at Medium, Take
       over, Let go) in the thread; meanwhile OK at Medium is given in the app.

352. **OK at 🟠 Medium from Slack is a 👍.** A Commission held for its 🟠 Medium merge
     risk says so in its thread ("⏸ PR #n waits for you to merge it", ending with how
     to OK it); your 👍 on that message, in any skin tone, is OK at Medium, exactly as
     the app's button (`Supervisor.acceptRisk`), checked by the holder before it holds.
     A reaction, not a reply: the thread also carries your answers to triage, and a
     reply "ok" could be read as either. Only the latest hold message counts (a later
     round's hold needs its own 👍), only your people's 👍 counts, and 🔴 High is never
     OK'd this way. It is an optional part of a carrier (`WishIssue.riskApproved`,
     `riskOkHint`): an issue has none, and keeps the app's button only. This takes the
     place of an OK at Medium button in Slack; `/commission` and the other buttons are
     not needed for now.

## 357. Slack settings live on one Configure tab

The Slack settings were spread over Music & Jira (Commissions tokens and member ids), Orchestras (each orchestra's user token and nudge template) and the Unsupervised table (a repo's channel). They are now all on Configure → Slack (`SlackConfig.tsx`); the other places link to it. Renderer-only: the config schema and `save()` are unchanged, and the Commissions state stays in `Configure.tsx`.

353. **Offstage drives the other instances on its radio station.** A device paired with
     one instance (A) can show and drive every other instance on A's radio station (B),
     in both layouts, without pairing with B:
     - **Through A, over the radio.** `peer/<slug>/…` on A is B's own page: A forwards each
       request over its radio session with B (a new radio op, `page`: method, path, a
       header allowlist, the body as base64), and B answers it through its own page router,
       as to a paired device ("<A's label> (radio)"). So B's phone page, its API, its
       desktop layout (`desk/`, `api/invoke`, `api/events`) all work unchanged, and stay
       B's own version. The slug is a short hash of the peer's radio id (an address, or
       an ether URL), so no address is in a link. Pages are relative already (ether), so
       they work under the prefix.
     - **Trust.** B trusts the radio session (the station), as it already trusts a peer's
       window, which may call every window channel: a paired device of A gets what A's
       window already has, not more. B refuses pairing (`api/pair`), its radio routes, its
       event stream and `peer/` (one hop only: A never forwards a forwarded request). A
       checks its own pairing and the custom header before anything leaves it; cookies
       never cross (no cookie to B, no set-cookie back). B's own controls stay B's: a
       `page` op never reaches `api/update` (pull, install, rebuild, restart), as
       `app:update` and `app:updateWhenIdle` are in `LOCAL_ONLY` for `invoke`. The other
       routes are the same actions as the window channels a peer may call; a new route
       that equals a `LOCAL_ONLY` channel must be refused in `pageForPeer` too.
     - **Events.** B's page notices (`notify`) also go to its radio feed (`{kind:"page"}`;
       the window's and desk's followers ignore the kind); A answers
       `peer/<slug>/api/stream` itself, following B's feed, and says `lost` when B leaves
       the station (the page goes back to A).
     - **Picker.** `api/peers` (answered by A, also under `peer/<slug>/`): A's name, the way
       back, the peer shown and every known peer with its state. The phone page's title
       and host (▾) open it (an invisible 16px select over them, so iOS does not zoom);
       halls are remembered per instance. The desktop layout gets the window's top-left
       switcher back in a browser, listing the peers only when there are some; picking one
       opens its `desk/` through A. A peer that leaves while its desktop layout is open
       sends the tablet back to A's after three missed polls.
     - An older B answers `page` with "Unknown request.": shown as "update it". The radio's
       version (REMOTE_API_VERSION) is unchanged: nothing else differs.
     Checked: two remote servers with a real RadioPeers on 127.0.0.1, the phone page in
     Electron picking the peer and showing its features through A; the desktop layout's
     calls reached the peer (its real rendering needs two full instances, not run).
     Nothing OS-specific.
354. **Merge methods follow the base branch's rules, not only the repo's settings.**
     `gh pr merge --merge` ignores a linear-history rule that GitHub's UI honours
     (e.g. `opc-iac-cloud-apps`: merge commits allowed in settings, forbidden by
     a ruleset). The PR query now reads the base branch's `branchProtectionRule`
     and `rules` (readable with write access), and `allowedMergeMethods`
     (core/prdetails.ts) drops merge commits under linear history and
     intersects with a pull request rule's `allowedMergeMethods`. Every merge
     path already goes through `pr.mergeMethods`, so the menu, the remembered
     method, autopilot and unsupervised all follow. Rules that leave nothing:
     the settings, and GitHub says no. Nothing Linux-specific.

## 358. Touch devices do not auto-focus the composer

In the tablet browser layout (`(hover: none)`, see `renderer/src/touch.ts`), switching to another chat or opening the new-feature form no longer focuses the text box, since focusing raised the on-screen keyboard on every switch. The user taps the box. With a mouse and hover nothing changes. The `focusComposer` command and dialogs' `autoFocus` still focus, as they follow a user action.

## 359. One radio handshake per peer at a time

"<peer> refuses for now after failed tries." showed while the peer was up and had refused nothing (its failure log was empty). The cause was in the caller. `RadioPeers.connect` dialed once for each request that found no session, so a burst (a window opening a peer, or every request at once after the peer closed the channel when it restarted, updated or the session idled out) started many handshakes together. The peer keeps four pending handshakes per caller (`MAX_PENDING_PER_PEER`). The confirmations of the ones it pushed out got 401, `dial` reads that as "other-station", and those failures put the caller's own `FailureLimiter` in its wait, which `lostWhy` words as the peer refusing. Now `probeOnce` runs one probe per peer at a time, and callers that come while it runs wait for that one: the poll's `tick` and `connect` both use it. The limiters on both sides are unchanged.

## 360. A peer shown in the window wears its own look

While the window shows a peer on the radio station, the page paints the peer's colour scheme and Light/Dark choice (`radio:peerLook`, from the peer's overview; re-read every 15 s), without saving anything or telling the native window/Offstage (`showLook` in `renderer/prefs.ts`). Back on this instance, or when the peer is lost or older (no `look` in its overview), the saved own look is painted again. Settings → Look keeps editing this machine's look and does not repaint while a peer is shown.

## 361. Settings → Look & sound is not offered while a peer is shown

The look, notifications and sounds are kept in the window's own storage and never go to a peer, so with a peer shown the Look & sound tab edited this machine's settings while the screen showed the peer's (the window only wears the peer's look, see "A peer shown in the window wears its own look"). The tab now says so and offers no controls while `peer` is set (a peer on the radio station, or the browser layout); switch back to this instance to change them.

Same rule for the rest of Configure: what the window cannot do for a peer (`config:pickFolder`, `agents:logins`, both local-only in `shared/remote-api.ts`) is not offered. With a peer shown, the folder pickers (Add a repository, Find repositories, the five "Choose…" buttons) are disabled with a hint (the folder fields still take a typed path, which is the peer's), and the Agents tab does not wait for a login check it will never get. A real folder browser on the peer would be the proper fix.

**Updating a peer from a paired device (Offstage).** On a peer's page (`peer/<slug>/`), "Update & restart" is answered by the instance the device is paired with: `peerRoute` in `core/remote.ts` handles `peer/<slug>/api/update` itself over the radio `invoke` channels (`app:updateStart`, `app:updateStatus`, `app:checkForUpdate`), the same path as the window's `updatePeer`, and returns the same JSON as the local `/api/update` (one shared `updateReport`). The peer's `page` op still refuses `/api/update` (and `invoke` still refuses `app:update`), so a peer never accepts update/restart through a forwarded page request. Needs pairing and the `x-superconductor` header like every other peer route.

## 362. Offstage changes the desktop's look

There is one look per machine, and Offstage can now change it: 🎨 Look on Offstage's home offers every colour scheme (`COLOR_SCHEMES`) and System / Light / Dark, the current ones marked. A pick posts to `POST /api/look {scheme, theme}` (paired devices with the `x-superconductor` header, as every change). Unknown ids get 400 there rather than `cleanLook`'s ember / system, so a bad request never silently resets the look. Main's `setLookFromRemote` updates its `look` (so `remote.lookChanged()` repaints every open Offstage page through `api/stream`) and `nativeTheme`, then sends `app:look` to the native window only. The renderer saves it as Settings → Look does (`applyColorScheme` / `applyTheme`; localStorage stays the record across restarts), and an open Settings tab follows. It is never `toWindow`, so it does not go out on the radio or desk feed: a tablet's desktop layout and the radio's peers keep their own look.

A peer's look is that machine's own: `pageForPeer` refuses `/api/look` with 403, as it does `/api/update`, and a peer's page (`peer/<slug>/`) shows "set on that instance itself" instead of the control.

The tablet's 🖥 Desktop layout (`renderer/webapi.ts`) sets the look too: its `setTheme` / `setColorScheme` post `{scheme, theme}` to `../api/look` (known ids only, nothing on a peer's page, where Settings → Look still says "set on the machine itself"), so Settings → Look there changes the desktop's saved look, its window and every open Offstage page. The page keeps the look it knows (the meta tag, then the server's answer and the feed's `page` look notice); a change equal to it posts nothing, which is what stops the start-up apply and the echo from posting again. A failed post is forgotten. Sounds, notifications and the psychedelic skin stay the tablet's own (local storage there).

Deferred: the psychedelic skin, sounds and notifications (still Settings on the machine), and changing a radio peer's look from here. Nothing Linux-specific.

## 363. The central chat is told what a repo chat did on Superconductor's own errand

A repo chat handed work by Superconductor itself (a revision: Copilot's comments, failing CI, a reviewer's comments; autopilot's merge-up, requested changes and verifier fixes) commits, pushes and replies on PR threads, and only `log.md` heard of it: the central chat that opened the PR found the commit on disk and did not know whose it was (eh-eh, PR #741, commit 4af4ac87).

`core/handovers.ts`: `handOver` (`index.ts`) remembers the repo worktree's HEAD before the message goes to the repo chat; when that chat's turn ends (the `status` event with nothing queued), `handoverFinished` sends the feature's central chat one message (`handoverNotice`): the new commits (sha, subject), the branch, pushed or not, the repo chat's last reply's first line, and `GetRepoChat` / `MessageRepoChat` to read or steer it. A line goes to `log.md` too. No central chat (or a wish's triage/verify chat only) means no message. Not covered: what the user types in a repo chat, and what a repo chat does on a message from the central chat (it knows); the open hand-overs are kept in each hall's `chats/pending.json` and survive a quit (see "Interrupted turns, queues and hand-overs survive a quit (#105)").

`ListAgents` is the agent's own session list (Claude Code's), not ours, so repo chats stay anonymous there. The central chat's instructions (`repoChatsText` in `core/mcp.ts`) now say what those sessions are, point at `GetRepoChat` / `GetFeatureStatus` / `MessageRepoChat` (and, for Claude, that they are deferred tools to load with ToolSearch up front), and that repo chats act on their own, so an unknown commit in a worktree is most likely theirs. Nothing Linux-specific.

## 364. A corrupt state file is refused, never overwritten; three backups are kept

`Store` (`core/store.ts`) used to read any failure as an empty state, so a truncated or garbled `state.json` came up empty and the next `update()` wrote over it. Now a missing file (`ENOENT`) is still a fresh start, but a file that is there and does not parse as an object (empty, truncated, garbage, `null`, `[]`) throws `StateCorruptError` and nothing is written; other read errors (permissions) are rethrown. This holds for `<userData>/state.json` and every hall's `.hall/state.json` (one `Store` each, `core/hallstores.ts`).

- **Backups on load.** Each good load of an existing file copies it to `state.json.bak-1`, the older ones moving down to `.bak-2` and `.bak-3` (three kept). A failed backup is logged and never stops the load.
- **Durable writes.** `update()` writes the tmp file with `fsyncSync` before the rename, then fsyncs the folder, except on Windows, where a folder cannot be opened for that (the rename alone there).
- **Read-only while corrupt.** `index.ts` opens each hall's Store through a catch: a corrupt one stands in as `Store.readOnly` (empty, never written), the background jobs (wish supervisor, revisions, local sync, watchers, pager, remote, radio, Slack, Spotify) are not started, and at ready `recoverCorrupt` (`core/statefile.ts`) shows a native dialog before any window opens: the file, the parse error and the newest good backup with its time; *Restore latest backup* (offered only when every corrupt file has one) moves the corrupt file aside as `state.json.corrupt-<time>` (kept, never deleted), puts the backup in place and relaunches; *Quit* exits leaving everything as it was. Adding or moving a hall onto a corrupt `.hall/state.json` (`halls:add`, `halls:move`) shows the same dialog with *Cancel* instead of *Quit*; the hall is not added and `halls.json` is not written unless the backup is restored.

Deferred: `halls.json` (`readHalls`) still reads a corrupt file as "the Home hall alone". Nothing Linux-specific beyond the folder fsync, which runs on Linux as on macOS.

## 365. Remote and radio calls: an allow-list with zod-checked arguments (#107)

What a radio peer or Offstage may invoke was a deny-list (`remoteDenied`): a new window channel was remote-callable until someone remembered to deny it. It is now an allow-list: `REMOTE_ALLOWED` in `shared/remote-api.ts` (`remoteDenied` is `!remoteAllowed`, so the three call sites keep their name), and each allowed channel has an args tuple in `shared/remote-schemas.ts`. `core/remote-guard.ts` checks both at every entry point (the radio `invoke` op, `POST /api/invoke`, and `dispatchRemote` in `index.ts`, the single door to the handlers: `handle()` stores each handler with its schema and `dispatchGuarded` checks it before the handler runs) and logs the reason for a refusal. The Changes view's edits (`files:write`, `diff:discardHunk`) are allowed: like `scratch:write` they stay inside the feature's worktree. Big inputs (the todo list, the sidebar, feature details) are checked as loose objects with their primary type and required fields. The window's own `ipcMain` calls are trusted and not checked. A test keeps the two lists in step and checks every allowed channel has a handler.

**`config:save` is not remote-callable.** It sets the bash path and the repos' setup/run/archive scripts, so a paired phone (or a peer) could make this machine run any command. Also left out: `config:setJiraToken`, `localLlm:test` (sends a key to any URL), `config:checkRepo`/`scanRepos`/`previewLocalFiles`/`repoRules` and `conductor:import` (read this machine's disk), and everything that was already local (terminals, `shell:*`, `apps:*`, pickers, `radio:*`, `remote:*`, `spotify:*`, `halls:*`, `app:update`). Settings stay a thing done on the machine. If Offstage needs a settings subset later, give it a narrow channel of its own. Side effect: a window looking at a peer cannot edit that peer's settings either.

## 366. Automatic resumes after the usage limit

A chat stopped by the agent's usage limit (Claude's 5-hour window, a weekly limit) just sat there: the transcript said "You've hit your 5-hour limit · resets 3:30am (Europe/Oslo)" and nothing read it (lonely-day). Now each feature (and standalone chat) has a budget of automatic resumes, `Feature.quotaResumes`, absent = 0 as asked; the "auto-resume ≤ N×" chip by its settings (and in a standalone chat's header) sets it before or after a stop.

- **Detection stays in the adapters.** Claude: the SDK's `rate_limit_event` with `status: "rejected"` gives `resetsAt` (unix seconds); an assistant message with `error: "rate_limit"` or an error that reads like the limit (`isQuotaText`) also counts, and then the time is read from the words (`parseResetsAt` in `shared/quota.ts`: "3:30am (Europe/Oslo)", "Dec 23, 5pm (…)", in that time zone, as its next occurrence). Copilot: a `session.error` with `errorType: "rate_limit"` only; its `"quota"` (the monthly premium requests) does not reset in hours, so it is no stop to resume. `turnEnd` carries `quota: { resetsAt? }`.
- **The engine keeps the stop on the chat** (`Chat.quotaStop: { at, resetsAt? }`, in the state, so it outlives a restart) and on the transcript's `result` (`quota`). Anything delivered to the chat clears it (if the limit still holds, it stops again); `Chats.onQuotaStop` tells the resumer.
- **`core/quotaresume.ts` resumes**: per feature with budget left, one timer at the latest reset among its stopped chats + 1 minute (30 minutes after the stop when no reset was said), at most a day ahead and planned again (weekly limits, `setTimeout`'s range). When it fires, every stopped chat of the feature is sent `QUOTA_RESUME_TEXT` (from Superconductor, not the user) and the budget drops by one: one reset, one resume, however many chats. Planned again at start, on each stop and each budget change; an archived feature is skipped. "Resume now" in the chat's banner resumes them at once and uses no budget.
- **The chat's banner** (`renderer/src/Quota.tsx`) says when the limit resets and whether it carries on by itself, with "Resume when it resets" (budget 1), "+1 resume", "Don't resume by itself" (0) and "Resume now".
- **Unsupervised wishes wait** while one of their chats is stopped (`Chats.state().quota`): no nudge into a stopped triage or verify chat, no verification of a half-done implementation, no "none is there" escalation for the PR; `waitingFor` says "the usage limit to reset (or to be resumed)".

Deferred: a default budget in Settings, the remote page (it shows the transcript's error but has no banner or chip), and resuming a subagent the limit cut off (the resume message asks the agent to). Nothing Linux-specific.

## 367. A wish's run is matched to its issue by key and date, not by key alone

A run's key is `repo#number`. When a repo's issues are recreated (or its numbers restart), a new issue gets the number of an old one and met the old issue's run, long `merged`: `pickWishes` took it as already worked and never started it, and the Wishlist showed the old run's stage and feature on it (superconductor #103, #104, #109, #116 after the repo was recreated on 2026-12-20, their runs from November).

`runIsOf` / `runOfWish` (`shared/wishes.ts`) say a run is a wish's when the key matches and the run did not start before the issue was created (60 s of clock skew allowed; unreadable dates leave the key to decide). `pickWishes` and the Wishlist (`App.tsx`'s `featureOf`/`runOf`, which also matched by repo and number without the carrier) use it. A run that started before the issue is no longer the issue's: the wish starts, and `start` replaces the stale run under the same key. Nothing Linux-specific.

## 368. Old history moves to state-archive.json; state.json is written compact (#104)

`state.json` had grown to 1.2 MB, rewritten whole (indented) on every `update()`. Most of it was history: wish runs long done, each with the plan triage wrote, and every ended feature's visit.

- **The rule.** On each load (`Store` in `core/store.ts`, after the backups rotate; never for a read-only store) `pruneState` moves out wish runs that are no longer held (`!isHeld`: `merged`, or handed off: taken over or released; `WishStage` has no "failed") and not updated for 30 days, dropping their `plan`, and visits that ended 90 days ago. They go to `state-archive.json` in the same folder as the state file, per hall (`archivePath`): the archive is written first (`writeDurably`), then the pruned state, so a crash between them only repeats entries, which the merge skips (runs by key and start, as in the decision above; visits by feature). An archive that is there but does not read is never written over: that load prunes nothing and warns.
- **Compact.** `update()` writes `JSON.stringify(state)` without indentation. Only this file; `halls.json` and the rest stay as they were.
- **Who reads the archive.** `Store.archived()` reads it lazily and keeps it; `HallStores.archived(hall?)` gives every hall's visits (or one hall's) and the Home hall's runs. The Timeline (`state:archivedVisits`, the shown hall's, merged in `App.tsx`; read only while the Timeline is on screen and again when the visits' count or first visit changes, never on every `state:changed`; allowed remotely, a peer from before answers nothing), `Features.freeName` (archived stations stay taken, so song names are not reused) and `supervisor:runs` (live runs, then archived ones). Not needed: `pickWishes`/`mayTake` (a merged or handed-off wish's issue has a stage label, never `new`), the Unsupervised indicator (active and needs-human runs only) and liner notes (`core/linernotes.ts` reads archived features from disk). Release watch stops following a visit once it is archived, 90 days after it ended: accepted. So does the Wishlist (`runOf`/`featureOf` read `state.wishRuns`): an issue still open whose run was handed off over 30 days ago no longer shows that run: accepted, its labels still say where it stands.
- **Size**, measured with `pruneState` on a copy of the real `state.json` (113 runs, 469 visits; the oldest visit ended 38 days ago, so none moved yet): pretty and unpruned 1,205,517 bytes; compact and unpruned 984,005; pretty and pruned 987,298; compact and pruned 772,752 (−36 %), with 39 runs (25,415 bytes, compact, plans dropped) in the archive. The wish runs' plans were 522,904 bytes of it; visits (212 KB) start moving in February 2027.

**Follow-up:** the window, Offstage and radio peers still get the whole `State` on every update (`state:changed`, `state:get`); sending the changed slices instead would cut far more traffic than the file's size. Nothing Linux-specific.

## 369. Overlapping live features: a pass of its own over every live feature's changed files (#116)

Two live features that change the same files in the same repo only find out when the second one rebases. `core/overlaps.ts` finds them earlier: a feature's file set in a repo is exactly what its Changes view shows (`changes(path, baseRef)` in `core/diff.ts`: committed since `mergeBase()`, staged, unstaged and untracked; a rename counts under both its old and its new path, paths as git prints them, forward slashes), and two features overlap in a repo when both have a worktree of the same main checkout (`FeatureRepo.source`, resolved, case-folded on macOS and Windows) and their sets meet. The window asks `diff:changes` only for the open feature, so `index.ts` runs its own pass over every live feature in every hall (`store`; archived features and standalone chats left out): 30 s after start, then every 90 s like revisions, one repo at a time, a repo that cannot be read keeping its last files. The result is cached in memory (`overlaps:get`, allowed remotely and read-only) and pushed as `overlaps:changed` when it differs. The Board row and the feature header show a chip; autopilot's resolve message (`resolveMessage`) names the other features and files before the merge instruction. Only `git` through the existing helpers: no new native modules, nothing Linux-specific.

## 370. App log: a rotating `app.log`, and the swallowed errors go through it (#145)

Main had no log: about 134 empty catches (34 in `supervisor.ts`, 25 in `index.ts`, 15 in `features.ts`) and nine `console` calls, so a failed `setStage` or `unclaim` left an issue's labels out of step with its run and nothing said so. `core/log.ts` is a small logger (`initLog(dataDir)` at startup, levels, `<userData>/app.log`, 5 MB, three files kept) that never throws and falls back to the console when the path cannot be written. The empty catches in the three files log at debug with a scope naming the operation and keep their control flow: best effort stays best effort. The Supervisor takes an optional `logger` in its deps, so tests inject one. `app:logPath` and the sidebar's ⋯ → *Open log file* open it (`shell:openPath` allows that exact path). Pure Node (`fs`), nothing Linux-specific.

## 371. A torn transcript line is skipped, and a summary per chat is kept in memory (#102)

A transcript line cut off by a crash mid-write made `Chats.events()` throw on `JSON.parse`, and with it the chat's view, `state()`, usage and the overview, for good. `readSaved()` in `core/chats.ts` parses line by line and skips a line that does not parse, with one `log.warn` per read naming the chat, the line and its start; `record()` writes a newline first when the file ends mid-line, so the next event does not join the torn one. Separately, `state()` replayed the whole file on every call, and it is called from the overview, the pager, the archive checks, `hallsBusy`, `featureWorking` and the revision loop: a `ChatSummary` (turns, open permission and question ids, last text, usage) is now read once per chat and updated in `record()`; a file whose size changed outside `record()` (`importHistory`, a hall move, a hand-written edit) is re-read. `state()`, `usageOf()` and `usageSoFar()` read the summary; `view`, `openProposal` and `openAsk` still read the full file, as they need it. Nothing Linux-specific.

## 372. git and gh calls time out by default and never prompt; a hung feature is skipped in revisions (#103)

`run()` (`core/run.ts`) only timed out when a caller asked, and one `gh` call stuck on the network stalled the whole `revise()` round, autopilot included, until a restart. `run()` now kills a program after `DEFAULT_RUN_TIMEOUT_MS` (60 s; `runDefaults` lets tests lower it) unless the caller passes its own; fetch, push, pull, rebase, `worktree add` and `gh pr checkout` use `gitLong` (`LONG_RUN_TIMEOUT_MS`, 5 minutes). Every git or gh process, through `run()` or a direct `execFile`/`spawn`, gets `GIT_TERMINAL_PROMPT=0` and `GH_PROMPT_DISABLED=1` (`NO_PROMPT_ENV`, which a caller's env cannot override). The Supervisor's `withTimeout` moved to `core/timeout.ts` and clears its timer. `revise()` goes through `reviseEach` (`core/revise.ts`): each feature gets 2 minutes, one that takes longer is logged ("Revisions took more than 2 minutes; skipped until the next round") and skipped while its step still runs, and an error in one feature no longer ends the round. Timeouts are `execFile`'s own; the env is the same on every OS.

## 373. The PR's open review threads are shown at their lines in the Changes view (#109)

Review feedback lived in the GitHub tab, apart from the code it was about. `prdetails.ts` fetches each thread's `diffSide` and `originalLine`, and `threadsForFile` (`shared/prthreads.ts`) places a thread at its `side:line` in the unified and the split layout; a thread that is outdated, or on a line the local diff does not show, is listed under the file and marked *outdated*; a thread resolved on GitHub disappears at the overview's next poll (no poller of its own). The file list counts them (`PR💬n`). *Send to chat* and *Send N PR threads to the chat* go through `prthreads:send`, which reads the PR again through `PrDetailsCache` and never trusts the window's text; the trust rule (334) holds: only Copilot's, your own and blessed threads may be sent, someone else's unanswered one shows *bless first*, and an answered or outdated one cannot be blessed. Thread bodies are kept up to 4,000 characters for everyone (it was 500 for Copilot's and yours), a longer one marked. `prthreads:send` is on the remote allow-list with a schema. Nothing Linux-specific.

## 374. Changes view: side by side, discard a hunk, edit a file in place (#111)

The Changes view was a unified diff with comments only. Three additions, each shippable alone: a *Unified | Split* toggle (`sideBySide` in `shared/diff.ts` pairs a run's removed and added lines; comments from the old side carry `side: "old"`; highlighting, N/P/J/K and double-click to VS Code work in both), remembered in `superconductor-diff-layout`. *Discard* on a hunk header, after a confirmation: `discardHunk` (`core/diff.ts`, `diff:discardHunk`) turns the hunk into a one-hunk patch and runs `git apply -R` on the worktree only, with the patch on stdin; a stale header is refused ("The diff has changed; look again"), a new file's only hunk deletes the file, binary and deleted files are not offered. *Edit*: a textarea over the highlighted text at the same scroll, saved with Cmd/Ctrl+S through `writeRepoFile` (`core/files.ts`, `files:write`, the same `insideRepo` guard as reading), refused when the file changed on disk since it was opened; CRLF files are written back with CRLF; Esc and Cancel ask first when there are edits. Both writes are allowed remotely, as `scratch:write` is: they stay inside the feature's worktree. Deferred: the 4,000-line cap stays; switching files while editing drops unsaved edits without a warning; the stale check compares the hunk header only. `git apply` and `fs` only, nothing Linux-specific.

## 375. The verifier's rubric gets a Recorded criterion, and it blocks

Five of the first wave's nine wishes (#145, #102, #103, #109, #111) merged with no entry here, while four had one: the rule lived in `CLAUDE.md` alone and nothing checked it. `RUBRIC_CRITERIA` gains `recorded` (`shared/types.ts`, `shared/verdict.ts`): where the repo keeps a record of its changes (a decisions log, a changelog, docs or a site; its `CLAUDE.md` or `AGENTS.md` says which), the change is written into it in the same PR, n/a when the repo keeps none or nothing it describes changed. It is repo-neutral on purpose: the wish pipeline runs for every orchestra's repos, so the criterion names no file; for this repo `CLAUDE.md` names `docs/DECISIONS.md` and `site/`. It joins `BLOCKING`, so a missing entry is written in a fix round rather than after the merge. `rubricMarkdown` shows a criterion a saved rubric lacks (one graded before it existed) as n/a instead of throwing. The backlog itself moved to GitHub issues and `docs/ROADMAP.md` (one issue per item, four milestones), and the Dec 2026 audit and competitor analysis is `docs/analysis-2026-12.md`; deferred work is recorded as an issue, not here. Nothing Linux-specific.

## 376. Fix this on one failing check: the end of its failed log, quoted as data (#110)

**Fix this** beside a failing check (the Musicians tab's PR details, Offstage's phone page) sends the repo's chat (else the conductor's) one message (`fixCheckMessage`, `shared/github.ts`) with the check's name and link and the end of its failed log, so the agent starts from the error instead of fetching it. Main reads the PR again (`checks:fix`, `fixCheck` in `index.ts`) and refuses a check that no longer fails. The log comes from `gh run view --job <id> --log-failed -R <slug>` (or `gh run view <run> …` when the URL names no job) (`GitHub.failedCheckLog`, `execFile`), only for GitHub Actions URLs (`actionsRunOf`); any other check, or a gh failure, gets the instruction to read it instead. `logTail` keeps the last 80 lines and at most 6,000 characters, without gh's job/step/timestamp prefixes and ANSI codes. That is enough for a stack trace or a failing assertion and keeps the prompt small. The log is CI's output, and a PR's code can print anything into it, so it sits in a fence longer than any in it and is labelled as output to read, not instructions. **Fix this** beside a review thread reuses `prthreads:send` with that one URL, so the same trust rule holds (Copilot's, the user's own and blessed threads only). Neither turns autopilot on. Nothing Linux-specific.

## 377. Interrupted turns, queues and hand-overs survive a quit (#105)

Quitting used to close every session (`Chats.stopAll`) without a word: a turn under way ended mid-transcript, and queued messages (`Live.queue`) and open hand-overs (`Handovers`) were in memory only. Now `before-quit` calls `Chats.quitAll()`: each chat whose turn runs gets a failed `result` ("Turn cut short: Superconductor quit mid-turn.", the existing event, so the window and the remote page need nothing new), and the sessions close. Each hall's chats folder (the transcripts' `dirOf(chatId)`) keeps `pending.json`: `{ queued: { [chatId]: {text, by}[] }, handovers: Handover[] }`, one file for both (not a sibling `handovers.json`), written whole through a temporary file and a rename, and removed when nothing is pending. A chat's queue is written whenever it changes (every change passes `status()`, plus `ended` and `stop`; an unchanged queue is not written again); `stop()` from archive, close or forgetFeature drops the entry, `quitAll` leaves the file as it is. `Handovers` takes a `save` callback (`Chats.saveHandovers`) called on `track`, `finish` and `load`.

On start, 5 s in (beside the Coda and audition resumes, only when the state loaded), `Chats.restorePending(halls' folders)` reads every hall's file and clears it, then sends each chat's messages in order through `send` (the first resumes the session, the rest queue behind it, and are written again). A chat that can no longer take them (archived, agent unavailable) keeps them in its transcript as undelivered, with why; a chat that is gone is logged. The hand-overs go back into `Handovers`; one whose chat is not running is reported to the central chat at once with `handoverNotice(..., { cutShort: true })` ("its turn was cut short when Superconductor quit"), still with the commits since its `head`; one whose chat got a queued message again is reported when that turn ends, as before. A notice that was queued in the central chat is simply a queued message.

A Copilot session that cannot be resumed (`resumeSession` rejects) used to fall back to a new session silently. `AgentHost.resumeFailed(reason)` is called first, and `Chats` records an `error` event: "Could not resume the earlier Copilot session (reason); this is a new session without the conversation so far." Claude's adapter is unchanged. Plain `fs` writes only; nothing Linux-specific.

## 378. Revisions' and autopilot's runners move out of index.ts (#106)

The side effects around the pure deciders (`core/revise.ts` `revisionSteps`, `core/autopilot.ts` `autopilotStep`) lived in index.ts, untestable without Electron. They are now two classes built like `Supervisor`, with every outside thing passed in: `core/revise-run.ts` `Reviser` (`ReviserDeps`; `tick()` is the 90 s round, `one(f)` a feature's revisions and autopilot pass, `feature(f, ov, allowed)` its revision steps carried out) and `core/autopilot-run.ts` `AutopilotRun` (`AutopilotRunDeps`; `run(featureId, ov, fresh)` one pass, `verdict(...)` a verifier's verdict). Neither imports Electron or index.ts; `test/revise-run.test.ts` and `test/autopilot-run.test.ts` drive them on fakes. A pure move: the same log lines, notifications and order of GitHub calls. index.ts keeps the wiring and scheduling (`startAutopilot`, `stopAutopilot`, `greenlightAutopilot`, the timers) and `handOver` / `Handovers`, which it injects; the Supervisor's deps object is unchanged.

## 379. Usage: live cost in the composer, and a Usage view by model, orchestra, repo and week (#113)

Each turn's usage was in the transcript (`result` events carry `TurnUsage`), and `ChatStore.usageOf` already summed a chat's, but only the feature header showed a total. The composer now shows the chat's own (`chat:usage` → `chats.usageOf`, `ChatUsage` in `Chat.tsx`), read again on each `result` event and when the turn stops; `usageText` decides cost or tokens, so a Copilot chat shows tokens and nothing is shown before a turn reports.

The **Usage** view (`Usage.tsx`, behind `usage:summary`) adds up the shown hall's usage from two sources at once: the liner notes' `notes.json` (one row per archived feature's note, movements left out as the liner notes' index does, dated at `endedAt`) and the live features' transcripts (one row per `result` after the last `continued`, so a continued chat's earlier turns stay with the archived feature's note, dated at the turn). The rollup is pure (`usageRollup`, `noteRows`, `liveRows` in `shared/usage.ts`); main returns the rows and the window filters the period. Standalone chats and Coda runs are left out, as the liner notes leave them out, so a feature's numbers do not jump when it is archived and moves from live to the notes.

- **Repo attribution.** A repo chat's turns count for its repo; a central chat's turns, and an archived note's total, are split evenly over the feature's repos. The transcripts say which chat did the work but not which repo the conductor's turns were for, and a note keeps only the total, so an even split is the one rule that needs no guessing and keeps every repo's sum adding up to the total. The view says so in its caption.
- **Archived per-model costs are estimated.** A note keeps only each model's share percentage (`metrics.total.models`, on its `modelBasis`: cost, else tokens, else compute time), not each model's cost; the view gives each model that share of the note's cost and tokens. Keeping per-model amounts in the notes would be exact but means rewriting every note (Rebuild all); the shares are close enough for a trend, and exact for the live features. The caption says when an estimate is in the numbers.
- Cost is the measure; a group with no cost (Copilot only) falls back to tokens, as `usageText` does.

## 380. Shadow mode when widening maxMergeRisk, and a verdict log (#119)

Raising an orchestra's **Merges up to** used to take effect at once, with nothing to say whether the verifier's risk grades deserved it. Now a raise starts a **shadow trial** (`MergeShadow`, `shared/types.ts`; `nextShadow`, `core/verdictlog.ts`), started by the `config:save` handler (`updateShadows` in `index.ts`) when a line's `maxMergeRisk` goes up: `{ from, to, since, agreed }`, kept per orchestra in the app's state (`State.mergeShadows`, beside `wishRuns`, the Home hall's machine-wide rest), not in the config file, since it is what happened rather than what was set. Lowered to or below `from`, it is dropped; raised again during a trial, it keeps its `from` and counts afresh. `maxMergeRisk` is per orchestra (`UnsupervisedSettings`), so the trial is too. Its length is the new `shadowMerges` (**Trial merges**, default 3 in `UNSUPERVISED_DEFAULTS`; 0: no trial).

During a trial the Supervisor gates merges at `from`. A PR held only for a risk above `from` and within the new level is a *shadow hold*: one 🧪 **Would have merged** comment on the issue, `WishRun.shadowHeld`, and it waits. **OK at <risk>** (`acceptRisk`: the app, Offstage, or 👍 in a Commission's thread; in a trial it also accepts 🔴 High when the trial is up to high) or merging the PR by hand is an agreement (+1); at `shadowMerges` agreements in a row the trial is deleted and the new level applies (notified and logged). **Would not merge** (`rejectShadow`, `supervisor:rejectShadow`), or closing the PR or the issue during the hold, is a disagreement: the count goes back to 0, and the wish waits for the user (`sc:needs-human`; a closed PR is asked about instead of a new one being opened). Orchestras that never raise the setting behave as before; low-risk wishes merge as before during a trial.

Every wish end appends one `VerdictRecord` to `<dataDir>/verdicts.jsonl` (one file for every hall; `appendVerdict`, plain `fs.appendFile`, every OS): the last verdict, its risk and reason, the decision (`auto-merged`, `marked-ok`, `merged-by-you`, `would-not-merge`, `closed`, `issue-closed`, `abandoned`), who, the PR and its fate. `WishRun.verdictLogged` keeps it to one record per end (a later approval, after the wish was worked again, allows the next). `agreed` is set where the setting would have merged the verdict (its risk within the orchestra's `maxMergeRisk`) and a person decided; `verdictStats` turns that into the agreement rate the Unsupervised view shows under the risk row (`supervisor:verdictStats`), with the trial's progress. `readVerdicts` skips a line cut off by a crash. Deferred: a non-shadow PR closed by hand is not a wish end (the wish asks for a new PR or the user, as before), so it is logged only when the wish ends later; a record is not corrected if a "Would not merge" wish is later merged by hand without a new verification. Nothing Linux-specific.

## 381. Coda: a learnt lesson is on trial before it is in force, and every proposal and verifier fix cites its source (#121)

A lesson learnt from a Coda proposal was in force at once, on the word of one run, and nothing showed whether it worked. `Lesson.trial` (`shared/coda.ts`) adds a stage: `Coda.learn` puts the proposal **on trial** (`{ since, passed: [] }`). It is told to the agents as before (`inForce` still means "told"; `stage()` tells *on trial* from *in force*, and `lessonLine` marks it "(on trial)"). `Coda.trialRunEnded(repo, song)`, called by `finishCoda` (index.ts) for each repo of a Coda run that ended without error, passes the feature for each lesson on trial that was told in it; at `TRIAL_FEATURES` passed it drops `trial` and sets `promotedAt`. `Coda.update` retires a lesson on trial in the same save when `recurred` brings new comments ("came back during its trial"). It is then never promoted, and `revive` puts it in force, since that is the user's call.

The choices the wish left open: only **Learn** puts a lesson on trial. A lesson recorded directly with `RecordLesson` outside a Coda run (the user asked a chat to remember), every lesson from before this change, and the laws of the land are in force as they were. N is 3, a constant, not a setting. A feature counts when its **Coda run ends well**, not when its chat is told the lesson, because review feedback arrives after the chat starts and the run is where a recurrence is found. A failed run counts for nothing. `makeLaw` refuses a lesson on trial instead of promoting it, so a law is never unproven, and the Make law buttons are hidden for it. Learning a proposal that `replaces` a lesson still retires the old lesson at once, as before.

Citations. A Coda run's `RecordLesson` is refused without `evidence`: a review comment URL, or the feature and the input file (`"<song>: you.md"`, `"<song>: chats/02-<chat>.md"`), which the Coda view shows as text instead of "source n". A verifier's fixes must each start with what they cite (`fixCites`, `shared/verdict.ts`): a rubric criterion's label in brackets or `[Done: <item>]`. `VerificationVerdict` (mcp.ts) refuses the whole verdict otherwise and names the fixes that do not cite, so the verifier sends it again. The check sits in the tool, not in `Supervisor.verdict`, so wish and autopilot verifiers both get it. `enforceRubric`'s own fixes read `[Tests pass] Failed in your own rubric: …`.

## 382. A documented HTTP API and a CLI over Offstage (#122)

Scripts and agents outside the app (your own Claude Code session, a CI job, another machine) drive Superconductor through Offstage's existing API, now written down in `docs/api.md`, with a small client, `scripts/sc.mjs`. There is no new server surface. A script pairs as a device does (`POST /api/pair` with the 6-digit code) and sends the device's token as `Authorization: Bearer`, which `token()` already accepted. It is revoked like any device. The allow-list is the API: `/api/invoke` runs the channels in `REMOTE_ALLOWED` with their `REMOTE_SCHEMAS` arguments, so what a script may do is what a radio peer or the desktop layout may do, and a channel stays local until it is listed. The doc's channel tables are taken from those files, and `test/sc-cli.test.ts` fails if the doc names a channel that is not on the list.

- **The token comes from `Set-Cookie`.** `/api/pair` was left unchanged rather than taught to return the token in its body for non-browser clients. Node's `fetch` reads `Set-Cookie`, and the Ether relay passes it through (`RESPONSE_HEADERS`), so parsing it is not fragile, and the token never appears in a JSON body that a page script could read.
- **The CLI is one file of plain Node** (global `fetch`, no dependencies, `os.homedir()` paths, no shell), so it can be copied out of the clone. It keeps `{url, token}` in `~/.config/superconductor/sc.json` with mode 0600, which Windows ignores, so there the file is protected only by the user profile's ACL. `SC_URL` / `SC_TOKEN` override the file for a CI job or a sandbox. `feature new` uses `feature:create` rather than `/api/features/new`, because the channel also takes a title and an agent.
- `chat send` accepts a feature's name or id and picks its central chat (the overview's chat without a repo), because the conductor is what an outside agent usually wants to talk to.

## 383. Unattended runs: stall timeout, attempts, a machine cap, Max turns and "Blocked by #N" (#120)

A wish's chat that hung (a stuck tool, a session that stopped talking) held its wish until **Hours** ran out; nothing said what had gone wrong, and a retry would not have known it was one. `Chats` now keeps `Live.lastEventAt`, set when a turn starts and on every callback from the adapter (drafts, text, tool use and results, subagents, asks, the turn's end), and `state()` returns it (live only: it is not in the transcript, and a chat without a live session has none). In triage, implementing and verifying, `Supervisor.stalled` finds a chat running, not waiting on the user or the usage limit, and quiet for over `STALL_MS` (5 min): it interrupts it, keeps `attempt`, `lastFailure` and `retryAt` on the `WishRun`, says so on the issue and in the log, and after `backoffMs` (30 s doubling, at most 5 min) sends the step's own prompt again (`WishRun.stepPrompt`, kept when triage, implement or verify sends it) behind `retryPrompt`'s header: "This is attempt N of 3. The previous attempt failed: …". The nudge for a chat that ended without its verdict goes through `retryPrompt` too and counts as an attempt. Past `MAX_ATTEMPTS` (3) the wish goes to the user. A chat the interrupt did not stop has its session ended (`chat.stop`) before the retry. Attempts count afresh when a step starts or the user lets the wish carry on.

- 5 minutes without any event, not a turn's length: a long build streams nothing, but its tool call was an event, so a step that runs a single tool for more than 5 minutes is retried. That is the price of catching a hung session; the retry is told to check what is done first.
- **At once on this machine** (`LocalConfig.unsupervisedParallel`, machine-wide like every setting; `SupervisorDeps.machineParallel`) caps the wishes in flight across all orchestras; `pickWishes` takes `machineRoom` so it stays pure. It is shown in each orchestra's Unsupervised section beside **At once**, as the same value. The per-repo cap (`repos[].wishes.parallel`) was there already and is unchanged.
- **Max turns** (`UnsupervisedSettings.maxTurns`) beside **Budget $**: `ChatSummary.agentTurns` sums each `result`'s `turns` (Claude's `num_turns`; at least 1 per reply, so an agent that reports none counts one), never reset; a wish counts from `WishRun.turnsBase`, set where `budgetBase` is. A sum on the summary rather than a field on `TurnUsage`, so usage, its displays and the liner notes are untouched.
- **Blocked by #N** (`blockersOf`, `shared/wishes.ts`): matched case-insensitively, lists allowed, code and quoted lines skipped, another repo's `owner/repo#N` ignored. `startNew` asks the wish's carrier whether each blocker is open, once per number per tick, and only for wishes it could start; one that cannot be looked up blocks (fail closed). The set goes into `pickWishes` as `blocked`, so the next oldest is taken. Only starting is gated. The Wishlist shows "blocked by #N" from the body alone (it does not look the issue up), and the app log says once per change why a wish waits.

## 384. Back and forward across the whole window (replaces 277's per-feature history)

277 kept a back/forward history per feature, so it started over at every feature switch and knew neither the chat on screen nor the screens (Board, Coda, Archived…). It also had no buttons. Now one history covers the window (`viewHistory.ts`). A place is the screen, its detail (the ended feature in Archived, the note in Liner notes), the feature, the level (`scope`) and its tab, the file in Changes, and the chat on screen. ‹ › buttons sit at the start of the sidebar's icon row (`BackForward.tsx`), and View › Back / Forward are in the menu. The keys and mouse buttons stay as they were.

- **Each component tells its own part** (`useReportPlace`: App the screen and feature, FeatureView its tabs, ChatArea its chat), so the state stays where it lives. The parts count as one place once they have been still for 300 ms, so a jump (a feature, then its chat a tick later) is one entry. A place that only fills in what the last entry did not know yet (the chat, once loaded) replaces that entry. Only the chat area that told the chat can take it back, so a hidden one does not clear it.
- **Going back hands the place to every part** (`useRestorePlace`), including parts that mount because of it (a newly shown feature, a repo's chat area). Once settled, the entry becomes what is actually shown, should part of it be gone.
- **Forward is dropped by going somewhere new, as in a browser**, not by working where you are: sending a message does not navigate, so forward survives it. Places whose feature or ended feature is gone (archived, deleted, in another hall or instance) are stepped over but kept.
- The menu items carry their accelerators with `registerAccelerator: false`, so the menu shows the keys but the window reads them and can ignore them while you type.

## 385. Attention as one state: five states, "waiting for", grouped sidebar, inbox (#108)

What wants the user was worked out in several places (`App.tsx`'s bell and dots, the Board's badges, the phone page's "Needs you") and said only *that* something waited, never *what for*. `shared/attention.ts` now decides it once: a chat or a feature is **needs you / failing / ready for review / working / done** (most urgent first), with a one-line "waiting for: …" taken from the transcript's open question (`askLine`, over `asks.ts`'s `openAsk`/`describeAsk`) or from the PR and what the agent reported (`repoAttention`, the rules of the Board's `repoHealth` made pure). A feature is the most urgent of its chats, its repos and the comments autopilot waits for the user to bless (`featureAttention`). The window feeds it from `activity.ts` (`chatLine`) and the loaded overviews (`overviewCache.ts`); the main process feeds the same function for Offstage's phone page (`RemoteOverview.chats[].waitingFor`, `features[].attention`), so the views agree.

- **A chat is "ready for review" or "failing" only until the user has looked** (the old "finished while you were away"), then "done". A feature's PR states do not fade: they hold while the PR does. The old `attentionOf` ("needs" / "done"), the dots and the dock badge are unchanged; the new state sits beside them.
- **The inbox is the 🔔's list** (`Inbox` in `attentionUi.tsx`; `activity.ts` keeps the entries): the last 50 asks, stops and finishes, newest first, read when the chat is opened or answered. It lives in the window's memory, not on disk: after a restart it is empty again, except for chats still waiting on a question, which are read back from their transcript. Persisting it would need an answer to "read where": the phone and the window are separate pages, and a shared, saved inbox is a feature of its own. PR events (a check that failed) are not in it either; the sidebar and Board show them.
- **"Next unread" is ⇧⌘U / Ctrl+Shift+U** (View › Next Unread; a browser page reads the key itself, as it has no menu). It opens the most urgent unread entry (asks, then stops, then finished; the oldest first) through `openChatAnywhere`, so it is a place in the back/forward history (#174) and Back returns. It clashes with nothing in the menu, ⌘[ / ⌘] or Alt+←/→. **Linux:** Ctrl+Shift+U starts Unicode input in GTK's input methods (IBus) while a text field has focus; Electron's menu accelerator is expected to win, but Linux is untested (see the Linux note in `CLAUDE.md`).
- **The sidebar groups by attention** with a toggle under the tree (remembered per machine in localStorage). Grouped, folders and drag and drop are off (a feature sits where its state puts it); a closed group keeps its features' overviews loading so a failing PR still moves one up. By status stays the default.

## 386. Auditions tell lessons, and how their comments were received is tallied per lesson (#126)

An audition is told the PR repo's lessons in force with their ids (`auditionLessonsText`, `shared/coda.ts`; not the laws of the land, which are about the user's own work), and `AuditionComment` takes an optional `lesson` id, refused unless it is in force in that repo. The posted entry (`PostedAudition.lessonComments` in `auditions-posted.json`, still capped at 50) keeps each lesson-linked comment and its GitHub node id, read from the review's comments after posting, else matched later in the threads by path, line and body.

The Auditions overview's poll (at most once per `AUDITIONS_FRESH_MS`, in the background) reads them in one GraphQL query (`postedSignalsQuery`/`parsePostedSignals`): 👍 and 👎 on the comment less the viewer's own (`viewerHasReacted`; `ReactionGroup.users` is gone, `reactors` has no logins to filter), replies by anyone but the viewer, and `isResolved`. Entries are read for 90 days after posting and 7 days after the PR was first seen merged or closed (`closedSeenAt`). The tally (`auditionTallies`) shows on the lesson's card in the Lessons tab and is kept apart from the lesson's verdict: it never touches `toldIn`, `since`, trial promotion or retirement, because a reaction on an audition's comment says something about the comment, not whether the repo's own work stopped repeating the mistake.

## 387. Checkpoint per turn, Rewind, and Fork… at a turn (#112)

Every agent turn saves the worktrees it works in (`core/checkpoints.ts`), so a chat can go back to a turn (**Rewind**, in its **Turns** list) and a feature can be copied as it was at one (**Fork…** in its header). Plain git through `execFile`, no native modules: the same on macOS, Windows and Linux.

- **What a checkpoint is.** A commit of the worktree as it was (tracked and untracked files, ignored ones left out) whose parent is HEAD at that moment, made through a temporary index (`GIT_INDEX_FILE`): the temp index starts as a copy of the real one (so `git add -A` reuses its file stamps instead of hashing every file again; from `git read-tree HEAD` when there is none), then `git add -A`, `write-tree`, `commit-tree -p HEAD`, `update-ref`. The real index, the branch and HEAD are never touched. The commits are by a fixed "Turn checkpoint" identity, so a machine without git's user.name still takes them.
- **Where they live: `refs/devtools/turns/<chatId>/<n>`,** not `refs/superconductor/…` as the analysis (§7 item 9) and the issue's plan wrote: nothing in a repo carries the app's name (`CLAUDE.md`), and `.devtools`/`DEVTOOLS_*` is the name repos see. Not under refs/heads or refs/tags: no branch, never pushed, never in a PR. Refs are shared by a repo's worktrees, so the chat id keeps them apart.
- **What a turn covers.** A central chat's turn saves every worktree of the feature; a repo chat's only its own. Lessons chats, Coda runs, auditions and standalone chats save nothing.
- **When.** Turn *n* is saved when its `result` is recorded, *n* being the number of results in the transcript (so a rewound or forked chat keeps counting from where it is). One more is taken before a message is delivered when none was taken since the last result: before the first message (turn 0), and after a turn a quit cut short. A `checkpoint` event (`{ t: "checkpoint", n }`, `shared/chat.ts`) marks the place in the transcript at once; the commits follow in the background, one chat's after another (`Chats.settled` waits for them). A turn the next message's agent starts on before its snapshot is written could, in principle, see a file change slip in; `git add -A` takes well under a second against minutes of agent work, so this is accepted rather than holding back the next message.
- **Rewind** (`Chats.rewind`) is refused while any chat of the feature is at work (running, waiting on an answer, or with queued messages), and when commits made since the turn are already on the branch's upstream (or on `origin/<branch>` when it has none): pushed history is never rewritten. Otherwise per worktree `reset --hard <parent>`, `clean -fd` (never `-x`: ignored files such as `.env` and `node_modules` stay), `read-tree -u --reset <checkpoint>` and `reset`, so the files are exactly as they were, as uncommitted changes again (what was staged comes back unstaged). Then the transcript is cut after the turn's checkpoint event, later turns' refs are deleted, the session id is dropped (Claude and Copilot alike: the next message starts a fresh session, as Encore does), the kept conversation goes to `history/<chat>-turn-<n>.md` in the feature folder, `Chat.history` points the agent's instructions at it (`core/mcp.ts`), and a `continued` marker with `how: "rewind"` closes the cut. A rewind marker is not a boundary for usage or the work log (`shared/usage.ts`, `shared/worklog.ts`): what came before it is still this feature's. Claude's `resumeSessionAt` was not used: one mechanism for both agents is simpler, and the history file says what the session missed.
- **Fork…** (`Features.forkAt` + `Chats.importFork`) is Encore applied to a live feature: `continueFrom` and `forkAt` now share `carryOn` (line, title, Jira task, brief, plan, briefs, log with a note). Each chosen repo gets a new branch from the checkpoint's parent, with the checkpoint laid over it as uncommitted changes, before its setup script runs. A repo the chat has no checkpoint in (the other repos when forking at a repo chat's turn) starts from its branch's HEAD now, committed work only; the dialog says so. The Jira task comes along, the repos' subtasks do not (the source still has them). The chosen chat comes along up to its turn; the feature's other chats up to the same moment; each keeps its checkpoints (the refs are copied to the new chat ids), so the fork can be rewound further back. The source feature is not touched. The new title defaults to "<title> (fork)".
- **Cleanup.** A chat's refs go when its tab is closed, and every chat's when the feature is archived or deleted (`checkpoints.dropTurns`, from `retire()` and `Features.archive`): `for-each-ref` then `update-ref -d`. The commits are then left to git's own garbage collection.
- **Remote callers** (Offstage, radio peers) may call `chat:turns`, `chat:rewind` and `feature:fork`, as they may archive, restore and continue features.

## 388. The verifier grades against what done means, is calibrated by scored examples, and its blocking findings are reproduced first (#118)

A wish's verifier graded a generic rubric against a free-form plan, and every fix it asked for went straight back to the implementer, so one wrong finding (a test it ran from the wrong folder, code it misread) cost a whole round. Three changes, all in the wish pipeline (`core/supervisor.ts`); the autopilot PR verifier (`core/autopilot.ts` `verifyMessage`) is unchanged for now.

- **Done means is a contract.** `TriageVerdict` takes `done` (each item a checkable outcome and how it is checked); a ready verdict without one is refused. The supervisor ends the plan with a `## Done means` checklist (`planWithDone`, `shared/verdict.ts`), keeps it as `WishRun.plan` (the items as `WishRun.done`), posts it on the issue and writes it to the feature's `plan.md` (`SupervisorDeps.writePlan` → `writeDoc`). Every verifier message (the full one, a delta's, a merge check's) lists the items, and `VerificationVerdict.done` grades each pass or fail. `enforceDone` makes a failed item block (a hard threshold, like the blocking rubric criteria) and adds a `[Done: <item>] <note>` fix; an item without a grade counts as failed (fail closed, as a missing risk counts as high). Grades are matched by the item's text, else by position when there are as many as items. The issue shows them in a table under the rubric.
- **Scored examples calibrate.** `<coda>/<repo>/verifier-examples.md` is plain markdown the user writes (`Coda.verifierExamples`, cut at 8000 characters with a note). When it has text, every wish verifier message for the repo carries it after the rubric lines. Superconductor never writes it: the format is the user's, and the site shows a sample of four verdicts. It lives in the Coda folder, not the repo, like the lessons: it is about how this user wants work judged, not about the repo.
- **Blocking findings are reproduced first.** A not-approved verdict with fixes starts a "Reproduce N" chat (the verifier's agent and model, none of its context) with the wish, the plan and the fixes; it answers with `ReproductionVerdict` (`findings[]: fix, reproduced, note`), accepted only from that chat (`WishRun.reproducing`) and only with a finding for every fix. `applyReproduction` keeps the reproduced fixes and the ones it gave no finding for; if none is kept the verdict counts as approved, with a risk of at least medium (the two contexts disagreed, so a person looks), and the failed criteria and done items it cleared are named as overridden. A reproducer that ends twice without a verdict fails closed: all fixes count. One reproduction per round, never of the reproduction itself; it is not a round against **Rounds**, and its cost counts against the budget as usual. A verdict without fixes is not reproduced: there is nothing to check, and counting it approved would be fail-open.

## 389. Mute a feature in Offstage only (#178)

A feature (or standalone chat) can be muted on the phone page: `Feature.offstageMuted`, set by `POST api/features/<id>/mute {on}` (`RemoteFeatureActions.mute`, `Features.setOffstageMuted`).

- **Per feature and persisted**, in its hall's store like autopilot, not per device in localStorage: a mute outlives a restart and holds on every paired device. A radio peer's feature is muted through that instance's own page and route.
- **Only Offstage.** The window, Offstage's Desktop layout (the window's own UI), the pager and the feature's work are unchanged. The overview still lists a muted feature in `features` (marked `muted`), so its page opens and Unmute reaches the route; `withoutMuted` (`core/remote.ts`) drops it from the tree and drops its chats and waiting wishes, so no list, count or "Needs you" badge on the page shows them. Its chats are therefore not reachable from Offstage until it is unmuted.
- **Undo is one tap**, so there is no confirm: **Muted (n)** folded at the bottom of home (Music, Chats, Wishes), each row with Unmute.
- `REMOTE_API_VERSION` is unchanged: the change only adds, and a peer's page always talks to its own instance's route, so no page meets a server without it.

## 390. A Preview tab, and Screenshot and ReadPage for agents (#115)

A running program that declares a URL gets a **Preview** tab in its repo's tab row (`PagePreview.tsx`), and the agents get `Screenshot` and `ReadPage` in `core/mcp.ts`'s table: an image content block for Claude, `binaryResultsForLlm` for Copilot (`mcpContent`, `copilotResult`; a tool's `run` may now return `{ text, images }`, plain strings are unchanged).

- **`webviewTag` is on in the main window, behind a guard.** `will-attach-webview` (`guardWebview`, `shared/pageurls.ts`) strips any preload, forces `nodeIntegration: false`, `contextIsolation`, `sandbox` and the `preview` partition, and refuses a `src` that is not http(s) on `localhost`, `127.0.0.1` or `[::1]`. Once attached, a webview's `will-navigate` and `will-redirect` keep it on this machine (links elsewhere open in the browser), and the `preview` session cancels every page or frame request off this machine (`guardPreviewSession`, `webRequest.onBeforeRequest`), whatever starts it. A local page's own resources (fonts, scripts, API calls) may still come from elsewhere. Stopping a navigation from inside `did-start-navigation` crashed Electron 45's main process (SIGTRAP); the network guard does not. The tab is hidden for a radio peer's feature and in a browser, where the page's localhost is another machine.
- **The agents use a hidden `BrowserWindow`, not the visible webview** (`src/main/pagebrowser.ts`, kept out of `core/` because it needs Electron). It works with the tab closed and the window hidden. It is one window (1280×800, `show: false`, the `preview` partition, sandboxed, no Node), made on first use, destroyed with the main window and on quit, and used one call at a time. A capture on a 2× screen is scaled to 1280 wide.
- **Only pages the Run tab knows** (`knownPageUrl`): http(s) on this machine, at a port declared by a run script (`# url:`) of this feature whose program is running. Any path is allowed. Without a URL, the running program's own is used, the repo chat's repo first. Everything else is refused with the reason and never reaches the browser.
- **External sites are left out for now.** A per-site OK from the user is a follow-up issue, as is the wish verifier using these tools.
- Nothing native: the webview and `BrowserWindow.capturePage` are Electron's own, so this works the same on macOS, Windows and Linux (Linux untested, as usual).

## 391. A repo tunes the wish pipeline with `.devtools/wish.md`, read from the base branch (#127)

A repo can commit `.devtools/wish.md` to add to the unsupervised pipeline's prompts; the built-in prompts stay the default, and without the file (or a section) every message is byte for byte what it was.

- **Format.** Markdown with optional level-2 sections, matched in any case: `## Triage`, `## Plan`, `## Implement`, `## Verify` (prose, added to that step's message under a line naming the file), `## Rubric` and `## Done means` (list items, normalised with `doneItem`). Text before the first heading, other sections and headings inside code fences are ignored. Parser and prompt helpers are pure, in `shared/wishfile.ts` (`parseWishFile`, `wishTriageLines`, `wishImplementLines`, `wishVerifyLines`).
- **From the base branch, never the wish's.** `SupervisorDeps.wishFile(f, repo, base?)` runs `git show <ref>:.devtools/wish.md` with `execFile` in the repo's worktree (or its main checkout), as auditions read `review.md`. `ref` is `origin/<base>` when the supervisor knows the PR's base (the merge check: `conflictBase`), else the feature repo's `baseRef` (`origin/<target>`, which is the PR's base, since the PR is opened against it). Any error is no file. A wish's branch therefore cannot change the rules it is judged by; a change to the file counts once merged.
- **Read once per step**, at its start (triage, each implement message, each verification). A retry of a step resends its saved `stepPrompt`, so a step keeps the rules it started with.
- **Rubric items are graded as done items.** `verifierRubricLines(skill, done, extra)` lists them after the plan's Done means items (a repeat of one is listed once), to be graded pass or fail in `done` with a `[Done: …]` fix when failed. The items are kept on the run (`WishRun.wishRubric`, set when a verification starts) and `enforceDone` is held to `gradedItems(done, wishRubric)`: a failed or ungraded one makes the verdict not approved. Reusing `done` keeps one grading channel (the issue's Done means table, `fixCites`, reproduction) instead of a second rubric with its own table and tool fields.
- **Done means is a template**, not a contract: triage is told to start its list from the items and adapt them to the wish. Only the plan's own list (and the rubric items) is enforced.
- Autopilot's PR verifier (`core/autopilot.ts`) is not a wish step and does not read the file.

## 392. External sites for Screenshot and ReadPage, after a per-site OK (#180)

An agent's `Screenshot` or `ReadPage` of an external page asks the user first, the way `ProposeRepos` does: `knownPageUrl` returns `{ ask: origin, url }` for an http(s) page off this machine whose site is not allowed, `pageFor` (`core/mcp.ts`) puts a `site_ask` card in the calling chat (`Chats.askSite`, one per site while it is open) and answers the agent that the user was asked; the user's answer is a `site_answer` event, and `Coordinator.answerSiteAsk` stores the site and tells the chat in a message. The tool call never waits for the user.

- **A site is an origin** (`siteOf`: scheme://host[:port]). Allowing it allows every path on it; another scheme, subdomain or port is another site, so a redirect to an SSO page elsewhere is blocked like any other site. Only http(s): `file:`, `data:` and the rest stay refused, and `localhost` never becomes an allowed site (its ports stay the Run tab's).
- **Two scopes, stored apart from the repos** (`core/sites.ts`). *This feature*: `sites.json` in the feature folder, which goes with it when it is archived. *A repo, in every feature*: `sites.json` beside the hall's `state.json` (`<userData>` for the Home hall, `.hall/` for another), keyed by repo name, resolved by the feature's own hall (never the shown one). Nothing is written into a worktree, so nothing becomes a change. A feature's list is its own sites ∪ its repos'. "Don't allow" is not stored: the next call asks again.
- **Read live, from disk, on every check.** The tool check, the hidden `PageWindow`'s `will-navigate`/`will-redirect` and the preview session all read the lists when they decide, so a revoke counts at the next request without a restart. The files are small and only read when a frame or navigation leaves this machine.
- **The tool and the hidden window use the calling feature's list; the `preview` session and the Preview webview use the union of every allowed site** (all features and repos, all halls: `Sites.allAllowed`). The partition is one session shared by every feature's Preview tab and by the hidden window, and `webRequest.onBeforeRequest` cannot tell which feature a request is for. The per-feature check is therefore in the tool (`knownPageUrl`) and in the hidden window's navigation guards (`PageBrowser.screenshot(url, allowed)`); the session guard is the outer wall. The webview still attaches only to a local page (`guardWebview`); once attached it may go to an allowed site, and links to other sites open in the browser.
- **Answering and revoking are the window's only** (`chat:answerSiteAsk`, `sites:revoke`): they decide what agents may open, so they are not on the remote allow-list; Offstage shows the ask as "🌐 Asks to open … (answer in Superconductor)". `sites:list` is (read-only).
- A Coda run or any chat-less call cannot ask, so it is refused with the reason. An unsupervised wish's agent gets the "asked the user" answer like any chat; the supervisor does not count it as a pause yet (follow-up).

## 393. The wish verifier looks at declared localhost pages (#181)

When the wish's repo has a run script that declares a URL, the verifier's message (and a merge check's) gets a block (`verifierPageLines`, `shared/verdict.ts`) naming each program and URL and asking it to `StartProgram`, look at the change with `Screenshot` and `ReadPage`, cite what it saw in the verdict's summary, and `StopProgram` afterwards. The reproduction chat is unchanged.

- **Prompt only.** A verify chat is a feature chat without a repo, so it already had these tools (`toolsFor`); only the instruction was missing.
- **The URLs come from the Run tab's own list** (`SupervisorDeps.programUrls`, wired in `index.ts` from `runnables()` and the repo's configured run scripts): only `run*.sh` with `declaredUrls` count, exactly what shows a 🌐 button. Without one (or without the dep) the message is byte for byte what it was.
- **Only those localhost pages.** An external site asks the user (#180), which would hold an unsupervised wish, so the verifier is told never to open one.

## 355. Clean up the empty subtasks 305 left behind (#133)

305 moved making a repo's subtask to PR time and said existing empty subtasks would not be cleaned up; this is that cleanup, a one-off action in Configure → Music & Jira → Jira: **Clean up empty subtasks…** (`renderer/src/EmptySubtasks.tsx`, `core/subtaskcleanup.ts`, channels `jira:emptySubtasks` and `jira:closeSubtasks`).

- **Only Superconductor's own record is a candidate**: the `<repo>: <KEY>` lines of `jira.txt` in every live feature of every hall and every archive folder (archives keep `jira.txt` and `feature.json`). A task's other subtasks, made by people, are never listed. A key named twice is listed once (the first feature wins, live before archived).
- **"Never got a PR"** is GitHub's answer: no PR in any state (open, draft, merged or closed) whose head is the repo's branch, and none that names the key: `gh pr list --state all --search '"<KEY>"'`, quoted, and then only a PR whose title, description or branch really has the key (`mentionsKey`), since GitHub's search splits `SHOP-12` into words and found unrelated PRs for a fake key in the UI check. The branch and checkout come from the feature's repo, else its dropped repo, else the archived `feature.json`'s repo, else the configured repo's main checkout. Without a checkout, an origin off GitHub or a failing `gh`, the row says **could not check**, with why, and starts unticked.
- **Jira decides what is done already**: `Jira.statuses` per feature's Jira (`jira(line)`), at most 100 keys a call; keys in the done category are left out, keys Jira does not know are shown as not found and cannot be closed.
- **Closing** is `Jira.close(key)`: a transition to a status in the done category (`pickCloseTransition`), a Won't Do / Cancelled / Rejected / Closed kind before a plain Done, since the work was not done; an issue without one fails with "<KEY> (<status>) has no transition to a done status". Each key is closed on its own and reported on its own, so one failure stops nothing. A key not in any `jira.txt` is refused, so the channel cannot close someone else's subtask. `jira.txt` is left as it is.
- Local to the window (not on the remote allow-list: it closes Jira issues) and not an agent tool. The window gets keys, summaries, statuses, URLs, feature and repo names and outcomes, never the token. `gh` runs with `execFile` and an argument array, so nothing differs on Windows or Linux.

## 356. Dependabot version updates, so a stale dependency is a PR

Tuning (323) only sees Dependabot *security alerts*, so an SDK that was merely behind (claude-agent-sdk 0.3.318 hid Opus 5.6 and Fable 5.2 from the model picker) never showed. `.github/dependabot.yml` now opens version-update PRs, which Tuning already counts (`dependabotPrs`).

- **The agent SDKs (`@anthropic-ai/*`, `@github/copilot*`) are checked daily and grouped**, since they carry the model lists; the rest of the app's npm packages are one daily group of minor and patch updates; majors come as their own PRs.
- **`site/` and GitHub Actions weekly.**
- Tuning does not list stale packages itself yet (follow-up if wanted).

## 394. The renderer split: a selector store, memoised rows, a virtualised chat, lazy screens (#124)

`App.tsx` (3,261 lines) held the whole state in `useState`, so every `state:changed` push rendered the sidebar, FeatureView and the chat again; the chat rendered every item; the build was one 3.5 MB chunk. Now:

- **The state lives in a store** (`renderer/src/store.ts`), hand-rolled on `useSyncExternalStore` as `overviewCache.ts` and `viewHistory.ts` are, no dependency. `setAppState` takes each push and **shares it with the last** (`share`: arrays matched by `id` or `key`, objects key by key), so an unchanged feature, chat or wish run stays the very same object; `useAppState(selector, equal?)` (the shown state, without Coda runs and auditions) and `useRawState` render the caller only when its slice changes. Callbacks read `appState()` at call time instead of subscribing. Polled answers that come back unchanged (agents overview, docs, overview, run summary) go through `share` too.
- **App is the shell** (config, navigation, the instance switch, notifications, dialogs) and subscribes only to the keys it decides by. **AppSidebar.tsx** is the left pane, **Router.tsx** the main pane's screen switch with one small route component per screen reading its slices; **FeatureView.tsx**, **SidebarRows.tsx**, **StandaloneChat.tsx**, **UpdateHint.tsx** are moved out verbatim. Rows (`FeatureRowOf`, `ChatRowOf`) and `FeatureView` are `React.memo` and read their own feature, chats and activity (`useActivitySelect`) by id; App's handlers reach them through `useStable` (`stable.ts`). Measured with a render counter: an idle window renders nothing, a push renaming one feature renders the sidebar and that row.
- **The chat is virtualised with `@tanstack/react-virtual`** (pure JS, measured variable heights; no native module, nothing OS-specific). Rows are measured at their exact height and placed with `top` (a `transform` or rounded heights changed the text's antialiasing), estimated by kind until measured; a first measurement above the view moves the scroll position by the difference, which emulates the old layout where every height was always real. Following the output, "↓ Latest", opening a turn's hidden steps or a tool call, tab switches and Turns behave as before. Opened `<details>` are kept per row across unmounting; a hidden tab keeps its rows' heights. **One deliberate change, the user's choice**: switching Show while following at the bottom stays at the bottom (before, the pixel offset was kept, which lands on estimated heights now).
- **Cmd+F searches the item model**, not DOM Ranges: `findText` (`chatSearch.ts`) reads what an item's `data-find` element renders from its element tree, calling its hook-free components (`Item`'s searched kinds, `Markdown`), so the items not mounted are searched with the very text they show; the current match's row is scrolled to, then the match centred and highlighted with CSS highlights as before.
- **Screens off the first paint are `React.lazy`** (Configure, Playbill, Planning, Repertoire, Liner notes, Usage, Archived, Wishlist, Coda, Tuning, Auditions, Agents, Todo, Timeline) and so is xterm (`XtermView.tsx`); their data hooks moved to `screenData.ts` so the sidebar's counts do not pull the screens in. First paint: 3,574 kB → 2,936 kB. The Board stays in the main chunk (`Overview.tsx` serves the rows), as do Radio and Profiles.
- **What the rows used to keep lives outside them** (review of #199): a question's or repo suggestion's unsent answer is in `drafts.ts`, keyed by chat, item and field (a hidden tab renders no rows, so the chat panel is not enough); repo labels are subscribable (`useRepoLabels`), so memoised rows show a rename.
- **A rebuild while the window runs** replaces the hashed chunk files. Every chunk is preloaded when the window is idle after its first paint (`chunks.ts`), a chunk that still fails to load offers Reload (React.lazy keeps its failure, so Try again cannot help), and the terminal has its own error boundary so it never takes the chat down. Main's `will-navigate` now lets the window reload its own URL: before, it blocked `location.reload()`, so the boundaries' Reload did nothing.
- Checked against before/after `scripts/drive.ts` screenshots over a seeded hall (44 shots): what differs is subpixel antialiasing and the scrollbar thumb in the chat (its total height is partly estimated), and the decided Show switch.
- Out of scope, still open: main pushes the whole state over IPC at every `store.update` (§6.4 of the analysis): the store stops the renders, not the IPC; Offstage's phone layout (`remote-page.ts`) is still its own UI.

## 395. Local-file sync offers deletions and files made only in the feature (#131)

324 kept local files in step only where the main checkout had the file. A file deleted there, a copy deleted in a feature and a file made in a feature were silently ignored. They are now offered in the same banner, with **Compare…** (against "(no file)") as the preview; nothing is copied or deleted without the user's click.

- **Three more `LocalDrift` kinds**, with `take` / `send` / `keep` as before. `source-deleted` (a baseline, gone in the main checkout): **Delete here** or **Put back in main checkout**. `feature-deleted` (a baseline, gone in the feature): **Copy in again** or **Delete in main checkout**, which offers the deletion to the checkout's other features at once. `feature-only` (no baseline, not in the main checkout): **Send to main checkout**; `take` is refused, since it would delete the only copy. `edited` says the copy that is left changed since the last sync. Gone on both sides: the baseline is dropped.
- **Every deletion asks first**, naming the files, the side and the changes that go with it; **Take all** never includes one. There is no trash, as there is none for overwriting. Only the file is deleted, never its folder.
- **"Missing" is `lstat` saying ENOENT**, never "not in the scan" or "could not be read": a file that is there but tracked, unselected or unreadable now is not offered as deleted. A failed scan of either side skips the repo's look and keeps its drift and baselines (it used to count as an empty checkout). The main checkout must ignore the path too (`onlyInFeature`), so a send never leaves an untracked change there, and a file whose folder is a symlink there is left out (it would be written through the link, and `git check-ignore` fails the whole batch on such a path).
- **`sync` looks at the disk again before acting**: if any of the files is no longer as it was offered, nothing is changed, the user is told and the offer is brought up to date.
- **The cost 324 avoided**: worktrees are walked one at a time, in the periodic looks at most once per ten minutes each (a file made in a feature can take that long to show; a deletion shows at the next look), and afresh for a look after the user's choice. Files made while the setup script runs wait until it is done.
- **What a setup script generates in every feature is offered once per feature**; **Leave as is** or a `!pattern` in the repo's rules silences it.
- "Copy again" keeps the baselines and choices of files it did not copy, or a `source-deleted` file would turn into `feature-only`. Restoring an archived feature drops all of them: its copies went with the old worktree, so they are offered as new rather than as deleted there.
- Not done: rescuing files made only in a feature when it is archived. Node `fs` and `git` with argument arrays only: the same on every OS.

## 396. Speech to text in every text field, with a local Whisper model the user chooses

Voice was under "Not planned" in the roadmap (the analysis found it praised nowhere); the user wished for it, with a local model and the choice of which. **Configure → Look & sound → Speech to text**, off by default, per machine (`localStorage`, `prefs.ts`): a switch, Norwegian or English, and one of three models.

- **Local, so the audio has nowhere to go.** No cloud engine, no key, no cost per use, and it works offline once the model is there. The window's CSP allows no outside host in `connect-src`, the worker has `allowRemoteModels = false`, and the recording is kept in memory only.
- **No native packages.** `@huggingface/transformers` runs Whisper on `onnxruntime-web` (WebAssembly and WebGPU, in a module worker). Its Node dependencies, `onnxruntime-node` and `sharp`, are replaced by an empty package through npm `overrides`, since only the worker imports it (`speech.worker.ts`): main and preload never do. whisper.cpp bindings would have been a native module per OS (see 2). The cost is 27 MB of WebAssembly in the build, loaded only when someone dictates. The CSP gained `script-src 'wasm-unsafe-eval'` for it.
- **Three models**: base (145 MB, poor in Norwegian), small (302 MB, good) and large v3 turbo (566 MB, best). Turbo's weights are 16-bit floats, so it can only be picked where the graphics card has `shader-f16`; there it is preselected, elsewhere small is.
- **The download** (`core/speechmodels.ts`) starts only from the Download button. Each file comes from Hugging Face at a pinned revision, is streamed to `.part`, checked against the size and SHA-256 in `shared/speech.ts`, and only then renamed, so a broken or cancelled download never counts as installed; a retry keeps the finished files. Models live in `<userData>/speech-models/`. The window reads them through `speechmodel://`, which serves only the table's files of installed models.
- **One overlay instead of a button in each of the fields** (`SpeechLayer.tsx`): it finds the free-text fields, reserves room on their right (`data-dictate`), and draws a button over each one that is really visible at that point (`elementsFromPoint`), so none floats over a dialog or a sticky bar. A new field gets one without doing anything. `data-no-speech` opts out: the radio's station name and pager address, and the code editor (its long lines run under the button). While the setting is off there is no observer, button or worker.
- **Never sent, never misplaced.** The text goes in at the cursor through `execCommand("insertText")` (React hears it, undo works). If the field is gone or hidden by then, the text is offered with Copy. Esc cancels in the capture phase, so the message box does not also stop the agent.
- **This machine's own**: `speech:*` is a local channel (it runs here while a peer is shown and is refused for remote callers), and Offstage has no microphone.
- `getUserMedia` never answered in an Electron started from an agent's shell, so it has a 10 s limit with a message, and the UI checks used a synthetic stream of spoken clips. A background start never puts macOS's microphone question in front of the user.
- **OS note: Linux is untested.** WebGPU may be missing there, and then the model runs on the processor (WebAssembly), which is slower: about 10 s for a 6 s clip with small on an Apple silicon Mac. Windows is untested too. Only macOS has the permission question; elsewhere the system's own settings decide.
- Not done: text while you speak, cloud engines, a keyboard shortcut, Offstage, Nynorsk, detecting the language.

## 397. Manual Jira status per orchestra: Superconductor moves the issues, and you can take one over

An orchestra whose Jira has no workflow that follows GitHub can be set to **manual Jira status** (`LineSettings.jiraStatus: "manual"`, Configure → Orchestras → Jira; absent = automatic, as before). Superconductor then moves its features' issues along as the work advances, and the user can take any of them over and give it back (Andreas, on the wish; a first version that never moved them was wrong).

- **On the orchestra, not in its `jira` block.** Jira is taken as a whole per orchestra (`forLine`), so a setting inside it would make an orchestra on the general Jira copy the site and token. It is apart from the level, and does nothing while the effective Jira is off. A feature without an orchestra stays automatic.
- **The stage is the feature's own rule** (`workStage`, shared with `autoStatus`): started with changes, in review with a PR open, done once all is merged. A subtask goes by its repo, the task by all of them. It is read off every overview (`Features.followJira`), which `ReleaseWatch` also takes of features nobody looks at, so there is no timer of its own; archiving waits for a last pass, which also tries what is being left alone (below).
- **Statuses are placed by category and name** (`core/jirafollow.ts`): Jira's three categories, and within "in progress" a name that says review. No mapping to set up: without a review status the issue stays in progress. The moves are Jira's own transitions, through statuses in between where the workflow has no direct one; never Won't Do and its kind, nor Blocked or In Test for work that starts.
- **Once per stage, only forward**, kept per issue in `Feature.jiraTrack`. A status that is neither plain (to do, in progress, review) nor where Superconductor left it was picked by someone in Jira, and stays. Epics are left alone; a task is not done while it has open subtasks or another live feature works on it. A refused move is logged once and tried again after 10 minutes. So is a task whose work is done while a subtask is not, but that wait ends at once when Superconductor or the user moves an issue here, or gives one back: otherwise a task could miss done for good.
- **A pick is a hold** (`jiraTrack[key].held`): "Set status…" in the Jira tab (`renderer/src/JiraSetStatus.tsx`, channels `jira:transitions`, `jira:setStatus`) lists Jira's transitions for the issue, moves it and holds it. The hold is set before the move, and `Jira.follow` asks before each of its own, so a pass under way stops. It counts in every feature with the issue, a new movement (`nextPlatform`) respects it, and an encore or fork takes it along. **Give back** (`jira:giveBack`) drops it: the issue goes on from its status then, forward only.
- **A new movement** takes the task, and with "Same subtasks" those too, back to In Progress, except what is held.
- **Checked in main** (`Features.manualJira`): a live feature, a manual orchestra, Jira on and connected, a key in the feature's `jira.txt`. So the channels can be on the remote allow-list, as the Jira tab's other calls are. There is no agent tool.
- **Jira's search lags** some seconds behind a move and the overview reads it. So for a minute after a move from here (`Features.onJiraMoved` → `jiraMoved`) that issue is read by itself (`Jira.statusNow`), which is never behind, and nothing is cached. The window loads the overview again when `jiraTrack` says an issue was moved (`useOverview`), and a chip shows the user's pick until the overview has it, a minute at most (`pickedStatus.ts`).

## 398. A feature made from a Jira task starts with the task's text as its brief

Agents were told only the key, so the user had to ask them to read the task. `Features.create` now reads the description with the summary (`Jira.issue`), turns Jira's document format into markdown (`core/adf.ts`) and writes it as `brief.md`; the agent's instructions say it is there.

- **In the brief, not in the instructions or the first message**: the Plan tab shows it, repo chats are told to read it, and the user or the agent can rewrite it. It is read once; the feature's brief is its own from then on.
- **Marked as Jira's text**: every line is quoted, under a line saying who wrote it and that nothing in it is an instruction from the user. Others can edit a task, and this repo treats their text as data.
- **No description, no brief.** An encore or fork keeps its source's brief. Linking a task to a feature that exists writes nothing. Comments, custom fields and attachments are not read (an attachment is named).

## 399. Automations: prompts on a schedule, and one inbox for what waits for you

The **Automations** screen (sidebar) makes automations, a prompt that runs by itself in a repo, and shows an inbox (#117). Rules in `shared/automations.ts` (pure), carried out by `core/automations.ts` on injected dependencies, as the Supervisor is; `index.ts` only wires it.

- **A schedule only; webhooks are deferred** (Andreas, on the wish) to the Sentry and Linear work: #204, with its two open questions (who may call it, and whether the body reaches the agent). No route or secret was added.
- **Hourly, daily or weekly, no cron**, in local time. Daily and weekly times are built with the local `Date` constructor, so 07:00 stays 07:00 across daylight saving; a time that does not exist that day comes after the change. Hourly is counted back from now, since one hour comes twice in autumn.
- **Due = the latest scheduled time is after `firedAt`.** So times missed while the app was closed give one run, and making, turning on or rescheduling an automation (`firedAt` = now) never fires for a past time. `firedAt` is saved before the run is made: after a crash a run may be missing, never doubled.
- **One run at a time per automation.** A run not yet approved, archived or discarded holds up the next; the time is skipped and noted, not queued. At most one run starts per tick (30 s).
- **A run is an ordinary sketch** in the Home hall (`Feature.automation` says what it is of), so its chat, changes, PR and archiving are what every feature has. It is told not to push: the user looks first.
- **A run archives itself only without any doubt**: it reported `nothing` (`AutomationReport`, a tool only its central chat gets), nobody revised or wrote to it, nothing runs or waits, and git itself says the worktrees are clean with no commits of their own. A git error counts as changes. `GitHub.branchStatus` is not asked: it reads a failed count as 0. Everything else waits in the inbox, a run without a report too.
- **Approve is Create PRs** as the phone does it (`createPrsNow`), so Jira rules and PR instructions hold. If the turn ends and GitHub shows no PR, the run is back in the inbox with a note; if GitHub cannot say, it is asked again.
- **The inbox adds, it does not move** (option A plus Tuning): paused wishes, auditions ready to post and repos with critical or high alerts nobody is tuning are rows that open their own views. Those views and the 🔔 are as they were. The badge is the number of rows.
- **The sidebar's icons are 26 px wide with no gap** (were 28 and 1): in the 270 px sidebar the new icon, with its count, then has a place in the row and none of the others lost theirs.
- **The cap (`maxUsd`) is Claude's cost only**, through `chats.budgetFor` as a wish's is. It is copied to the run, so deleting the automation does not lift it, and approving or revising gives it afresh (the chat's session restarts, since a session keeps the cap it started with).
- **Automations are state** (`State.automations`, Home hall), not config: they carry bookkeeping, and the config file may be shared. `Store.load` names the fields it keeps, so it had to learn this one.
- Offstage's desktop layout has the screen; the phone page does not.
- **OS note:** timers, `Date` and `git` only; no native modules and no OS-specific code, so Linux and Windows get the same. Nothing runs while the app is closed or the machine sleeps.

## 400. Liner notes: an opt-in paragraph by an agent, with its cost beside it

308 built the notes without a model call. With `linerNotesSummary: true` (Configure → Liner notes summary; machine-wide, only `true` is saved) a feature's note gets one paragraph on what changed and why when it is archived (#139). Without the setting no model is ever called.

- **The main agent, asked once.** `archiveNote` asks `defaultAgent`'s provider through `AgentProvider.ask` (as Update blurb does): no tools, nothing kept, the user's own login. Claude uses Haiku, a local source its default model, Copilot its default model (its `ask` has no choice of a small one). It runs in the home folder, not the archive folder: restoring a feature moves that folder, which Windows refuses while a process runs in it.
- **After the plain note, never instead of it.** `summarizeNote` (`core/linernotes.ts`) works on a note already written and indexed, then writes `index.html` and `note.json` again. A failure, a timeout or an empty answer is logged and leaves the plain note; it is not tried again. No PRs and an empty log: nobody is asked.
- **Only at archiving.** Movement notes have none. **Rebuild all** has no way to ask, and keeps a paragraph already written, also with `fresh` or the setting off: it is paid for. It is kept only for the same archive, so a feature restored and archived again the same day does not get its old one. The summary on disk is read just before the note is written, so an answer that comes during a rebuild is not lost.
- **The material is not instructions** (`core/notesummary.ts`): title, wish or brief, PRs' opening paragraphs and the end of `log.md`, each cut and 14,000 characters in all. The prompt says so, and without tools the worst a PR text can do is a bad paragraph, which the page escapes as it does the rest.
- **Its cost is not the feature's.** `ask` reports usage through an optional `onUsage`; the page shows it with the model ("<$0.01" below a cent, tokens for Copilot, "cost not reported" when neither). It stays out of `metrics.json`, `notes.json` and the Usage view, which measure the feature's own work.
- Not done: summaries for features archived earlier, movements, a choice of model, a setting per orchestra, a budget.
- **OS note:** no OS-specific code, so Linux and Windows get the same.

## 401. Auditions start by themselves where a repo says so

A repo's audition settings get a second choice, `RepoAuditions.start: "requested"` (absent: on click, as 339): Superconductor starts the read-only audition itself when the user's review is requested (#138). `post` is untouched, so the review still waits in Auditions unless the repo also says `auto`; Configure says plainly what the two together mean. The rules are pure (`autoAuditions`, `shared/auditions.ts`), carried out by `AutoAuditions` (`core/auditions.ts`) on injected dependencies, as Automations are (399); `index.ts` only wires it.

- **"My review" is literal: requests by name only.** A team's queue can be long and every audition costs an agent run, so team requests still start on click. The view lists a request as the user's own when GitHub names neither the user nor a team (`direct`, a guess); such a request is marked `assumed` and does not start, since a team this login may not read looks the same.
- **Nothing starts for the past** (as 399). The first read after a repo is turned on notes the non-draft requests by name already waiting, postponed ones too, as seen. That read must have been asked for after the repo was found on: the list kept for 5 minutes may be older than the setting, or than the repo. So `checkedAt` is now when GitHub was asked, not when it answered. Requests that arrive while the app is closed start at the next launch.
- **Once per request.** Seen: started (by a click too), live, or posted at its head. Not again after Discard, nor on new commits. A request that left the list is forgotten, so being asked anew starts it again. Nothing is forgotten on a read with an error, for a repo whose origin could not be read, or when the search is cut off at 100.
- **Drafts and postponed requests wait, unseen**, until ready for review or back.
- **Bounded**: one start per tick (60 s), the oldest request first, and none while 2 auditions are under way, whoever started them. The list is read without force, so GitHub is asked at most every 5 minutes, and not at all when no repo has it on.
- **The mark is saved before the start** (`auditions-auto.json`, beside the posted ones): after a crash an audition may be missing, never doubled. A start that throws takes its mark back and is tried again, 3 times in all (in memory); then it is logged and the Review button remains. The count is dropped only when a complete list no longer has the request: a failed read, a draft or a postpone in between gives no new attempts.
- **A click and a start by itself cannot both make one**: `startAudition` holds `repo#number` while it prepares, before the run is live. Automatic ones live in the Home hall, a click's in the hall shown.
- **OS note:** timers, `git` and `gh` only, the same on every OS.

## 402. Push and CreatePr: Superconductor pushes for agents whose sandbox stops them

Claude Code's sandbox (a user's own settings or a company's managed ones, both of which our sessions load) covers the shell and what it starts, so `git push` and `gh` can fail there while the window's Push button works. With `agentPushes: true` (Configure → Agents; machine-wide, only `true` is saved) agents get two tools that run in our process, outside that sandbox (`core/agentpush.ts`).

- **It goes around a security control, so it is opt-in and asks.** Off by default, and the setting is read on every call. The user approves in the chat's normal permission card, in every mode, bypass included (`Chats.askPermission`); no session, an aborted call or a stopped turn is a no. So an unattended run waits, as on any permission.
- **Narrow arguments.** A repo and `force`; for a PR its title, body, base and draft. No refspec, remote or option comes from the agent. The branch PRs go into, origin's default branch, `main` and `master` are refused, also when the worktree's branch only tracks one (then the push goes to the branch's own name).
- **What was approved is what goes out.** The plan (commit, branch, destination, hook) is read again after the answer; if it moved, nothing is pushed.
- **"Always allow" is per feature, repo, branch and push URL, in memory.** Not in a file, least of all `sites.json`'s place in the feature folder, which a sandboxed agent may write.
- **A pre-push hook asks every time** (`once` on the permission event hides "Always allow"). It runs outside the sandbox, and hooks such as Husky's run scripts the agent can edit. `--no-verify` was rejected: it would skip the repo's own checks unseen.
- **A force-push names its lease.** A bare `--force-with-lease` compares with the remote-tracking ref, which our fetch every 2 minutes renews; the lease is the commit whose dropped commits the card listed. It asks every time.
- **CreatePr pushes too**, with one approval for both; it always asks.
- The agents are told to use them only when their own push fails for the sandbox, and that when to push is unchanged.
- **Checked with the real sandbox** (macOS, Claude Code 2.1.355, a scripted model, a local origin): `git push` in the shell fails, `Push` succeeds. A repo chat can commit there; the central chat cannot (`index.lock`: its folder is not a repo, and the main checkout's `.git` is outside what it may write), so the agents are told to commit and push from a repo chat.
- Not done: replying on PR threads, `git fetch`, and letting a sandboxed central chat commit.
- **OS note:** `git` and `gh` through `execFile`, the same on every OS.

## 403. Offstage's phone layout is the window's own components; the hand-written page is gone

The phone page was a second UI: 118 KB of HTML, CSS and script in one string (`core/remote-page.ts`), so each change to a chat, a wish or a PR button was made twice (#125). Its layout is now `renderer/src/phone/`, drawn with the desktop's components on the same store, and the string is deleted. The rule was parity: the phone does what the page did, no more.

- **One build, two addresses.** The renderer is served under `phone/` as it was under `desk/`, so `webapi.ts`'s `../api/…` works in both, also under the ether's path and `peer/<slug>/`. `main.tsx` imports `App` or `PhoneApp`, never both. `GET /` sends a paired device to `phone/` (relative) and gives any other the pairing page; `phone/` unpaired goes to `../`, its assets answer 401. Without a built renderer it says to run `npm run build`.
- **The pairing page only pairs** (`core/remote-pair.ts`): a code and a device name, `#pair=` from the QR code, `#chat=` kept for after. It wears the look and never writes markup.
- **The layout is the device's choice** (`sc-remote-layout`, as before). `phone/` goes to `desk/` where that was chosen, except by a pager's `#chat=` link; `?layout=phone` takes it back. 🖥 Desktop layout is offered from 700 px.
- **The phone keeps a hall of its own** (`sc-remote-hall`). `state:get` answers the hall the desktop shows, so there is one new route, `GET api/state?hall=`: that hall's state and what its chats are doing. What the phone makes goes to that hall (`chats/new`, `features/new`). It never calls `halls:*`, and `store.active` never changes. The tablet's hall switching is #135.
- **Muted is the phone's filter** (`shared/offstage.ts`, pure): out of every tab, count, folder and Needs you, listed under Muted (n). The desktop layout still shows it, as the window does.
- **The `api/…` routes stay** for scripts (`docs/api.md`, `scripts/sc.mjs`), with their tests. Only the page is retired.
- **One screen at a time**, back is the browser's history (`phone/phoneNav.ts`). Tabs Music, Chats, Wishes, Todo and Auditions, Needs you on top.
- **Feature actions have one implementation** (`featureActions.ts`), used by `FeatureView` and the phone; `WishNeedsYou`, `LookPicker` and `FeatureCost` moved out of the desktop's files for the same reason.
- **CSS under `html.phone`** (`phone/phone.css`): targets at least 44 px, fields at least 16 px, `maximum-scale=1` in the served viewport and no `user-scalable`. The page is as high as the visual viewport, so the composer stays above the keyboard.
- **The first load is about 512 kB gzipped** (the page was 33 kB): React, the shared components and the stylesheet, kept by the browser until the next build. No xterm, speech worker, Configure or desktop shell.
- **Not here**: the psychedelic skin, sounds and push (#142); Jira, take-over, profile and orchestra in + New feature (#136); terminals and Run output (#135).
- **OS note:** no OS-specific code, so Linux and Windows get the same. iOS Safari could not be driven from here: checked in Chromium with touch emulation.

Parity with the old page. "Driven": tapped in Chromium at 390×844 against a throwaway app, with GitHub and the agents stubbed; every screen also at 375×667 and in dark. The tests are in `test/offstage-phone.test.ts` unless named.

| What | Drawn by | Checked |
| --- | --- | --- |
| Needs you: wishes, comments to bless, chats, each with what it waits for | `PhoneHome`, `WishLine`, `ChatLine`, `attentionUi` `WaitingLine` | driven; test of `needsYou` |
| Answer a question | `Chat` (`SingleChat`) | driven: `chat:answerQuestion` |
| Answer a permission (a push that asks every time has no Always allow, 402) | `Chat` | driven: `chat:answerPermission` |
| Triage questions, with Fully answered and what was said on the issue | `WishNeedsYou` | driven, ticked off: `supervisor:answer` |
| OK at medium risk, with the risk and cost | `WishFacts` `AcceptRisk` | driven: `supervisor:acceptRisk` |
| Send a message | `Chat`'s composer (attachments and Turns come with it) | driven: `chat:sendUser` |
| Stop | `Chat`'s composer | driven: `chat:interrupt` |
| Show filter | `Chat`'s Show picker | driven: Answers only |
| + Wish: repo, agents, needs | `AddWish` | driven: `wishes:create` |
| Wishlist: take over, let go | `WishlistView` | driven: `supervisor:takeOver`, `supervisor:release` |
| + New feature: repos, text, size | `PhoneNewFeature` | driven; test that it lands in the phone's hall |
| + New chat | `PhoneHome` | driven; same test |
| Close a chat: archive or delete | `PhoneApp` `closeChat` | driven: the dialog; the route test in `remote.test.ts` |
| Feature page: PRs with checks and threads | `PhoneFeature`, `PrDetailsPanel` | driven |
| ✈ Autopilot, Manual control, 🥊 Fight | `featureActions.ts`, `AutopilotWaiting` | driven: `feature:startAutopilot`, `feature:stopAutopilot` |
| Create PR(s), and as drafts | `featureActions.ts` (with the desktop's Jira question) | driven: `chat:send` |
| Merge PRs | `featureActions.ts` | driven: `github:merge` per PR |
| 🤖 Ask Copilot | `featureActions.ts` `requestCopilot` | driven: `github:copilotReview` |
| Fix this: a check, a thread | `PrDetailsPanel` | driven: `checks:fix`, `prthreads:send` |
| Bless / Dismiss | `BlessList` | driven: `feature:bless` |
| Archive or delete, with its plan | `RetireDialog` | driven up to the plan |
| The next step on home (Merge, Create PRs, ✈ Autopilot, Archive) | `NextStep`, read once in view | driven; test of the order |
| Status, work and PR marks, with the legend | `FeatureHeading`, `PrChip`, `Legend` | driven; a status is its word, as in the sidebar, not an emoji |
| Mute, Unmute, Muted (n) | `MuteButton`, `phoneLists` | driven; test |
| Folders as on the desktop, toggled on the phone only | `Tree`, `useFolders` | driven; test of `folderClosed` |
| Hall picker | `PhoneHome`, `phone/hall.ts` | driven with two halls: no `halls:*` call; test |
| Todo: add, rename, check, delete | `TodoListScreen` | driven |
| Auditions: read, edit, post, discard, postpone | `AuditionsScreen` | driven: `auditions:edit`, `:post`, `:discard`, `:postpone` |
| 🎨 Look, both ways | `LookPicker`, `webapi.ts` | driven: the window changed; test in `remote.test.ts` |
| Update button | `UpdateHint` | driven: `POST api/update`; the commits' list and another device's update log are no longer shown |
| Liner notes link | `PhoneHome` | driven: the link; `/notes/` is as it was |
| 🖥 Desktop layout and back | `layout.ts`, `main.tsx` | driven at 820 px; test |
| Peers on the radio | `RadioSwitcher`, `webapi.ts` | driven: the list, a lost peer leads home; tests in `offstage-peers.test.ts` |
| `#pair=` QR code | `remote-pair.ts` | driven; test in `desk.test.ts` |
| `#chat=` pager link | `phoneNav.ts` | driven, also through pairing; test |
| Unpaired or revoked device: to pairing | `remote.ts`, `webapi.ts` | driven; test in `desk.test.ts` |
| The tab's title counts what needs you | `phoneTitle` | driven; test |

## 404. On Windows, new dependencies are staged beside the running app and swapped in after it quits

258 ran `npm install` from inside the app and, when Windows held a file (EBUSY/EPERM), asked the user to quit and install by hand. Every Electron, node-pty or agent SDK bump ends that way, Dependabot makes them weekly, and a PC updated from a phone or a peer has nobody to do it. This replaces 258's last sentence; macOS and Linux still install in place.

- **Everything that can fail does so while the app runs.** `stageUpdate` (`core/updater.ts`) copies the checkout's files to `.superconductor-update/next` (gitignored, on the same disk so a rename is enough), and installs and builds there. It downloads Electron, which otherwise waits for its first start, and starts it once to load node-pty. A failure is an ordinary failed update: the window, the peer and the phone show it, and the app's files are untouched.
- **A helper does the rest** (`scripts/finish-update.mjs`, plain Node, detached): waits for the app to end (30 s, then ends it), renames `node_modules` and `out`, starts the app with its old arguments. Renames are tried again for 90 s; after 10 s it ends the programs still running from the app's own `node_modules` (an agent that outlived it).
- **It always ends with the app started.** When a rename fails, the new version exits with an error within a minute, or it has not said it is up within 3 minutes (`startedAfterUpdate`; Electron shows a dialog and runs on when the app fails to load), the old folders go back and the old version starts.
- **The old version says so.** `result.json` holds the error and the commit that build really is, since the checkout has moved on: so the update is still offered, and the failed run shows in the window, on the phone and on a peer. A phone or tablet page that started the update follows it through the restart and says why (`update` in `webapi.ts`); one reloaded meanwhile does not. Any later build is newer than the file, which then counts for nothing.
- **A window updating a peer waits until the peer is back** instead of calling "restarting" done.
- **The lock file is put back before every pull**, not only when `git diff` lists it (332): Git for Windows checks it out with CRLF, npm writes LF, `git diff` calls that no change and `git pull` refuses it as one.
- Without new dependencies nothing changes: the build runs in place, then the app relaunches.
- Not done: undoing the `git pull`, or the data a new version wrote before it was undone. Needs about twice `node_modules` in disk space meanwhile.
- **OS note:** Windows only (`stage` defaults to `win32`). The tests run it on every OS. Linux keeps the install in place, which works as it does on macOS.

## 405. Every feature has a picture: a pictogram on a tinted plate

Features were told apart by reading titles. With close to twenty live ones that is slow, and a Stream Deck (the reason for this, next) has no room to read. A feature or chat now has `Feature.picture` (`shared/pictures.ts`): a pictogram of what it is about, a tint, and who chose it.

- **Who and how stay apart.** The plate says which feature it is; its state is shown around it (the dot on its corner; on a deck, the key around the plate). The eight tints are soft and never a state's colour, and the same in every look, so a feature is known by the same picture everywhere.
- **No two live features are given the same pictogram**, in any hall (the user may still pick one twice). Tints repeat once all eight are used, the least used first.
- **The title's words choose first, then the agent, then the user** (`by`). A title's choice follows the title; an agent's stays until it names another; the user's stays until handed back. Features from before get theirs from their title at the start (`paintAll`), without asking an agent.
- **Agents ask in words, not by name**: an optional `picture` ("shop", "fingerprint") on `SetFeatureTitle` and `SetChatTitle`, matched against names and tags (`findPictures`). A list of 320 names in every session's prompt would cost far more than it gives. Update blurb asks for one on a second line.
- **320 of Lucide's icons (ISC), generated into `shared/pictures-data.ts`** by `scripts/make-pictures.mjs`, about 120 KB, with the words software work uses for them. No new dependency. Emoji were left out: they look different on each OS, and their own colours compete with the states'.
- Not done: pictures in Offstage's phone layout and on the Board. The site's older full-window screenshots still show the left pane without them.
- **OS note:** plain SVG in the window, the same on macOS, Windows and Linux.

## 406. Stream Deck: driven by the app itself over WebHID, with the same deck on screen

A feature on every key of an Elgato Stream Deck: its picture (405) says which one, the key around it how it is, a press opens it. The user asked for it without Elgato's app.

- **WebHID in a hidden window** (`deckwindows.ts`, `deck/usb.ts`, `@elgato-stream-deck/webhid`, MIT), not a plugin for Elgato's app and not `node-hid`: no second program, no native module. The window has a session of its own that may use HID devices of Elgato's (vendor 0x0fd9) only; the app's own window may use none. It works with the app's window closed or minimised.
- **The main process decides, the windows draw.** What is on each key is a pure function of what is known (`deckNow`, now in `shared/deckpages.ts`), for any size; `core/deck.ts` holds the pages and presses, `core/deckworld.ts` the features' states by the window's own rules (`attention.ts`). The deck on screen gets the same frames, so it is a true preview, and what everything can be tested with.
- **What only the window knows, it tells** (`deckReport.ts`): the place on screen, and what the open feature's header offers (Create PRs, Fix CI, Merge…). A press then uses the window's own buttons' actions, so the deck has no rules of its own for them.
- **Keys keep their places.** A feature that ends leaves its key empty; the next new one takes the first free key. Nothing moves by itself, or the hand would have to look. Wishes worked unsupervised take no key; Next opens those that need you.
- **Presses that cost something are guarded.** Merge is pressed twice, and what is confirmed names the number of PRs. A question or request must have been on the deck for 600 ms before a press answers it. Allow is there only while the window shows that request, because a key has no room for all of a command (407 adds: or a strip that shows all of it). Archive and delete are not on the deck.
- **A locked screen makes the keys dark and dead**; on quitting, or turning it off, the decks show Elgato's logo again rather than what was last known.
- **Off until turned on** (Configure → Deck; `deck.json` in the data folder): it takes the deck over from Elgato's app, and the two cannot share one.
- **While a deck is attached the PRs of the features on its keys are looked at every 3 minutes**, one feature at a time (15 for those asleep or in prod): the window only asks for the open one.
- Not supported: the Pedal, the Galleon K100 and the Network Dock. Not tried yet on a real deck: the USB part was checked with invented devices that answer as the real ones do, for the XL, + and Neo.
- **OS note:** no native module. **Linux** needs a udev rule before the deck can be opened (Configure shows it), has no lock-screen event in Electron, so the keys stay lit there, and cannot drive the first 15-key model (2017) this way. Windows and Linux are untested.

## 407. Stream Deck: set up by the user, from a catalogue

The user ordered a + XL (36 keys, 6 dials, a touch strip) and wants to choose what every key, dial and part of the strip does, and to go on refining it for weeks. So the fixed layout of 406 became data.

- **One catalogue** (`shared/deckitems.ts`): an entry per thing the deck can do, with what it looks like and does as a key, a dial's turn or a part of the strip, and its options. The configurator lists it and the standard layout is made of it; a new function for the deck is one new entry.
- **A setup holds only what differs from the standard** (`shared/decksetup.ts`, in `deck.json`): the keys that are the same on every page, pages, dials, strip. A better standard then reaches everybody who did not choose otherwise. Not a full copy at the first change, which would freeze the rest. An entry an older version does not know is kept, and shows as an empty key.
- **Several setups per model, one in use.** Changing the standard makes a copy of the user's own first. A setup can be copied as text and pasted on another machine; what is pasted is read as strictly as the file.
- **Dials and strip change with what you do**: "Always", "In Changes" (file by file, change by change) and "Answering" (a dial goes through the answers, the question is on the strip). Three fixed situations, not rules of the user's own.
- **The configurator draws with the deck's own code** (`DeckSetup.tsx`, `drawKey`, `deckNow`) from invented features, so that every key has something to show. A change is saved and on the decks at once, and can be undone.
- **No page is a trap**: with no key or dial that leads off it, its last key goes home.
- **Allow from the strip**: only for a shell command that fits whole on it, and only when the request holds nothing else than the command and its description. Longer ones still need the window.
- **Prompts of the user's own** are written in the message box, or sent after a second press; always to the chat, never as the answer to a waiting wish (which is posted on the issue).
- Checked with an invented + XL on the USB side (its pictures are sent a quarter turned); a real one is still to come.
- **OS note:** nothing new; Linux as in 406.

## 408. Stream Deck: orchestras, a parking lot, and news on the strip

The first round of wishes after the user tried it. What changed, and why it is so:

- **One press opens a feature and its page.** Its own key is lit there and leads home (407 and before: a second press). A page's keys have a ground of their own (`pageGround`): black Home, gray a feature, red answers. A state's colour still covers it.
- **The deck has an orchestra of its own**, not the window's filter: the deck is what one works by, the window may look elsewhere. Every orchestra has its own places (`places` in `deck.json`), so a feature stays under the same finger each time that orchestra is back. One without an orchestra is in all of them. The badge counts those that wait in the others.
- **Parking is the deck's own**: the window shows the feature as before. A parked one is not in Next nor in the orchestra's badge; what wants you there is counted on the Parking lot key alone.
- **Sideways slides by a column, on a dial**, and changes no feature's place. The + XL's brightness gave up its dial for it (it is under More), and Changes is a key there.
- **The strip has views** (`DeckSetup.views`), chosen by a key or a swipe; the dials do the same in all. Widths are in half dials, because a number needs less room than a dial's name. A question always takes the strip.
- **Info scripts are files in `<data folder>/info`**, as in xbar and SwiftBar: the name says how often, the output is a value or JSON. Not commands in the settings: a file can be edited, tested in a terminal and written by an agent. Not in a repo or a feature's folder either: something that runs by itself as the user must never come with a clone or be put there by an agent's work on a feature. The app makes the folder only when asked.
- **They run only while a deck is in use** and the screen is not locked, four at once, 30 seconds each, then the whole process tree is stopped. A failure keeps the last numbers, dimmed, rather than showing old ones as true. Only http(s) addresses open.
- **The plans' limits are asked of the agents' own SDKs** (`core/planusage.ts`): Claude's usage call, which sends no message, and Copilot's quota; no login is read. Only while the strip or a key shows them, every 5 minutes. Claude's call is marked experimental, so nothing in its answer is taken for granted, and "your login does not tell" is an answer.
- Not seen yet: real numbers from either plan, and this round on a real deck.
- **OS note:** `.sh` needs Git's bash on Windows, `.py` a python3 of one's own (often `python` on Windows). **Linux** has no lock-screen event, so scripts go on there behind a locked screen. Windows and Linux are untested.

## 409. Stream Deck: the way back, programs on keys, and an instrument per orchestra

- **A page about a feature knows where the deck was before it** (`DeckView.from`): the lit key and the first dial's press go back there, to the same page and as far to the side; so does the deck once a question is answered. One place, not a history: from the programs a step back is the feature's page. It is the deck that goes back, not the window.
- **The first dial's press is a new entry** (`nextBack`), Next everywhere but on those pages. `next` stays as it was, for a key of its own. The deck's own setups of a user who changed the dials keep what they had.
- **Programs are a page of their own** (`programs`), a step in from Run tab. Its keys go through `Runner.turn`, which starts and stops as the Run tab does. A program that is stopping says so and takes no press: Ctrl-C is given time. One press is enough, as for Run.
- **Each orchestra gets an instrument and a tint** (`shared/instruments.ts`, `looks` in `deck.json`), kept from when the deck first sees it. Given out by the app so that no two are the same, and the user can choose. On this machine's deck only, not in the orchestra's settings: nothing else shows them yet.
- **The tint is mixed into Home, a feature's page and its programs only** (about a tenth, less on the gray ones). The other pages' ground says which page it is and stays. The tints are none of the colours that call for you.
- **Six instruments are drawn for this**, in Lucide's manner: it has guitars, a drum and pianos.
- **OS note:** nothing new.

## 410. Stream Deck: keys for the screens where work comes in, lit while it is new

- **Planning, Playbill, Auditions, Coda and Tuning have a key on every page of the + XL**, at the end of the third row: it is only seen at once if it is always there. Home has 22 places for features instead of 27, the rest are reached sideways. On the other decks the keys stay under More.
- **A count that goes up is news** (`shared/deckfresh.ts`): the whole key in a colour of its own, blinking for 3 minutes, then fading evenly: Auditions 15 minutes, Planning 1 hour, Tuning 4 hours. None is the red, orange or blue of a feature that calls. Coda and Playbill do not call.
- **Only a rise from a number seen before counts, per repo for Tuning**. The window says what it really knows (`tallies`), and leaves out what is loading or could not be read, or every hiccup at GitHub would be hours of yellow. What was seen is in `deck.json`, so it lasts over a restart.
- **Looking at the screen does not end it**; a count of 0 does. While the screen is locked nothing is noticed: it is news once somebody is there.
- **A plan whose limits could not be fetched is not a plan without limits** (`core/planusage.ts`): Claude Code answers "available" with nothing in it when its own request fails. That was taken for a login that has none, said so, and was not asked again for 30 minutes. Now it is asked again after a minute, then less and less often, and the log says why. Extra usage can be shown too.
- **A long-lived token is not told the limits** (`CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token`: it lacks the profile scope). The question is then put to Claude Code's own login, by starting that one short session without the variable; agents keep the token. No login there: the deck says to run `claude auth login`. Never a request of our own with either.
- **OS note:** Linux does not tell of a locked screen, so there the time runs from when it came.

## 411. Stream Deck: a feature is on one key of a page

- **The kinds of keys share the features between them** (`onceOf` in `shared/deckitems.ts`): those that want you first, then those at work, the rest in their places. Each took its own list before, so a page with all three showed a busy feature that asked three times. The user asked for the room.
- **Only for the keys there are**: one more than the keys for those that want you is among those at work, or in its place. Nothing that calls is left out.
- **The other features close up**, rather than leave holes. So on such a page a feature's key can move; on a page without those keys (the standard) all stay where they are. A place the user left empty stays empty.
- **The places themselves do not change**: a key knows which place it stands for, so moving a feature and putting one on an empty key go by the places, and one that is done comes back to its own.
- The open feature's own key and Next are not counted: they are controls.
- **OS note:** nothing new.

## 412. Stream Deck: a plan's limit is coloured by how it will end

- **Green under 75 % at the end of its window, yellow up to 100, red when it runs out before** (`planForecast` in `shared/deckinfo.ts`), as the user asked. Before, it went by what was used: 80 % ten minutes before the end was a warning, 30 % on a week's first day was not.
- **The pace is the average since the window began**: 5 hours, 7 days or a calendar month before its reset. No history is kept, and nights and weekends count as other hours.
- **At least half an hour of the 5 hours, and a day of a week or month, count as gone**: a few minutes' work is no pace for the whole.
- **Reckoned from when the number was read** (`PlanLimit.at`): one that cannot be read again must not turn green by the clock.
- What is bought beside the plan has no window: by what is used, as before.
- The number itself is in the colour too: a thin line is not seen from the chair.
- **A line that shows how full is in its colour also when that is green**, for the user's own scripts too.
- **OS note:** nothing new.

## 413. Pause everything, and resume what cannot wait

- **What for**: the plan runs low. Everything stops, the user resumes the few features that cannot wait, and the rest when they leave for the day. A key on the Stream Deck, a button on the Agents screen.
- **One gate: `Chats.send`** (`core/pause.ts`, `core/chats.ts`). All that reaches an agent goes through it, so a cue for a paused feature waits there, whoever sends it. Besides, what starts work by itself looks first: wishes, automations, autopilot and the hand-overs, auditions, a live feature's Coda, and resumes after the usage limit. A wish's claim is kept alive, and its clock stands still.
- **A paused turn is not a failed one**: its result says `paused`, so it is no news, colours nothing red and ends no run. To the rest of the app the chat waits as for the usage limit (`state().quota`), which they all knew already.
- **The session ends with the turn**: a subagent or a background command left at work behind it would start a turn with its news. So on resuming the agent is told to start again those it still needs. A chat that was idle is told nothing: each message costs.
- **The user's own act resumes the feature**: writing in it, answering it, Create PRs, Autopilot. Held back instead, it would look broken. What they write is sent first, in place of "carry on".
- **One that waits for an answer is left alone**: it uses nothing, and stopping it would lose the question.
- **It lasts over a restart** (`pause.json`), or an update in the meantime would set everything going.
- **Two presses to pause, one to resume**: stopping ten agents halfway costs something to put right.
- **All halls**: they share the plan. Not other instances, nor Claude Code in a terminal. The small questions the app itself asks (a title, a liner note's summary) still go.
- **OS note:** nothing new.

## 414. Max hours counts a wish's work, not its wait for you; a hand merge after the feature is gone is a merge

A wish held for its risk (or in a shadow trial, or with merging or opening the PR left to the user) was escalated after Max hours (default 2) counted from `startedAt`, as if it had stalled: "needs you" for something that already waited for you. And once the user merged the held PR by hand, the sketch archived itself and was forgotten, so the next tick said "Its feature or repo is gone." (`Supervisor.advance`), or, paused, logged the issue closed by the merge as `issue-closed`. Found in the January 2027 competitor re-scan (recommendation 1).

- **A wait for the user is not the wish's time** (`waitsForUser`, `workedMs`, `Supervisor.trackHold`): `riskNoted`, `prLeft`, or a waiting text that starts with `YOU_TO_MERGE` (auto-merge or merging off). `WishRun.heldSince` is set at the first tick that sees the wait, and the wait's length goes to `heldMs` at the first tick that no longer does; Max hours compares `workedMs` (since `startedAt`, less both). Reckoned as the run stood after the last tick, so a wait is counted up to 30 s late at either end. Carrying on after the user (`clockAfresh`) clears both with `startedAt`.
- **Everything paused (413) is such a wait too**: a wish kept at "you to resume it" is not advanced, so the paused branch of `tick` starts its `heldSince` itself.
- **The budget and Max turns already skipped a held run** (`!r.riskNoted`); their counts do not grow while it waits, so nothing changes there.
- **A feature that is gone (or archived) asks GitHub for its PR by number** (`SupervisorDeps.prState`, `gh pr view --repo`) before asking the user: merged, by anyone, is `merged-by-you` in `verdicts.jsonl`, with the usual 🎉 comment. Also when the wish was paused (`resumeIfAnswered`), before the issue-closed check, since the merge closes the issue. GitHub not answering throws: the tick shows the trouble and tries again, rather than asking the user about a feature that is simply archived.
- **`merged()` keeps the run's usage when the feature is gone**: `refreshUsage` would read its forgotten chats as nothing.
- Not done: a PR closed (not merged) after the feature went still asks the user, as before.
- **OS note:** `gh` through `execFile`, the same on every OS.

## 415. Undo rewind, until the chat's next message

Rewind (#112) restored a turn's checkpoint and deleted every later one, so the state it replaced (the later turns, and the work since the last turn that no checkpoint held) was gone for good, and so was the conversation it cut. Found in the January 2027 competitor re-scan (recommendation 2); Conductor keeps its checkpoints outside git for the same reason.

- **Kept before anything moves** (`checkpoints.keepForUndo`): each worktree that goes back is saved as it is now on `refs/devtools/turns/<chat>/undo` (the same temporary-index commit as a checkpoint, parent HEAD), and the checkpoints after the turn are *parked* on `…/undo-<n>`, not deleted. A worktree without that turn's checkpoint only has its later turns parked. Neither name is a number, so `list` and `drop(…, after)` pass them by, and `drop` of all (closing the chat, archiving) takes them. A failure while keeping puts the parked turns back and refuses the rewind.
- **The cut conversation is kept beside the transcript** (`<chat>.jsonl.rewound`; `truncateAfter` now returns what it cut), and `Chat.rewound` says the turn, the repos that went back, the last event kept, and the session id and history the chat had.
- **Undo rewind** (`Chats.undoRewind`, `chat:undoRewind`, allow-listed for Offstage with one string argument): refused while any chat in the feature works, and per worktree (`checkpoints.undoRefusal`) when HEAD is no longer the turn's commit or the files differ from the turn's checkpoint: undoing would lose what changed since the rewind. Otherwise each worktree is restored to its `undo` state (the branch forward to where it was, the files, untracked ones untracked again), the parked turns come back, the transcript is cut back to the last kept event (the rewind's marker goes) and the kept part appended, the rewind's `history/` file is deleted, and the old session id and history are put back, so the next message resumes the session as if the rewind never happened.
- **The next message lets it go** (`forgetRewind`, on any `user` event recorded in the chat): `Chat.rewound` is cleared, the kept file deleted and the undo refs dropped in the background. So an undo can never restore over work the agent did after the rewind.
- **In the window**: a bar at the top of Turns ("Rewound to turn n at … Undo rewind"), disabled while the agent works; Rewind's confirm says it can be undone from there.
- Not done: undo after the next message; undo from the chat's rewind marker or Offstage's phone layout (the channel is there).
- **OS note:** plain `git` through `execFile` and Node's fs, the same on every OS.

## 416. Someone else's branch runs the main checkout's agent settings, not its own

Claude Code loads `.claude/settings.json`, `settings.local.json` and `.mcp.json` from its working folder when `settingSources` is left unset, as `ClaudeProvider.start` leaves it, and the hooks and MCP servers there run commands without asking. A repo chat works in its worktree, so in a taken-over PR someone else wrote (`FeatureRepo.adopted.byOther`), whatever that branch carries ran under the user's login as soon as the chat started. Copilot's runtime does the same with `.github/hooks/`. The repo's own scripts were already safe (`features.ts` reads setup and run scripts from the main checkout). Found in the January 2027 competitor re-scan (recommendation 3): Grok Build made repo hooks ask and Emdash stopped fork-PR scripts in December, and April's SAP npm compromise planted a `SessionStart` hook in a repo's `.claude/settings.json`.

- **Where it reached, checked in the code:** only repo chats. The central chat works in the feature folder, above the worktrees, and Claude Code looks in and above its working folder, never below. An audition works in its run folder, with the PR's checkout below it, and has no shell either (`AUDITION_DISALLOWED`). Setup and run scripts come from the main checkout.
- **Claude** (`othersBranchSource`, `agents/types.ts`): in someone else's branch the session gets `projectConfigRoot` = the repo's main checkout, the SDK's option for exactly this: project settings, hooks, permissions, `.mcp.json`, the `.claude` commands, agents and skills, and `CLAUDE_PROJECT_DIR` come from there, so the user's own repo setup still works in their branch. `settingSources` stays unset: the user's own settings load, and so does the branch's CLAUDE.md. It is text the agent reads, not a command that runs, like the PR's own code.
- **Copilot:** `enableFileHooks: false` for the same chats. Its runtime has no option for taking them from the main checkout, so none run there.
- **Your own branches** (a new feature, your own PR, a branch you name) are unchanged: their settings are yours.
- **Claude Code 2.1.347's Bash change** (a read-only command with `$` or brackets now needs the app's permission): checked. In Ask and Accept edits it reaches `canUseTool` and is asked like any other command. Coda runs and auditions already deny Bash (`codaAnswer`, `AUDITION_DISALLOWED`), and Bypass asks nothing, so nothing that worked before stops.
- Not done (the rest of recommendation 3): Claude's auto mode (the classifier) as an orchestra setting for unattended runs, measured in the verdict log first. It is Claude's alone, so it needs a word about Copilot chats in the same orchestra.
- **OS note:** options passed to the two SDKs, the same on every OS.

## 417. ACP agents: Copilot CLI, OpenCode, Gemini CLI and Codex as agents of their own (#123)

Orca installs agents from the ACP registry and Conductor runs six harnesses, while Superconductor had only Claude Code and Copilot through their SDKs. Copilot CLI, Gemini CLI and OpenCode speak the Agent Client Protocol on stdio, and Codex does through Zed's adapter. One adapter for the protocol brings them all, and hedges the subscription risk: OpenCode's free models cost nothing. Found in the January 2027 competitor re-scan (recommendation 4).

- **An ACP agent is configured, not built in** (`acpAgents` in `superconductor.local.json`: `id`, `name`, `command`, `args`; Configure → Agents → ACP agents, with presets). It is the agent `acp:<id>` beside `local:<id>`, in every picker (chats, profiles, the main agent, a wish's roles, Offstage's wish dialog). **Test** (`acp:test`, not for Offstage because it starts a program) starts it, reads `initialize` and stops it, opening no session.
- **The adapter** (`agents/acp.ts`, `@agentclientprotocol/sdk`, ACP v1 stable): it starts the program (an argument array, no shell; on Windows anything but an `.exe` goes through the shell, because Node starts a `.cmd` shim no other way), then runs `initialize`, then `session/resume`, else `session/load` (its replay of the conversation is ignored), else `session/new`. Text and thinking chunks become the transcript's blocks. A tool call is shown once it is under way, because OpenCode sends the command only then. `plan` is shown as a Plan tool, and `usage_update`'s USD cost becomes each turn's share. `session/cancel` interrupts.
- **Permissions stay the chat's**: the client answers `session/request_permission` by the chat's mode (the same rule as Copilot's `decide`: bypass yes, reads inside the feature yes, edits inside it in Accept edits), else it asks with the usual card, and maps the answer to the agent's own options. An audition decides every request itself, as before.
- **Superconductor's tools over MCP** (`core/mcphttp.ts`): each session's tool server (the same `superconductorMcp` as Claude's, its `McpServer` instance) is served by Streamable HTTP on 127.0.0.1, a random port, behind a random bearer token, with DNS-rebinding protection. An agent that takes HTTP MCP is given the address and the token. Otherwise it starts the stdio bridge (`src/main/mcpbridge.ts`, a second main entry in `electron.vite.config.ts`), which Electron runs as Node (`ELECTRON_RUN_AS_NODE=1`) with the address and token in its environment, never on its command line. `@modelcontextprotocol/sdk` becomes a direct dependency, where before it was only the Agent SDK's peer.
- **Instructions**: the third tool flavour, `acp` (`toolFlavor`, `ToolFlavor`). Tools are named by their bare names, with one line saying they are the `superconductor` server's and that questions go at the end of the reply, since there is no question tool. They are given as the session's system prompt where the agent takes one, else once, with the first message of a new session. A resumed session already has them.
- **The login stays the agent's**: Superconductor never calls `authenticate`. An `auth_required` error tells the user to sign in with the agent in a terminal.
- **Models**: from the agent's config option of category `model`, once a session has run. The window asks again each time, not from its cache. A chat's model is set with `session/set_config_option`. There is no effort (`hasEffort`, which also hides effort for local models in the profile table).
- **Checked for real**: OpenCode 1.19.6, with a free Zen model: tools over HTTP MCP, resume, the chat in the app. Copilot CLI 1.0.129: `initialize` and the sign-in message (it was not signed in here). Not tried: Gemini CLI and Codex (no plan).
- Not done: question cards through ACP elicitation, steering a running turn, subagents, the ACP registry, `terminal` and `fs` client capabilities (the agents use their own tools).
- **OS note:** `spawn` with an argument array, plus the Windows shell case above, untested on Windows and Linux. The bridge is Electron as Node on every OS. No native modules.

## 418. Snooze, Mark done and quiet hours: rationing the user's attention

With several features running at once, each one that finishes or asks rings, notifies, lights its key and pages the phone, whether or not the user can deal with it now. Orca added snooze and mark-as-done in December, Multica quiet hours, and T3 holds phone alerts while you are at the desk. Found in the January 2027 competitor re-scan (recommendation 5).

- **Snooze is the feature's** (`Feature.snooze`: `at`, then `until` or `untilChange`, in `state.json`, so it outlives a restart; `shared/snooze.ts`; `feature:snooze`, also from Offstage). A standalone chat is snoozed through its feature. The row menu offers one hour, tomorrow at 08:00 (`MORNING_HOUR`), and until it changes. The menu has no submenus, so these are three items, and **Wake up** replaces them while it is snoozed.
- **What it holds**: the "done" sound and notification, the 🔔 inbox and the Dock badge (`AppSidebar`'s attention list leaves its chats out), the pager's entry, and the Stream Deck key (`deckworld`: asleep and not calling). The work itself goes on, and the row still shows its state dot, with 💤 beside it.
- **What wakes it** (`liftsSnooze`, in `deckHears` in main): a new permission request, question, proposal or site question always does, since snoozing must never hide a new question. "Until it changes" also ends with the next turn's end. An expired one is taken off within a minute by a timer in main, so the row and the deck call again.
- **Mark done** marks every chat of the feature read (`readChat`), which clears its review state, its inbox entries and its key.
- **Quiet hours are the machine's** (`quietHours` in `superconductor.local.json`, "HH:MM" local time, `to` before `from` spans midnight; `quietHoursOf` drops a bad setting). Sounds and notifications live in the window (`quiet.ts`: `quietNow`, `notifyingNow`), and the pager in main. Badges still count: they are read, not pushed.
- **The pager holds rather than drops** (`PagerDeps.hold`): while held, a report carries only what it has sent before, so an answered question still disappears from the phone. What is new is sent once the hold ends, looked at every minute. It is held in quiet hours and while the desktop is in use (`powerMonitor.getSystemIdleTime()` under `AT_DESK_SECONDS`, two minutes): the phone is for when you are away.
- Not done: snoozing from the 🔔 inbox's own rows (the sidebar row does it), snoozing a single chat of a feature, a snooze chosen to the minute, and per-orchestra quiet hours.
- **OS note:** `powerMonitor.getSystemIdleTime` is Electron's on all three OSes. On Linux it needs an X11 or Wayland idle source (untested), and when it is missing it reads 0. So the desktop counts as in use only once its idle time has been seen above 0 (`atDesk` in `index.ts`), or the pager would be held for good.

## 419. One orchestra shown, in the window and on the Stream Deck

The user asked for a filter by orchestra in the window too, in step with the deck's. This replaces 408's "the deck has an orchestra of its own, not the window's filter".

- **One choice, the deck's** (`orchestra` in `deck.json`, `Decks.setOrchestra`): the window reads it from `DeckStatus` and sets it with `deck:orchestra`. It works without a deck, lasts over a restart, and is the same in every hall, as the deck shows them all.
- **A dropdown above the halls** (`Orchestra.tsx`), with the deck's instruments once a deck has given them out. It is there when the hall's live features are from two orchestras or more, or while one is chosen.
- **It covers Music, Chats, Wishes and the Board**, by the deck's rule (`servesLine`): what is in no orchestra always shows. The inbox, the Dock badge and next unread stay whole, and the dropdown counts what waits in the others, so nothing that wants the user is hidden in silence.
- **The folder tree still gets every feature** (`FeatureTree`'s `shown`, `byStatus`): what it saves is the whole layout, and a feature missing from it would lose its folder. A folder with only other orchestras' features is left out.
- **The open feature stays open** when the orchestra changes, from either side.
- Not a peer's features, nor in Offstage's desktop layout: the deck, and so its choice, is this machine's.
- **OS note:** nothing new.

## 420. A checkpoint's temporary index keeps the real one's time

"Undo rewind" failed now and then in the full test run: undoing brought back the old content of a file. Not the undo's fault but the checkpoint's (`treeNow` in `core/checkpoints.ts`), so an ordinary turn's could be wrong too.

- **Git compares a file's content only where it is not older than the index**, since a file edited in the second the index was written, to the same length, has the same stamps as before. The checkpoint works on a copy of the index, and the copy was "written now": such an edit counted as unchanged, and the checkpoint held what was there before it.
- **The copy gets the real index's time**, read before copying and in whole seconds: too early only makes git read a few files more.
- Not done: an index from nothing each time, which would hash the whole worktree at every turn.
- **OS note:** Node's `utimes`, the same on every OS.

## 421. A working chat is told when another feature changes the same files

The conflict preview (#160, `core/overlaps.ts`) showed an overlap to the user only, on the Board and in the feature header. Substate and mx tell the agent as it works, and the second agent knowing early is the cheapest conflict avoided. Found in the January 2027 competitor re-scan (recommendation 6).

- **The rule is pure** (`shared/overlapcues.ts`). Each side of each overlap gets one cue for the files its chat was not yet told of, with keys for feature, repo, other feature and file. A new file in the same pair is news, and the cue then names all the shared files. A paused feature is told nothing, and nobody is told about it: its work waits. An overlap that ends forgets what was told (`stillTold`), so if it comes back it is news again.
- **Only a working chat is told** (`Chats.cue`): a chat that is running and not waiting on the user. The cue is steered into its turn where the agent takes that, else queued right after it. A cue never starts a turn of its own, so an idle chat costs nothing. It is told on a later pass, once it works. The repo's chat goes first, else the central chat.
- **Each overlap pass** (every 90 s) checks for cues, not only passes that changed the overlaps. What was told is kept in `overlap-cues.json` in the data folder, so a restart does not tell it again. Each cue is logged in the feature's log.
- **The cue** names the other feature and at most 15 files. It asks the agent to keep its changes to them to what the task needs and to expect a rebase, and says there is no need to stop or answer.
- **OS note:** none; plain files and the existing overlap pass.

## 422. macOS and Windows tested nightly, and on pull requests labelled `os`

CI ran only on Ubuntu unless started by hand, so breaks on Windows and macOS showed up on Andreas's machines first (recommendation 7 of the January 2027 re-scan, #128).

- **When** (`.github/workflows/ci.yml`): every push and pull request still runs on Linux. The full matrix (macOS, Windows, Ubuntu) runs nightly at 03:17 UTC on `main`, on a pull request labelled `os` (labelling runs it again, and other labels run nothing), and when started by hand. The repo is public, so the minutes are free.
- **A failing night is one issue**, "Nightly OS matrix is failing" (the `nightly` job, with `issues: write` only). It is opened by the first failure, commented on while the failures continue, and closed by the first green night.
- **Still open in #128:** one session on a Linux desktop (with and without a keyring: window focus, hidden-window screenshots, node-pty, the keychain fallback, speech, the Stream Deck over WebHID). That is on Andreas's to-do list, since CI has no desktop.
- **OS note:** this is the guard for the three-OS rule; Linux desktops are still untested.

## 423. A chat the usage limit stopped can carry on with the other agent

Park and resume (`core/quotaresume.ts`) waits for the limit to reset. Noyce switches agent instead, and Superconductor already writes a chat's conversation to `history/` for a rewind or a fork, so the new agent can pick it up (recommendation 12 of the January 2027 re-scan).

- **Continue with Copilot** (or Claude, for a Copilot, local or ACP chat; `otherAgent` in `shared/quota.ts`) on the usage-limit banner (`Quota.tsx`) calls `chat:continueWith` (`Chats.continueWith`, also from Offstage). It writes the whole transcript to `history/<chat>-<agent>-<time>.md` and drops the old session. The chat gets the new agent, that agent's default model (from the profile, else `default`) and the history, and loses its stop. It records a `continued` marker (`how: "switch"`, `agent`: the one it had) and sends the new agent a message to read the history and finish the work. The agent's instructions point at the history, as after a rewind.
- **Same chat, same worktree, same transcript**: the user sees one conversation with a marker. Usage counts per turn by model, so the new agent's turns count under its models. The turns before the switch stay the feature's (`keepsOwnPast`, used where a rewind was: the Usage view, the chat's summary, the work log).
- **Only by hand**: nothing switches a chat by itself. A wish's roles stay as chosen, and automatic resumes still wait for the reset. Coda, audition and lessons chats keep their agent. It is refused while the chat works.
- **OS note:** none.

