---
title: "Wishlist: unsupervised work"
description: Label an issue `wish` and an orchestra triages, plans, implements, verifies, opens the PR and merges it, within a budget.
---

A **wish** is a GitHub issue labelled `wish` in one of your repos. The **Wishlist** in the sidebar lists them; add one from anywhere with its +, with File → Add a Wish… (⇧⌘E / Ctrl+Shift+E), or from the phone.

![The Wishlist view](../../../assets/screenshots/wishlist-dark.png)

## Unsupervised

An orchestra with **Unsupervised** on (Configure → Orchestras) works its wishes by itself:

1. **Triage**: the wish is read and either planned, or questions are asked on the issue.
2. **Plan and implement**: a feature is made for it, and its chats do the work.
3. **Verify**: another model checks the work against a rubric (requirements, build, tests, coverage, test quality, code quality, scope, and that the change is recorded where the repo keeps its decisions or docs; at most N rounds), grades it and gives a **merge risk**.
4. **PR**: opened, Copilot's comments and failing CI fixed, and what was pushed after the approval verified again.
5. **Merge** once CI passes. Only **low** risk is merged by itself (Configure → Unsupervised); at medium the PR waits for you (OK at Medium), at high it is yours to merge.

## Raising "Merges up to": the shadow trial

**Merges up to** (Configure → Orchestras → Unsupervised) is the highest risk merged by itself. Raise it (low → medium, say) and the orchestra first runs a **shadow trial**: the next **Trial merges** verdicts at the new level (3 by default; 0 skips the trial) are not merged. Each comments 🧪 **Would have merged** on its issue and waits for you:

- **OK at medium risk** (in the app, on the phone, or 👍 in a Commission's thread), or merging the PR yourself, counts as an agreement. After as many agreements in a row as Trial merges, the new level merges by itself.
- **Would not merge**, or closing the PR or the issue, is a disagreement: the count starts again, and the wish waits for you with `sc:needs-human`.

Lowering the setting back ends the trial. Low risk merges as before throughout.

Every wish's end (merged by itself or by you, marked OK, Would not merge, closed, let go) appends one line to `verdicts.jsonl` in the app's data folder: the verifier's verdict and risk, what was decided, and the PR's fate. Under the risk settings, the view shows the trial's progress and the **agreement** rate: of the verdicts the setting would have merged and you decided, how many you agreed with.

The cost per wish is shown (🔁 in the sidebar, the feature header, the phone) and can be capped with **Budget $**. How many wishes a repo works at once is its **parallel** setting; a repo can be left out of its orchestra's wishlist.

## When it is stuck

A wish that needs you gets the label `sc:needs-human` and a comment on the issue. Answer there, on the phone, or in the wish's own chat: **Answer wish** posts your reply on the issue and it carries on. On the phone, **Fully answered** removes the label.

🔁 in the sidebar lists the wishes being worked, with **Stop all**.

## Several machines, one wishlist

Superconductors on other machines can work the same wishlists. Each claims a wish on its issue (a comment and the label `sc:by:<name>`) before it starts, and says it is alive every 5 minutes; the others leave it alone. A machine quiet for 2 hours (Configure → System → This instance) has its wishes taken over by another, which starts again from triage. The Wishlist's **Take over** and **Let go** do it by hand.

Wishes labelled `sc:on:<tag>` are taken only by an instance with that tag (its OS, plus the tags you give it). Add a wish with **Needs** to label it; a repo can require a tag for all its wishes (`mac` for an iOS app). Triage can find that a wish needs a tag: it labels the issue, and an instance without the tag lets the wish go to one that has it. See [Several machines](../several-machines/).

## Commissions

A wish can be carried by Slack instead of a GitHub issue: a message in a repo's channel is triaged, built, verified, risk-graded and merged as a wish is, with everything said in its thread. See [Slack](../slack/).
