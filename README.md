# Superconductor 🎼

Run coding agents (Claude Code, GitHub Copilot) side by side, each in its own
git worktree.
macOS, Windows and Linux, run straight from a clone.

**The vocabulary is music** (buttons that do something
keep plain words: Merge, Create PR, Run, Archive):

| Term | What it is |
| --- | --- |
| 🎵 **Sketch** | A feature too small to follow: no Jira prompt (unless Jira is required), no release tracking, and it archives itself once merged. |
| 🎶 **Piece** | A feature followed all the way into prod (the default): it archives itself once every repo's change is verified there. |
| 🎼 **Symphony** | A feature delivered in movements over time (prepare, migrate, clean up…), followed per movement and archived by hand. A second movement makes any feature a symphony. |
| **Profile** | How much model a feature gets ("easy", "hard", "critical"; Configure → Agents): the model its conductor starts on and the one its musicians start on, per agent. Picked in Make music. |
| **Artifacts** | What the agents make besides code to check in (reports, analyses, diagrams, exports), in the feature's `artifacts/` folder and its Artifacts tab. Attach files to a message with 📎, a drop or a paste. |
| **Linked features** | 🔗 link in a feature's header links other features (live or archived) for context: its agents read their brief, plan, log, artifacts and chats. |
| **Titles** | Agents keep a feature's, wish's or chat's title current. Rename a feature, wish or chat by double-clicking it in the left pane (or right-click → Rename…), or click the title in its header; your title stays until you clear it. |
| **Pictures** | Each feature and chat has a pictogram on a tinted plate (round for a chat) in the left pane and its header, to tell it apart at a glance; no two live ones are given the same one. Its title's words choose one at first, then its agent; click it in the header (or right-click the row → Picture…) to choose yourself. |
| **Stream Deck** | Configure → Deck: an Elgato Stream Deck of any size, driven over USB by Superconductor itself (without Elgato's app), or the same deck in a small window. Each feature and chat has a key: its picture says which one it is, the colour around it how it is (red needs you, orange failing, blue to read, a running light while it works). A press opens it and its page (tabs, repos, autopilot, merge, and a key per program to start and stop it); the bottom row goes from orchestra to orchestra (each with its instrument and tint), parks a feature, answers questions, shows the changes, runs, and does the next step. Keys for Planning, Auditions and Tuning light up when something new comes, and fade again. The touch strip shows the dials, Superconductor (agents, your plan's limits) or numbers from scripts of your own. **Set up keys and dials…** chooses what every key, dial and part of the touch strip does, on pages of your own too. |
| **Wishlist & unsupervised work** | Wishes are each repo's GitHub issues labelled `wish` (Wishlist in the sidebar; add them from anywhere with its +, File → Add a Wish… (⇧⌘E / Ctrl+Shift+E), or from the phone). An orchestra with Unsupervised on (Configure → Orchestras) works them by itself: triage, plan, implement, verify with another model (≤ N rounds; it grades a rubric and gives a merge risk, and only **low** risk is merged by itself, Configure → Unsupervised), PR, Copilot and CI fixed, what was pushed after the approval verified again, merge once CI passes. Cost per wish is shown (🔁, the feature header, the phone) and can be capped (Budget $). Stuck: `sc:needs-human` and a comment on the issue; answer there, on the phone, or in the wish's own chat (**Answer wish** posts your reply on the issue and it carries on). 🔁 in the sidebar lists them, with Stop all. |
| **Autopilot** | Where an orchestra allows it (Configure → Orchestras; a repo can say always or never), ✈ Autopilot (beside a feature's Create PRs, or from where it stands: while the work goes on, the PRs are asked for once every chat is done; with its PRs open, it takes them from there) takes its PRs all the way, as if the feature were a wish: opens them, resolves conflicts, answers Copilot's and reviewers' comments, fixes CI, and merges them together once every one is cleared. It hands control back (with a notification) only when stuck: a question, revisions or conflict tries run out, a closed PR. A blinking ✈️ in the sidebar marks it; Manual control in the feature's header turns it off. Its ✈️ menu strikes through the steps the feature is past, ticked if autopilot took them. |
| **Several machines, one wishlist** | Superconductors on other machines can work the same wishlists: each claims a wish on its issue (a comment and `sc:by:<name>`) before it starts and says it is alive every 5 min; the others leave it alone. A machine quiet for 2 h (Configure → System → This instance) has its wishes taken over by another, which starts again from triage; Wishlist's Take over and Let go do it by hand. Wishes labelled `sc:on:<tag>` (Add a wish: Needs; or a repo's default, e.g. `mac` for an iOS app) are taken only by an instance with that tag (its OS, plus its own). Triage can find that a wish needs a tag (an iOS app: `mac`): it labels the issue, and an instance without it lets the wish go to one that has it. The phone page has the same: Needs on + Wish, and a Wishlist with Take over and Let go. |
| **Commissions (Slack)** | A wish carried by Slack instead of a GitHub issue: a message in a repo's Slack channel (its channel, the app and its tokens in Configure → Slack, set up as in `docs/slack-commissions.md`) is triaged, built, verified, risk-graded and merged as a wish is, and everything about it is said in its thread: the plan, questions (one reply answers them and it carries on), verification, the PR, merged. A status card and an emoji on your message show where it stands; ❌ on your message cancels it; 👍 on a PR's "waits for you" message marks it OK at 🟠 Medium. Only the Slack members you list count. Several machines share Commissions by the same claims as wishes, kept in the thread. Socket Mode (an outbound connection, no public URL) tells Superconductor at once when you write. PRs and merges stay on GitHub. |
| **Remote access** | Configure → System → Remote access: your running Superconductor on a phone or another computer (over Tailscale, the local network, or Ether: a Cloudflare relay you deploy yourself from `ether/` (see its README), reached by an outbound connection only, so it works beside a work VPN; scan its QR code with the phone). See what needs you, answer questions and permissions (a wish's triage questions too: Fully answered removes `sc:needs-human` so it carries on), send messages, stop a chat, add a wish (+ Wish), start a feature (+ New feature: pick its repos, optionally say what you want, choose a size). Tap a feature for its PRs and its header's buttons, offered as on the desktop: ✈ Autopilot and Manual control, Create PR(s), Merge PRs, Archive or delete; its next step also shows under it on home. **🔇 Mute in Offstage** on a feature's page (🔇 on a chat's row) hides it from Offstage's lists, counts and badges on every paired device, and only there; **Muted (n)** at the bottom of home lists them, each with Unmute. It is drawn with the desktop's own components, one screen at a time, and follows the sidebar's folders (open or closed as on the desktop; toggled on the phone only). It calls itself **Offstage**: it picks the concert hall it follows on its own (the desktop's stays), and its **Todo** tab is your Todo list, to add, rename, check off and delete items. Offstage wears the desktop's colour scheme and Light/Dark choice, and can change them (🎨 Look on its home screen): the desktop window and every open Offstage page change with it. On a tablet (an iPad), **🖥 Desktop layout** opens the desktop's own UI in the browser instead: every view (Changes, Files, Plan, Planning, Configure…), long-press for right-click menus; terminals, opening files on the machine and switching halls stay on the machine. With the radio on, Offstage also drives **the other instances on your radio station**: tap the host's name (host ▾) at the top and pick one; it is shown through the instance the device is paired with, over the radio, so you pair once. Off by default; only paired devices get in. |
| **Local LLMs** | Configure → Agents → Local LLMs: servers like Ollama, each an agent of its own beside Claude Code and Copilot (for a chat, a feature, a profile). Claude Code runs the local model against the server, so it gets the same tools. Kept only in the gitignored `superconductor.local.json`. |
| **ACP agents** | Configure → Agents → ACP agents: Copilot CLI, OpenCode, Gemini CLI, Codex and other Agent Client Protocol agents, each an agent of its own (for a chat, a feature, a profile, a wish). Superconductor starts the program and gives it its tools over MCP; the agent keeps its own login. OpenCode's free models cost nothing. |
| **Revisions** | Repos that allow it (Configure: "revise by itself") get their PRs revised without asking: Copilot's unanswered comments answered (`/copilot-review`) and Copilot asked again, failing CI fixed; at most "revise ≤ N×" per repo, set in the feature's header. |
| **Coda** | What finished features teach, kept per repo on this machine only (never in the repos; Configure → Coda folder). Once a feature's PRs are merged, Coda reads its reviews and their replies, CI fixes, your corrections and its log in the background (never as a chat) and proposes the lessons worth keeping per repo. People's comments weigh more than Copilot's, and feedback that keeps coming back across features weighs most. The proposals wait in the **Coda** view (the sidebar's coda icon, with a count): **Learn** one and every new chat in the repo is told it, **Forget** it and it is gone (and not proposed again). A feature with nothing worth keeping never shows there. The view also lists each repo's lessons in force, to forget. Each repo's **Lessons** tab lists them, each with how many features it was told in and whether its feedback came back since (holding / came back), with Copy report to share the numbers and a chat to reword, merge or retire them. The **Coda** button runs it now, also on archived features. The ✈️/🧞 menu can turn it off. |
| **Auditions** | The microphone in the sidebar (with a count): the open PRs whose review is requested of you or one of your teams, in your repos. **Review** has an agent audition one in the background, read-only (it can never change code): it reads the change in a checkout of its own and drafts line comments and a general comment, or approves when nothing of note is found. The review waits in the view for you to read, drop comments, edit, steer in its chat and **Post**, or posts by itself where the repo says so (Configure → Repositories → auditions). A repo can also have auditions start by themselves when your review is requested by name. Once a PR is merged or closed, a review waiting on it is discarded. What it looks for: Configure → Pull requests → Auditions, a repo's own instructions there, or its committed `.devtools/review.md` (as on the PR's base branch). |
| **Automations** | The metronome in the sidebar (with a count): prompts that run by themselves in a repo every hour, day or week. Each run is a sketch of its own that never pushes: a run that found nothing and changed nothing archives itself, the rest wait in the **inbox**, where you **Approve → PR**, **Revise** or **Discard**. The inbox also lists the wishes that need you, the auditions ready to post and the repos with critical or high alerts nobody is tuning; they open in their own views. |
| **Playbill** | The ticket in the sidebar: per repo, the version on each stage (🎧 test, 🎭 prod) and the merged PRs that have not reached the next one yet: merged to master but not in test, in test but not in prod, each with its feature where Superconductor made it. Versions come from the release stages' tags (Configure → release stages), and where the repo has them from its `.devtools/running.sh` and GitHub deployments; the changes are the main line's first-parent commits between them. An arrow's count (→ 18 →) shows or hides its changes, hidden at first; **Ignore** there stops counting them as waiting (a multi-component repo's changes that touch another component) until a newer change comes. Each orchestra on its own; **Only with changes waiting** hides repos that are all on stage. Origin is fetched (tags too) at most every 5 minutes, Refresh fetches again. The sidebar shows as many view icons as fit; the rest are behind **…**, where the Timeline and Board always are. |
| **Tuning** | The tuning fork in the sidebar (with the count of critical and high alerts): each orchestra's repos with their open Dependabot security alerts on GitHub, per package, worst first. **Tune up** a repo (all its alerts, or the packages you tick; **Tune up all** for every repo out of tune) and a sketch fixes them: the smallest patched updates, lockfiles rebuilt, build and tests run, one PR, on ✈ Autopilot (merged once CI and the comments are clear), or 🥊 Fight where the orchestra does not allow autopilot. Alerts being tuned link to their feature. Read through `gh`, kept 30 minutes (Refresh reads again). |
| **Usage** | Each chat's composer shows what it used so far (Claude's cost, else Copilot's tokens), going up as each turn ends. **Usage** in the sidebar (a bar chart; behind **…** when the icons do not fit) adds up the shown hall's usage from the liner notes (archived features) and the live features' chats, for a period: the total, a weekly chart, and tables by model, orchestra, repo and feature. A repo chat counts for its repo; a central chat, and an archived feature as a whole, is split evenly over the feature's repos. |
| **Todo check-ins & log** | The Todo view (the checklist icon) is your own list, on this machine only. **Check in** an item on the days you work on it (again the same day takes it back). Its **Log** tab: pick a day or a span on the calendar (or Today / This week / Last 7 days) and see, per day, the items checked in, items whose music was worked on (“via”), and the music and chats you wrote in that no item points at, live or archived, optionally for one orchestra. |
| **Take over a branch or PR** | When adding a repo (Make music, or a feature's "+"), "⎇ new from master ▾" picks an existing branch or open PR instead (by name, number or title). A branch checked out in another worktree on this machine (Caboose's, say) is moved in, uncommitted work and all; someone else's PR is worked on in place. |
| **Orchestra** | A group of repos that play together (a customer's, your own), with settings of its own (Jira, folders, branch prefix, PR style, release tags, Azure tenants). A feature only ever has repos from one orchestra. The dropdown above the halls shows one at a time, as the Stream Deck does. |
| **Conductor** | A feature's central chat: it sees every musician and passes the work on to their own chats. |
| **Musicians** | The repos playing in a feature or an orchestra (each with its worktree and, once broken out, its own chat). |
| **Movement** | One wave of a feature delivered in waves (I, II, III…): its own goal, repos and branches. |
| **Repertoire** | Archived features. **Encore…** plays one again, as a new feature with its history. |
| **Hall** | A concert hall is a root folder with its own features, chats, archive, liner notes, lessons and run logs (`features/`, `archive/`, `coda/`, `liner-notes/`, `.hall/`). Without any setup there is one, the **Home hall**: the folders from Configure, as ever. Every hall runs at once: the dropdown under the instance selector lists the halls and switches the window to another in place, while the other halls' agents, programs and autopilots keep working (a dot on the dropdown shows a hall with agents working or waiting for you; the wishlists' unsupervised work always lands in the Home hall); **Manage halls…** adds a hall (name and folder), renames it, points it at another folder (nothing is moved) and removes it (the entry only, never the files). Right-click a feature or chat in the left pane → **Move to «hall»** takes it to another hall, folder, worktrees and chats included (its agents start fresh sessions there; the transcripts stay). Repos, Jira and the other settings are shared by every hall. A lesson in force can be made a **law of the land** (Lessons tab or Coda view: **Make law**; **Unmake** undoes it): every chat in every hall is told it, whatever the repo. |
| **Liner notes** | A summary of each archived feature and each finished movement, written by itself as a static site (Configure → Liner notes folder; by default `liner-notes/` beside the archive): what it was about (its wish, brief or first prompt), its PRs with their opening paragraphs and screenshots, and what it took per phase (planning, implementing, verifying): wall time spent and looked at, **your prompts** and **cues** (Superconductor's own messages to the chats), compute, cost, tokens and models. Browse it by date or by repo, with trend charts, in the sidebar's **Liner notes**, on the phone, or by opening its `index.html`; **Rebuild all** writes notes for every archived feature. Opt-in (Configure → Liner notes summary, off by default): the main agent adds one paragraph on what changed and why when a feature is archived, and the note shows what that call cost. A feature's status follows its work meanwhile: planning → active once it has changes → review once a PR is open → done once merged (a wish follows its stage); paused and waiting stay yours. |
| 🎼 / 🎧 / 🎭 | A release recorded (tagged), in rehearsal (a test environment), on stage (prod). |
| 𝄐 | A paused feature (a fermata: held, to go on later). |

The size is picked in Make music and can be changed in the feature's header
(a sketch that turned out to matter becomes a piece). Nothing archives itself
while someone works on it: a chat running or waiting for you, a program
running, uncommitted changes or an open PR keep it; you get a notification
when one does, and it is in the repertoire after. Superconductor checks every
five minutes.

## Permissions and trust

- New chats start in **Bypass permissions** (Configure → Agents → default mode; each chat can change it). The worktree keeps git work apart, not your machine: pick Ask before acting or Accept edits if that matters to you.
- **Push** and **Create PR** by an agent ask you in every mode.
- Text other people wrote reaches an agent only once you let it: a wish takes only your own issue text, others' PR comments wait for your blessing, and an external web page waits for your OK for its site. Auditions and Coda runs only read.
- A repo's setup and run scripts come from its main checkout. In someone else's PR, its own agent settings, hooks and MCP servers do not run (Claude Code uses the main checkout's).
- Superconductor never reads, stores or forwards the agents' logins.

## Prerequisites

- Node 22.12+ (developed on Node 26) and npm
- git (on Windows: Git for Windows, which Claude Code needs too)
- One of the two agents, logged in (Configure → Main agent picks which one
  new chats use; both can be used side by side):
  - **Claude Code**: a Claude subscription or API key; log in once with
    `/login` in Claude Code (the copy that comes with Superconductor works:
    `node_modules/@anthropic-ai/claude-agent-sdk-<os>-<arch>/claude`).
  - **GitHub Copilot**: a Copilot plan and `gh auth login`.
- `gh`, logged in (`gh auth login`), for PRs

## Run

```sh
npm ci             # installs exactly the lock file (npm install may rewrite it)
npm start          # build and run
npm run dev        # with hot reload
npm test           # core tests against real git repos
npm run typecheck
npm run build      # what CI runs after typecheck and tests
npm run spike      # checks the Agent SDK runs under your Claude login
```

The first launch opens the **Configure** screen: pick where features go, add
your repositories, and optionally connect Jira. It writes `superconductor.local.json`
(gitignored; see `superconductor.local.example.json`). "⚙ Configure" opens it again.

Configure can **import your repos from Conductor** (with their copy rules,
scripts and your create-PR prompt). Each repo has **scripts** (setup, named run
scripts, archive), and **local files** rules: the gitignored files a new
feature copies from the repo's main checkout so it can run (defaults `.env*`
and `*.local.*`; .gitignore-style patterns, with a live preview).

**Speech to text** (Configure → Look & sound, off by default): a microphone button in every text field; a Whisper model on this machine, which you choose and download there, turns what you say (Norwegian or English) into text at the cursor. The audio never leaves the machine.

A sound (Configure → Sounds) plays when an agent is done or needs you; a wish worked unsupervised only gets a very subtle tick as it moves between steps.

Every chat and feature is **needs you / failing / ready for review / working / done**, with a
one-line "waiting for: …" (the question it asks, what the PR waits for): on the sidebar's rows (which
can be grouped by it: **Group by attention**), the Board and Offstage. The 🔔 is the inbox of the
last 50 asks, stops and finishes; Next unread (Shift+U, View menu) opens the most urgent one.

The **Board** shows every feature at a glance (its state and what it waits for, a dot per repo, badges only
for what needs you); a feature's repo rows are one line each with the action
that matters now, and its **Pull requests** and **Activity** tabs gather every
PR and every chat in one place.

A feature page has two levels: **Feature** (the repos at a glance, the
central chat, plan, programs, PRs, activity) and a tab per **repo** (its
files as a navigable tree, its changes, its own chats and programs).

**Make music** is one optional text box: press Enter for an empty feature,
or describe the work and the feature's agent proposes which repos to add
(you confirm, correct or decline).

Each feature has a **central chat** (in the feature folder, seeing every repo)
and can **break out a chat per repo** (in that repo's worktree) when some repos
need focused follow-up; the central chat can do that itself and follow up. The
**Plan** tab holds the feature's plain-file brief, plan (checklist), per-repo
briefs and log; agents report their status there, and your notes go to the
chats they are for.

**Archive…** on a feature closes its open PRs and deletes its branches
(here and on GitHub), then either moves its folder and chat logs to the
archive folder (`<archive>/yyyy-mm-dd_hh-mm_<song>/`) or deletes them.
It shows first what would be lost.

A **feature** is named after a song (about 5,000 well-known ones, from
Wikidata) and gets a folder with a git worktree for each repo you pick
(`<features folder>/<song>/<repo>/`, e.g. `fly-me-to-the-moon`). Pick the
repos to start with in Make music and they get their worktrees right away,
no prompt needed; or describe the work and the conductor proposes them. Names are
picked from songs of your **favourite year** first, then further and further
out (Configure → Features, or open the **Timeline** from the sidebar's **…**, which shows every
feature at the year of its song; `node scripts/make-songs.mjs` rebuilds the
list). Hover a feature's name for its song's trivia: who performed and wrote
it, when, and the start of its Wikipedia article. ▶ Preview plays 30
seconds of it (from Apple Music, else Deezer), and Spotify ↗ finds the
whole song. The agents work in the
feature folder and see all of its repos. With Jira on, a feature can be
tied to a task (`jira.txt` in its folder) and each repo to a subtask, made
when the repo's PR is opened (a repo that never ships leaves none behind).
Made from a task, a feature starts with the task's description as its
`brief.md`. In an orchestra with manual Jira status, Superconductor moves the
issues along as the work advances, and you can take one over in the feature's
Jira tab and give it back.

In a repo you add to Superconductor, an optional `.devtools/config.json` sets its
scripts (`.devtools/` has a neutral name on purpose: it is committed to repos
other people work in):

```json
{ "setup": "npm install", "run": "PORT=$DEVTOOLS_PORT npm run dev", "archive": "", "copy": [".env"] }
```

The **Run** tab lists every repo's programs: `run.sh` and `run_<moniker>.sh`
at the root of its worktree or in its `.devtools/` folder (they run from the
root either way; the root's wins if both have one), plus the run
scripts from Configure / `.devtools/config.json`. ▶ starts one in a terminal tab, ■
stops it (Ctrl-C, then a hang-up after 10 s), ↻ runs one that exited again;
"▶ all" per repo, "▶ Run feature" (Cmd/Ctrl+R) and "■ Stop all" for the lot.
A script that serves a website declares its URL for a 🌐 button:
`# url: http://localhost:15081/customer-data-api/ swagger` (or just a
localhost URL in its header comment). Programs listening from a worktree that
the Run tab did not start (by hand, by an agent, from an IDE) are flagged with
a stop button, as is whatever holds a port a script declares. An optional
**moniker file** (Configure → Terminals; `moniker path description` per line)
labels repos and their `run_<moniker>.sh`.

The terminal drawer has a **Scratchpad** on its right: tabs of plain notes
that save as you type. "+" makes a note for the feature
(`<feature folder>/scratchpad/*.md`) or for one of its repos (shared by every
feature with that repo); "◂ Scratchpad" / "▾ Scratchpad" shows or hides it.
Right-click a feature or chat in the sidebar for **Note to self…**: pick the
concert hall, the feature or one of its repos, write, and it is added (dated)
to the hall's or the feature's `note-to-self` note or the repo's shared note,
made if need be. The hall's note shows as the tab **⌂ note-to-self** in every
feature of the hall.

**Movements: a feature in waves.** Some features ship in steps (contracts,
then data, then removing the old hacks), and sometimes what was merged and
deployed turns out wrong and needs a new revision. Once a feature's PRs are
merged (or closed), **＋ movement** in its header (or "Next movement…" on the
all-merged banner) starts its next movement: a title, the repos (others from
the orchestra can join, and repos can leave), and for Jira either new
subtasks for the movement or the same ones moved back to In Progress (where
the orchestra's Jira status is manual, except those you hold). Each
repo gets a new branch from its base (`…-p2`) in the same folder, so its chat
carries on; the feature keeps its chats, log, to-dos and plan (`plan.md` gets
a section per movement, `## II. Migrate the data`), and the agents are told
which movement they are on. The earlier movement is kept (I in the header:
its PRs and releases) and followed to prod in the sidebar, unless you cut it.

**Azure tenants.** Programs that sign in to Azure (az, AzureCliCredential) in
more than one tenant: list an orchestra's tenants in Configure → Orchestras (a name, the
tenant id or domain, and optionally its store; default
`~/.azure-tenant-<name>`). Each tenant has its own Azure CLI store, so you can
be signed in to all of them at once. In the Run tab, each program picks its
tenant and starts with that store as `AZURE_CONFIG_DIR` (as does a repo
terminal whose programs all use one tenant). The Run tab also shows each
tenant's sign-in: signed in (as whom), expired (the account is there but az
can no longer get a token, e.g. after a conditional-access limit), or not
signed in, with a button that runs `az login --tenant …` into that store.

**What runs where.** A tag starts a deploy, but an approval step or pods that
will not start can keep new code from running. A repo can say what actually
runs with `.devtools/running.sh`, which prints one line per component (a
moniker; leave it out for a repo with one) and environment:

```
orders  test  orders_TEST_v1.437
orders  prod  orders_PROD_v1.430+build.12
```

A version starts with the git tag that made its release; Superconductor finds that
tag and checks with git whether it has a feature's merge commit. A release
that is not tagged (every push to the main line deployed, versioned by its
short sha) can be reported by its commit instead: `north test 0acc5774`.
Components can be anything deployed on its own (services, or the same app per
brand or region), so a change that runs for some and not yet for others shows
as such. Each repo
shows what runs in each environment; once its PR is merged, ✓ where the change
runs. Where a repo has the script, a feature's deploy progress and
announcements count what runs, not just tags. Superconductor runs the script as it
is on the repo's main line (origin's default branch, fetched now and then),
from the main checkout's folder, with your own credentials (kubectl, VPN), at
most every minute, giving up after 20 s; it does not need to know about
features. A feature that changes `running.sh` runs its own copy, so a new
script can be tried before it is merged. `.devtools/config.json` is read from
the main line too; where origin has none of these files yet, the main
checkout's copies are used. A feature
can say which components it touches (the picker behind the chips, or the
agent's SetComponents), and only those are shown and counted.

Scripts run through bash on every OS (Git Bash on Windows). They get
`DEVTOOLS_PORT` (the first of 10 ports reserved for the repo),
`DEVTOOLS_FEATURE`, `DEVTOOLS_FEATURE_PATH`, `DEVTOOLS_FEATURE_PORT`, and in
a repo `DEVTOOLS_REPO`, `DEVTOOLS_WORKSPACE_PATH`, `DEVTOOLS_ROOT_PATH` and
`DEVTOOLS_BRANCH`.

To check UI changes end to end, start the app with
`npx electron . --remote-debugging-port=9333` and drive it with
`node scripts/drive.ts 9333 steps.json` (see the top of that file).

## Shortcuts

Cmd on macOS, Ctrl on Windows/Linux.

| | |
| --- | --- |
| New workspace / chat tab / terminal | N / T / Shift+T |
| Chat / Changes | 1 / 2 |
| Toggle terminal | J |
| Focus the message box | L |
| Next / previous chat tab | Shift+] / Shift+[ |
| Next / previous workspace | Alt+Down / Alt+Up |
| Next unread (the 🔔 inbox) | Shift+U |
| Run every program of the feature (Run tab) | R |
| Stop Claude | . (or Esc in the message box) |
| Settings | , |

Settings also checks this machine's prerequisites and updates Superconductor
(`git pull`, install, build, restart).

See `docs/PLAN.md`, `docs/ROADMAP.md` and `docs/DECISIONS.md`.

## Ether: your own relay

Remote access over Ether needs a relay of your own: a small Cloudflare Worker in `ether/`. Deploying it takes a
few minutes on Cloudflare's free plan; see `ether/README.md`.

## License

[GNU Affero General Public License v3.0](LICENSE), Superconductor and ether alike.
