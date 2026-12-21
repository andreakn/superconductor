---
title: Playbill and Tuning
description: What is on each stage per repo, and the Dependabot alerts an orchestra is out of tune by.
---

## Playbill

The ticket in the sidebar shows, per repo, the version on each stage (🎧 test, 🎭 prod) and the merged PRs that have not reached the next one yet: merged to master but not in test, in test but not in prod, each with its feature where Superconductor made it.

Versions come from the release stages' tags (Configure → release stages) and, where the repo has them, from its `.devtools/running.sh` and GitHub deployments. The changes are the main line's first-parent commits between them.

A deployment of a tag (`800-1_v1.1.19`) is that tag's component. A deployment of a branch (a test environment that every push to master deploys) shows as the branch at its commit (`master@b3ddcfb`), for the component its workflow deploys: the workflow's own tag filter's, else that of its counterpart in the other environment (`800-2_TEST_sync.yml` → `800-2_PROD_sync.yml` on `800-2-C_**`), else the component its file is named after. Dry-run environments (`prod-dry-run`) do not count.

- An arrow's count (→ 18 →) shows or hides its changes, hidden at first.
- **Ignore** there stops counting them as waiting (a multi-component repo's changes that touch another component) until a newer change comes.
- Each orchestra on its own; **Only with changes waiting** hides repos that are all on stage.
- Origin is fetched (tags too) at most every 5 minutes; **Refresh** fetches again.
- Where a repo's release strategy is known, the Playbill can **tag** the next release from the app.

The sidebar shows as many view icons as fit; the rest are behind **…**, where the Timeline and Board always are.

![The Playbill: main, test and prod per repo, with one change waiting](../../../assets/screenshots/playbill-dark.png)

## Tuning

The tuning fork in the sidebar, with the count of critical and high alerts, lists each orchestra's repos with their open Dependabot security alerts on GitHub, per package, worst first.

**Tune up** a repo (all its alerts, or the packages you tick), or **Tune up all** for every repo out of tune, and a sketch fixes them: the smallest patched updates, lockfiles rebuilt, build and tests run, one PR, on ✈ Autopilot (merged once CI and the comments are clear), or 🥊 **Fight** where the orchestra does not allow autopilot. Alerts being tuned link to their feature. A repo that is not yours to tune can be muted.

Alerts are read through `gh` and kept 30 minutes; **Refresh** reads again.

![The Tuning view](../../../assets/screenshots/tuning-dark.png)
