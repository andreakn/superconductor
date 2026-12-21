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
