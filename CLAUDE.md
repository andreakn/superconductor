# Superconductor — working notes for Claude

Desktop app (macOS, Windows, Linux) that runs coding agents (Claude Code,
GitHub Copilot) in parallel git worktrees. Personal/team-internal, never commercial. Stack and status: `docs/PLAN.md`; what comes next: `docs/ROADMAP.md` (the GitHub issues are the backlog; record deferred work there, not in the decisions log).

- **Auth belongs to the agents.** Claude runs through the Claude Agent SDK (the
  official Claude Code binary), Copilot through GitHub's Copilot SDK (the
  official Copilot CLI runtime), each under the user's own login. Never read,
  copy, store or forward their credentials, and never call the model APIs
  directly with them.
- **A feature is the unit of work**: `<features folder>/<song>/` with one
  worktree per repo (`src/main/core/features.ts`), named after a song
  (`src/shared/songs.ts`), sized sketch / piece / symphony (`FeatureSize`;
  sketches and pieces archive themselves, `core/autoarchive.ts`). Chats run in the feature
  folder; changes, PRs and run scripts are per repo. `jira.txt` in the feature
  folder is the record of its Jira links; the Jira token never reaches the
  window (`configView`).
- **A hall is the root of features, archive, coda and app state**
  (`src/main/core/halls.ts`); the default hall is the settings' own folders.
  Every hall runs at once (`core/hallstores.ts`): `store` holds all halls'
  features, the window shows one (`store.active`), so resolve a feature's
  folders by its hall (`configOfFeature`, `codaOfFeature`), never by the shown one.
  Settings are machine-wide; laws of the land are lessons told in every hall.
- **Local files** (`core/localfiles.ts`): only files git *ignores* are copied
  into a feature, never merely untracked ones (they would become changes).
- **Central chat + repo chats** (`core/coordination.ts`): a chat without a repo
  works in the feature folder; with one, in that repo's worktree. Superconductor's
  tools for agents are one table in `core/mcp.ts` (Claude MCP and Copilot
  tools from the same definitions). Feature files (`brief.md`, `plan.md`,
  `briefs/`, `log.md`) are plain files (`core/docs.ts`); write the log only by
  appending.
- **Claude and Copilot are equals.** The main agent is a setting
  (`defaultAgent`); never assume Claude where a chat's agent or the setting
  decides.
- **One chat engine, one adapter per agent** (`src/main/core/chats.ts`,
  `src/main/core/agents/`). Agent-specific code stays in its adapter; the
  transcript format (`src/shared/chat.ts`) is Superconductor's own.
- **The window reads the state from a store** (`src/renderer/src/store.ts`): main's pushes go
  through `setAppState`, components take slices with `useAppState` / `useRawState` (never the whole
  state), callbacks read `appState()`. `App.tsx` is the shell, `AppSidebar.tsx` the left pane,
  `Router.tsx` the screens (lazy-loaded off the first paint), `FeatureView.tsx` a feature. Rows and
  FeatureView are memoised: hand them stable props (`useStable`, `stable.ts`). The chat transcript is
  virtualised (Chat.tsx): only the rows in view are in the DOM, so find and anything else reads items,
  and a card's unsent input lives in `drafts.ts`, not in the row. Lazy parts are `chunks.ts` chunks
  (preloaded at idle: a rebuild replaces their files while the window runs).
- **Speech to text** (`SpeechLayer.tsx`, `speech.ts`, `speech.worker.ts`, `core/speechmodels.ts`): one overlay puts a
  microphone in every free-text field by itself; put `data-no-speech` on a plain-text input that holds a secret.
  `@huggingface/transformers` is imported by the worker only, and its native parts are stubbed in `package.json` `overrides`.
- **Stream Deck** (`shared/deck*.ts`, `core/deck.ts`, `core/deckworld.ts`, `deckwindows.ts`): every key and press is decided in the main
  process, and two windows (a hidden one for USB, one on screen) only draw. What can be on it is a catalogue (`shared/deckitems.ts`): a new
  screen or feature action gets an entry there, using the window's own action (`deckReport.ts`), and the configurator (`DeckSetup.tsx`) lists
  it by itself. Setups (`shared/decksetup.ts`) hold only what differs from the standard; never rename an entry's id.
  The strip's news come from the user's scripts (`core/deckinfo.ts`, format in `shared/deckinfo.ts`) and the agents' plans (`core/planusage.ts`). Orchestras are told apart by `shared/instruments.ts`, and the one shown is the left pane's too (`Orchestra.tsx`, one choice in `deck.json`); a screen's key that calls when its count goes up is in `shared/deckfresh.ts`. Check it on the deck on screen: `scripts/drive.ts <port> <steps> deck`.
- **The vocabulary is music, in the window only** (README's table: ensembles,
  movements, conductor, musicians, repertoire, encore). Buttons that do something keep
  plain words (Merge, Create PR, Run, Archive). The code keeps its older names
  where they are persisted (`lines`, `line`, `platform(s)`, `StationVisit`).
- **Nothing in a repo carries the app's name**: repos see `.devtools/` and
  `DEVTOOLS_*` only, so a rebrand never touches them.
- **Every feature must work on macOS, Windows and Linux.** No POSIX-only shell
  commands, paths or signals in app code; spawn `git`/`gh` with `execFile` and
  argument arrays. Linux is not tested yet: **tell Andreas whenever a choice
  affects Linux compatibility** (native modules, OS integrations, packaging).
- **Check UI changes in the real app**: `npm run build`, start Electron with
  `--remote-debugging-port` and a throwaway `SUPERCONDUCTOR_DATA`, then drive it with
  `scripts/drive.ts` and look at the screenshots. A throwaway `SUPERCONDUCTOR_DATA`
  starts the window in the background (`core/background.ts`: on macOS never shown, it
  still renders and screenshots; elsewhere shown without taking focus); so does any start from an agent's shell (`SUPERCONDUCTOR=1`
  or `CLAUDECODE` set), and such a start without its own data folder no longer raises the
  user's running window. `SUPERCONDUCTOR_BACKGROUND=1` or `--background` does the same,
  `SUPERCONDUCTOR_BACKGROUND=0` brings the window to the front as `npm start` does.
- **Runs from a clone** (`npm ci && npm start`) on every machine. Keep
  native modules to a minimum and log new decisions in `docs/DECISIONS.md`.
- **The product site (`site/`) is part of the product.** A change a user sees (a view, button,
  setting, config key, `.devtools/` file, shortcut, agent tool, the vocabulary) changes the page
  that describes it in `site/src/content/docs/`, in the same PR; a screenshot that no longer
  shows the truth is replaced (`site/src/assets/screenshots/`). Links between pages are
  relative. `site/README.md` says how to run and build it; GitHub Pages deploys `main`.
