---
title: .devtools in a repo
description: The files a repo can commit for Superconductor, under a neutral name.
---

A repo you add to Superconductor can commit a `.devtools/` folder. It has a neutral name on purpose: nothing in it carries the app's name, so it can live in repos other people work in. Everything in it is optional.

| File | What it is |
| --- | --- |
| `config.json` | Scripts and local files: `setup`, `run`, `archive`, `copy` |
| `run.sh`, `run_<moniker>.sh` | Programs for the Run tab (also at the root of the repo; the root's wins if both have one) |
| `running.sh` | What actually runs in each environment, one line per component and environment |
| `review.md` | What [auditions](../../guides/auditions/) look for in this repo, as on the PR's base branch |
| `wish.md` | How the [unsupervised wish pipeline](../../guides/wishlist/) works in this repo, as on the base branch |

## `config.json`

```json
{
  "setup": "npm install",
  "run": "PORT=$DEVTOOLS_PORT npm run dev",
  "archive": "",
  "copy": [".env"]
}
```

| Key | What it is |
| --- | --- |
| `setup` | Run once a worktree is made (Configure's setup script wins if both have one) |
| `run` | A run script, or several named ones; they add to Configure's |
| `archive` | Run when the feature is archived |
| `copy` | More gitignored files to copy from the main checkout, beside Configure's patterns |

The file is read from the repo's main line (origin's default branch, fetched now and then); where origin has none of these files yet, the main checkout's copies are used.

## Run scripts

Scripts run through bash on every OS (Git Bash on Windows), from the worktree's root, with `DEVTOOLS_PORT` and the other variables listed in [Repositories and scripts](../../guides/repositories/). A script that serves a website declares its URL for a 🌐 button (and, while it runs, the repo's Preview tab and the agents' `Screenshot` and `ReadPage`) in a header comment:

```sh
#!/usr/bin/env bash
# url: http://localhost:15081/customer-data-api/ swagger
PORT=$DEVTOOLS_PORT npm run dev
```

## `running.sh`

```
orders  test  orders_TEST_v1.437
orders  prod  orders_PROD_v1.430+build.12
north   test  0acc5774
```

One line per component (a moniker; leave it out for a repo with one) and environment, with the version: the release tag it starts with, or a commit sha for an untagged release. Superconductor runs it as it is on the main line, from the main checkout's folder, with your own credentials, at most every minute, giving up after 20 s. A feature that changes it runs its own copy.

## `wish.md`

Tunes the [unsupervised wish pipeline](../../guides/wishlist/) for this repo. Superconductor's built-in prompts stay the default: what the file says is added to them, under a line saying it comes from this repo's `.devtools/wish.md`. Without the file, or for a section it leaves out or leaves empty, each step's prompt is exactly the built-in one.

It is read from the **base branch** (`git show origin/<base>:.devtools/wish.md`, the branch the wish's PR goes into), at the start of each step, never from the wish's own branch: a wish cannot change the rules it is judged by. A change to it counts once it is merged.

```md
# How wishes are worked in this repo

## Triage
A wish that touches the database schema is not ready without the migration and its rollback described.

## Plan
Name every migration, and say which docs page changes.

## Implement
Run `npm run lint` before committing. Never edit generated files under `src/gen/`.

## Verify
Run `npm run e2e` as well as the unit tests.

## Rubric
- CHANGELOG.md has an entry for the change
- No new runtime dependencies in package.json

## Done means
- [ ] `npm run lint` passes
- [ ] The docs page for the changed behaviour is updated
```

Sections are level-2 headings, matched in any case; text before the first one, and sections with other names, are ignored.

| Section | What it does |
| --- | --- |
| `## Triage` | Added to the triage prompt |
| `## Plan` | Added to the triage prompt, as guidance for the plan it writes |
| `## Implement` | Added to every message to the implementer (the plan, each round of fixes, a merge of the base) |
| `## Verify` | Added to every verifier message: the full verification, the check of a merge of the base, and the re-verification of what was pushed after an approval |
| `## Rubric` | List items: criteria of the repo's own, which the verifier grades pass or fail besides the built-in rubric. A failed or ungraded one makes the work not approved, as a failed Done means item does |
| `## Done means` | List items: triage starts each plan's Done means list from these, adapted to the wish |

