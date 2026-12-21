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

## Limits

The cost per wish is shown (🔁 in the sidebar, the feature header, the phone) and can be capped with **Budget $**; **Max turns** beside it caps the agent turns one wish may take, all its chats together (Claude counts its own turns; an agent that does not counts one per reply). Over either, the wish waits for you; raise the cap and carry on, and it counts afresh from there.

How many wishes run at once is capped three ways, all beside each other in Configure → Orchestras → Unsupervised:

- **At once**: in this orchestra.
- **At once on this machine**: across every orchestra on this machine (empty: no cap). It is a machine-wide setting, the same whichever orchestra shows it.
- A repo's own **at once** (its row below), and a repo can be left out of its orchestra's wishlist.

## Wishes that wait for other wishes

Write `Blocked by #12` in a wish's description (or a list: `Blocked by #12, #14`, `blocked by #3 and #4`) and it is not started while issue #12 in the same repo is open. Once #12 is closed it starts at a later look (every 30 s), oldest first as usual. A blocker that cannot be looked up holds the wish too. Text in code or quoted lines does not count, nor does another repo's issue (`owner/repo#12`). The Wishlist shows **blocked by #12** on such a wish. Only starting waits: a wish already being worked carries on.

## When it is stuck

A chat of a wish (triage, the implementer, the verifier) that is running but has shown no sign of life for **5 minutes** (no text, tool call, tool result or anything else from the agent) is stalled. It is interrupted, the issue says so (⏱ **Stalled**), and the step is sent again after a pause of 30 s, then 60 s (doubling, at most 5 minutes). The message starts with which attempt it is and why the one before failed ("This is attempt 2 of 3. The previous attempt failed: …"), so the agent checks what is already done before redoing it. A chat that ended its turn without its verdict is asked again the same way. After 3 attempts at one step, the wish waits for you. A chat waiting for your answer, or stopped by the agent's usage limit, is never taken for stalled.

A wish that needs you gets the label `sc:needs-human` and a comment on the issue. Answer there, on the phone, or in the wish's own chat: **Answer wish** posts your reply on the issue and it carries on. On the phone, **Fully answered** removes the label.

🔁 in the sidebar lists the wishes being worked, with **Stop all**.

## Several machines, one wishlist

Superconductors on other machines can work the same wishlists. Each claims a wish on its issue (a comment and the label `sc:by:<name>`) before it starts, and says it is alive every 5 minutes; the others leave it alone. A machine quiet for 2 hours (Configure → System → This instance) has its wishes taken over by another, which starts again from triage. The Wishlist's **Take over** and **Let go** do it by hand.

Wishes labelled `sc:on:<tag>` are taken only by an instance with that tag (its OS, plus the tags you give it). Add a wish with **Needs** to label it; a repo can require a tag for all its wishes (`mac` for an iOS app). Triage can find that a wish needs a tag: it labels the issue, and an instance without the tag lets the wish go to one that has it. See [Several machines](../several-machines/).

## Commissions

A wish can be carried by Slack instead of a GitHub issue: a message in a repo's channel is triaged, built, verified, risk-graded and merged as a wish is, with everything said in its thread. See [Slack](../slack/).
