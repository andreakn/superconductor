---
title: Repositories and scripts
description: Adding repos, local files, .devtools/config.json, the Run tab, ports, what runs where, monikers and orchestras.
---

## Adding a repo

Configure → Repositories adds a repo: the path of its main checkout on this machine. Every feature that uses the repo gets a worktree made from it, on a new branch from origin's default branch (the prefix is `feature` by default, or the orchestra's). Each repo has:

- **Scripts**: a setup script (run once a worktree is made), named run scripts, and an archive script.
- **Local files**: the gitignored files a new feature copies from the main checkout so it can run (defaults `.env*` and `*.local.*`; .gitignore-style patterns, with a live preview). Only files git *ignores* are copied, never merely untracked ones, which would become changes.
- A **label** shown instead of its folder name, its **orchestra**, its release stages, revisions and autopilot settings, its wishlist settings and its audition settings.

Configure can import your repos from Conductor, with their copy rules, scripts and your create-PR prompt.

![Configure → Repositories](../../../assets/screenshots/configure-repos-dark.png)

## Local files in step

A feature's copies are kept in step with the main checkout, both ways. Superconductor compares them every few minutes and when the window gets focus. What is out of step shows in a banner under the feature's header, file by file. Nothing is copied or deleted until you choose:

| The file | You can |
| --- | --- |
| changed, or is new, in the main checkout | **Take update** or **Copy in** (**Take all** for several at once) |
| changed here | **Send to main checkout**, or take the main checkout's copy |
| changed on both sides | take the main checkout's or send this one |
| was deleted in the main checkout | **Delete here**, or **Put back in main checkout** |
| was deleted here | **Copy in again**, or **Delete in main checkout** |
| is only in this feature | **Send to main checkout** |

- **Compare…** shows the two copies side by side before you choose; a side without the file says "(no file)".
- **Leave as is** stops the offer until either side changes again.
- What you send or delete in the main checkout is offered to the other features on it right away.
- A deletion always asks first and cannot be undone. It says so if the file changed since the last sync. **Take all** never deletes anything.
- A file made in a feature can take up to ten minutes to show, and waits until the setup script is done. Like the copying, this covers only files your rules select and git ignores, in the main checkout too.
- Files your setup script generates in every feature are offered once per feature. Choose **Leave as is**, or add a `!pattern` to the repo's **Local files** rules to silence them everywhere.
- A file that exists only in a feature is not saved when the feature is archived: send it to the main checkout first if you want to keep it.

## Orchestras

An **orchestra** is a group of repos that play together (a customer's, your own), with settings of its own: Jira, folders, branch prefix, PR style, release tags, Azure tenants, Slack, unsupervised work and autopilot. A feature only ever has repos from one orchestra. A repo without one serves every orchestra.

![Configure → Orchestras: one orchestra's settings](../../../assets/screenshots/configure-orchestras-dark.png)

## `.devtools/config.json`

A repo can carry its own scripts in a committed `.devtools/config.json`. The folder has a neutral name on purpose: it is committed to repos other people work in, and nothing in it carries Superconductor's name.

```json
{ "setup": "npm install", "run": "PORT=$DEVTOOLS_PORT npm run dev", "archive": "", "copy": [".env"] }
```

Configure's scripts win where both have one (setup and archive); run scripts add up. See [.devtools in a repo](../../reference/devtools/) for every file.

## The Run tab

The **Run** tab lists every repo's programs: `run.sh` and `run_<moniker>.sh` at the root of its worktree or in its `.devtools/` folder (they run from the root either way; the root's wins if both have one), plus the run scripts from Configure and `.devtools/config.json`.

- ▶ starts one in a terminal tab, ■ stops it (Ctrl-C, then a hang-up after 10 s), ↻ runs one that exited again.
- "▶ all" per repo, "▶ Run feature" (Cmd/Ctrl+R) and "■ Stop all" for the lot.
- A script that serves a website declares its URL for a 🌐 button: `# url: http://localhost:15081/customer-data-api/ swagger`, or just a localhost URL in its header comment.
- While such a program runs, 👁 **Preview** beside its 🌐 shows the page inside Superconductor, in a **Preview** tab in the repo's tab row (one per running program with a URL), with back, reload and the address. The tab goes when the program stops. It shows only pages on this machine and sites you allowed agents to open (see [Agent tools](../../reference/agent-tools/)): links to other sites open in your browser.
- **Sites agents may open** lists the external sites you allowed for the agents' `Screenshot` and `ReadPage`, for this feature or for one of its repos in every feature, each with a **Revoke** button. It is hidden while there are none.
- Programs listening from a worktree that the Run tab did not start (by hand, by an agent, from an IDE) are flagged with a stop button, as is whatever holds a port a script declares.

![The Run tab](../../../assets/screenshots/run-dark.png)

![A repo's Preview tab: the page of its running program, inside the window](../../../assets/screenshots/preview-dark.png)

Scripts run through bash on every OS (Git Bash on Windows). They get:

| Variable | What it holds |
| --- | --- |
| `DEVTOOLS_PORT` | The first of 10 ports reserved for the repo in this feature |
| `DEVTOOLS_FEATURE`, `DEVTOOLS_FEATURE_PATH`, `DEVTOOLS_FEATURE_PORT` | The feature, its folder and its own port |
| `DEVTOOLS_REPO`, `DEVTOOLS_WORKSPACE_PATH`, `DEVTOOLS_ROOT_PATH`, `DEVTOOLS_BRANCH` | In a repo: its name, worktree, main checkout and branch |

## Terminals

The terminal drawer (Cmd/Ctrl+J) opens shells in the feature or a repo's worktree. Configure → Terminals sets the shell, the bash used for scripts (on Windows, Git for Windows' bash is found automatically), the font (a Nerd Font your prompt needs) and the moniker file.

## Monikers

An optional **moniker file** (`moniker path description` per line) labels repos and their `run_<moniker>.sh` scripts, and names the components of a repo that deploys several.

## What runs where

A tag starts a deploy, but an approval step or pods that will not start can keep new code from running. A repo can say what actually runs with `.devtools/running.sh`, which prints one line per component and environment:

```
orders  test  orders_TEST_v1.437
orders  prod  orders_PROD_v1.430+build.12
```

A version starts with the git tag that made its release; Superconductor finds that tag and checks with git whether it has a feature's merge commit. An untagged release can be reported by its commit instead (`north test 0acc5774`). Components can be anything deployed on its own (services, or the same app per brand or region), so a change that runs for some and not yet for others shows as such.

Each repo shows what runs in each environment and, once its PR is merged, ✓ where the change runs. Superconductor runs the script as it is on the repo's main line, from the main checkout's folder, with your own credentials (kubectl, VPN), at most every minute, giving up after 20 s. A feature that changes `running.sh` runs its own copy, so a new script can be tried before it is merged. A feature can say which **components** it touches (the picker behind the chips, or the agent's SetComponents), and only those are shown and counted.

## Release stages

Configure → release stages (per orchestra, or per repo) names each stage and the tag pattern that marks it, for example test = `*_TEST_v*`. They drive the sidebar's 🎼 / 🎧 / 🎭 marks, a piece's archiving and the [Playbill](../playbill/).
