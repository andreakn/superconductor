---
title: Changes, PRs and merging
description: The Changes view, creating and merging PRs, revisions, reviewers on Slack, and following a change to prod.
---

## The Changes view

A repo's **Changes** tab shows its diff against the base branch (committed, staged, unstaged and untracked), polled while you look at it, flat or as a tree.

- **Unified or split**: old and new side by side, remembered per machine.
- **Comments**: leave a comment on a line and it goes to the agent; agents can leave comments too, which you see inline.
- **PR review threads**: once the repo has a PR, its open review threads on GitHub show at their lines, marked PR, with who wrote them, their replies and a link to GitHub. The file list counts them (PR💬). An outdated thread (or one on a line the diff does not show) is listed under the file, marked *outdated*, with the line it was written on. **Send to chat** hands a thread, quoted in full, to the repo's chat; **Send N PR threads to the chat** sends them all. Only Copilot's threads, your own and those you blessed can be sent: anyone else's shows ✋ *bless first*, with **Bless** and **Dismiss** (a dismissed one is no longer shown). Someone else's thread that is already answered or outdated cannot be blessed: it is only shown, marked *not sent*. A comment longer than 4000 characters is quoted up to there, and the message says it goes on. A thread resolved on GitHub disappears at the next look at the PR (every 30 seconds, or when the window gets focus).
- **Discard** a hunk (after a confirmation), or **Edit** a file in place and save with Cmd/Ctrl+S. Double-click opens the file in VS Code.
- **Commits** lists the branch's commits; **Files** is the worktree as a navigable tree.

![The Changes tab in split layout, with Discard, Edit and VS Code](../../../assets/screenshots/changes-split-dark.png)

![The Commits tab: the branch against origin/main](../../../assets/screenshots/commits-dark.png)

## Creating a PR

**Create PR** on a repo opens its pull request through `gh`, on origin's default branch, written the way Configure → Pull requests says (your own instructions for titles and descriptions; an orchestra can have its own). A feature with several repos has **Create PRs** for the lot. With Jira on, the repo's subtask is made when its PR is opened.

The feature's **Pull requests** tab follows every PR: draft, open, merged or closed, its checks, Copilot's review and the people asked. 👤 beside a PR asks people or teams to review it, and can tell them on Slack (see [Slack](../slack/)).

Click a repo's row (or its ⓘ) for the PR's details, with its failing checks and unresolved comments. While the PR is open, **Fix this** beside a failing check sends that check to the repo's chat (else the conductor's) and opens it: its name, its link and the end of its failed log (the last 80 lines, at most 6,000 characters, quoted as CI's output for the agent to read, not as instructions). A check that is not a GitHub Actions run gets where to look instead. **Fix CI** still sends every failing check at once. **Fix this** beside a comment sends that one thread, quoted, as **Send to chat** does in the Changes view: someone else's is greyed out until you bless it, and dismissed ones have none. Neither needs autopilot, nor turns it on.

## Agents that cannot push

Claude Code's sandbox, when you or your company turned it on, can stop an agent's `git push` and `gh`: it hides your SSH keys, blocks hosts that are not on its list, or keeps `gh` from checking certificates. The error is then `Permission denied (publickey)`, `CONNECT tunnel failed` or one about a certificate. The **Push** button is not affected: Superconductor runs it, not the agent.

Tick **Let agents push through Superconductor** (Configure → Agents, off by default) to give agents the same way out. Chats started after that get two [tools](../../reference/agent-tools/#pushing), `Push` and `CreatePr`, which run with your own `git` and `gh` logins, outside the sandbox. If the sandbox is your company's policy, check that this is allowed first.

- **You approve it in the chat**, in every permission mode. The card shows the branch, where it goes and the commits, and for a pull request its title and text.
- **Always allow** covers later pushes of that branch to the same place, until Superconductor restarts. A force-push, a new pull request and a repo with a pre-push hook ask every time (the hook runs outside the sandbox too, and an agent may be able to change what it runs).
- **Only the branch in the feature's worktree**, never the branch pull requests go into.
- **A force-push** shows the commits it drops from origin, and fails if anyone has pushed since.

In a sandbox the feature's central chat cannot commit either (`index.lock`: the repo's `.git` is outside its folder). A repo chat can, so let that one commit and push.

An unattended run (autopilot, a wish) waits for your approval like any other question.

## Revisions

Repos that allow it (Configure → Repositories: "revise by itself") get their PRs revised without asking: Copilot's unanswered comments answered (the chat runs `/copilot-review`) and Copilot asked again, and failing CI fixed. Each feature's header caps it at "revise ≤ N×" per repo. The central chat is told what a repo chat did on Superconductor's own errand.

## Merging

**Merge** merges a PR from the app. ✈ [Autopilot](../autopilot/) does the whole thing (open, resolve conflicts, answer reviews, fix CI, merge together once every PR is cleared) where the orchestra allows it. The all-merged banner offers the next movement for a symphony.

## After the merge

A piece is followed into production: the sidebar marks each repo's change as recorded 🎼, in rehearsal 🎧 and on stage 🎭 from the release tags (Configure → release stages) and, where the repo has `.devtools/running.sh`, from what actually runs. Once verified in prod, the piece archives itself. The [Playbill](../playbill/) shows the same for every repo, and [Coda](../coda/) reads the merged feature for lessons.
