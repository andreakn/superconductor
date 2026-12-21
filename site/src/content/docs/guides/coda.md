---
title: "Coda: lessons that stick"
description: What finished features teach, proposed as lessons per repo and told to every new chat.
---

**Coda** is what finished features teach, kept per repo on this machine only, never in the repos (Configure → Coda folder).

## How a lesson is made

Once a feature's PRs are merged, Coda reads its reviews and their replies, its CI fixes, your corrections and its log in the background (never as a chat) and proposes the lessons worth keeping per repo. People's comments weigh more than Copilot's, and feedback that keeps coming back across features weighs most. A feature with nothing worth keeping never shows there.

The proposals wait in the **Coda** view (the sidebar's ⌖ icon, with a count):

- **Learn** one, and every new chat in the repo is told it. It starts **on trial** (see below).
- **Forget** it, and it is gone (and not proposed again).

Every proposal cites where it came from, shown under it: a review comment (a link, such as *#12 comment*), or for one of your corrections or a CI failure the feature and the file Coda read it in (such as *finse: you.md*). Coda cannot propose a lesson without one.

The view also lists each repo's learnt lessons with their stage, to forget. The **Coda** button runs it now, also on archived features. The ✈️/🧞 menu can turn it off.

## On trial, then in force

A lesson you learn from Coda is **on trial** first. The agents are told it from the start, marked *(on trial)*. Each time Coda looks back over a feature the lesson was told in, and its feedback did not come back, the lesson passes that feature. After **3** such features it is **in force**. If Coda finds its feedback came back while it was on trial, the lesson did not prevent it, so it is **retired** at once ("came back during its trial"). You can **Revive** it from the retired lessons, and it goes straight into force. A run that fails counts for nothing.

A lesson on trial cannot be made a law yet. Lessons you ask a chat to remember, and lessons from before trials, are in force at once.

Agents can record lessons themselves when you correct them in a way that will matter again (RecordLesson); they are told to check the list first and update rather than duplicate.

![The Coda view](../../../assets/screenshots/coda-dark.png)

## The Lessons tab

Each repo's **Lessons** tab lists its lessons, each with its stage (**on trial · passed 1 of 3** or **in force**), how many features it was told in and whether its feedback came back since (**holding** or **came back**), with **Copy report** to share the numbers, and a chat to reword, merge or retire them.

A lesson that [auditions](../auditions/#lessons-in-a-review) applied in their review comments also shows how those comments were received on GitHub, for example **auditions: 5 comments · 3 👍 · 1 👎 · 2 resolved · 1 replied** (resolved and replied count comments; your own reactions and replies are not counted). It is a tally apart: it never moves a lesson's trial, **holding** or **came back**.

## Laws of the land

A lesson in force (not one on trial) can be made a **law of the land** (Lessons tab or Coda view: **Make law**; **Unmake** undoes it): every chat in every [hall](../halls/) is told it, whatever the repo.
