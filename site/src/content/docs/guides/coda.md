---
title: "Coda: lessons that stick"
description: What finished features teach, proposed as lessons per repo and told to every new chat.
---

**Coda** is what finished features teach, kept per repo on this machine only, never in the repos (Configure → Coda folder).

## How a lesson is made

Once a feature's PRs are merged, Coda reads its reviews and their replies, its CI fixes, your corrections and its log in the background (never as a chat) and proposes the lessons worth keeping per repo. People's comments weigh more than Copilot's, and feedback that keeps coming back across features weighs most. A feature with nothing worth keeping never shows there.

The proposals wait in the **Coda** view (the sidebar's ⌖ icon, with a count):

- **Learn** one, and every new chat in the repo is told it.
- **Forget** it, and it is gone (and not proposed again).

The view also lists each repo's lessons in force, to forget. The **Coda** button runs it now, also on archived features. The ✈️/🧞 menu can turn it off.

Agents can record lessons themselves when you correct them in a way that will matter again (RecordLesson); they are told to check the list first and update rather than duplicate.

![The Coda view](../../../assets/screenshots/coda-dark.png)

## The Lessons tab

Each repo's **Lessons** tab lists its lessons, each with how many features it was told in and whether its feedback came back since (**holding** or **came back**), with **Copy report** to share the numbers, and a chat to reword, merge or retire them.

## Laws of the land

A lesson in force can be made a **law of the land** (Lessons tab or Coda view: **Make law**; **Unmake** undoes it): every chat in every [hall](../halls/) is told it, whatever the repo.
