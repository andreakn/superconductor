---
title: Stream Deck
description: Every feature on a key of its own, with its state, and a row of keys for what you do most.
---

Superconductor drives an [Elgato Stream Deck](https://www.elgato.com/stream-deck) itself, over USB. Each feature and chat has a key that shows how it is and opens it. Elgato's own app is not needed.

![The deck on screen, in the + XL's size: features and chats on the upper keys, five screens at the end of the third row (three with something new), the control keys on the bottom row, and the touch strip with what each dial does](../../../assets/screenshots/stream-deck.png)

## Turn it on

1. Quit Elgato's Stream Deck app if it runs: only one program can use a deck at a time.
2. In Configure → **Deck**, tick **Use the Stream Decks plugged in to this machine**.
3. Plug the deck in. It is found by itself, and again each time you plug it in.

No deck? **Open a deck on screen** shows the same keys in a small window, in the size you choose. It works like a real one: click to press, hold to hold, turn the mouse wheel over a dial.

The Mini, Neo, Stream Deck (15 keys), XL, +, + XL and Studio work, several at once too. The Pedal and decks behind a Network Dock do not.

### On Linux

Linux lets a program open the deck only with a udev rule. Put this in `/etc/udev/rules.d/50-elgato.rules`, then run `sudo udevadm control --reload-rules` and plug the deck in again:

```
SUBSYSTEM=="hidraw", ATTRS{idVendor}=="0fd9", MODE="0660", TAG+="uaccess"
```

The first 15-key model (2017) cannot be used on Linux.

## Reading a key

The plate in the middle is the feature's [picture](../features/#pictures): it says **which one** it is, and is the same as in the left pane. What is around it says **how** it is:

| Key | What it means |
| --- | --- |
| Red, **?** | It needs you: a question, or a request for permission |
| Orange, **!** | Something failed: CI, or a chat that stopped |
| Blue, an eye | There is something to read or review |
| Black, a light running around it | An agent is working |
| Black, the picture in outline | Nothing is going on |
| Dimmed | Paused or waiting |
| A yellow badge with two bars | Stopped by [Pause all](#pause-everything) |

The four bars at the bottom fill as its work comes along: a PR is open, merged, in test, in prod. A white name is the one open in the window. A round plate is a chat.

The colour behind the keys says which page the deck is on: black for Home, dark gray for a feature's page (a little lighter for its programs), dark red for answers, dark blue for More, brown for the parking lot, and dark green for pages of your own.

## Pressing keys

- **Press** a feature to open it in the window, at the chat that wants you, and its page on the deck: its tabs, its repos (with their PRs and CI; hold one to open its PR on GitHub), Autopilot, Fight, Fix CI, Ask Copilot, Merge, Terminal and Stop agent.
- **The feature's own key is lit** while its page shows. Press it to go back to where you were: the same page, moved as far to the side. On the +, + XL and Studio, pressing the first dial does the same.
- **Press Run tab** there for its programs, each on a key of its own that starts and stops it. Lit is running; a red **!** is one that ended by itself with an error. The lit key, or the first dial, goes back a step at a time.
- **Hold** a feature until it has a white frame, then press the key it is to move to. On the deck on screen, drag it.

![A feature's programs on the deck: two running and lit, one stopping, one that ended with an error](../../../assets/screenshots/stream-deck-programs.png)

New features and chats take the first free key, and one that ends leaves its key empty; nothing else moves. Wishes worked unsupervised get no key. An empty key takes the feature open in the window.

**More features than keys?** Turn the **Sideways** dial (the third, on the + and + XL) to slide them all along, a column at a time; press it to go back to the start. Without dials, the rest are in the parking lot.

### One orchestra at a time

The **Orchestra** key goes through your [orchestras](../repositories/#orchestras), and all of them together. The deck then has only that orchestra's features and chats, and those in no orchestra, each in a place of its own. The red badge is how many wait for you in the others, where you do not see them; with all of them shown there is none. Next keeps to the orchestra too. The window shows the same orchestra: the key and [the dropdown above the halls](../halls/#one-orchestra-at-a-time) are one choice.

Each orchestra has an instrument of its own on the key, and a tint that shows faintly behind the keys while the deck is on it. They are given out by themselves; choose others in Configure → **Deck** → **Orchestras**.

### Planning, Playbill, Auditions, Coda and Tuning

On the + XL these screens have keys of their own, at the end of the third row on every page. Press one to show the screen, and again to go back to the feature. The number is the same as in the left pane.

When the number goes up for one of these, its key fills with a colour, shows the number large and says how many are new. It blinks for three minutes, then fades to an ordinary key:

| Key | Colour | Ordinary again after |
| --- | --- | --- |
| **Auditions** | Purple | 15 minutes |
| **Planning** | Turquoise | 1 hour |
| **Tuning** | Yellow | 4 hours |

![Three keys on the + XL that just got something new: Planning, Auditions and Tuning, each in its colour](../../../assets/screenshots/stream-deck-news.png)

One more in the meantime starts it again. What comes while the screen is locked counts from when you unlock it (macOS and Windows). On the other decks these keys are under **More**, and do the same there; [give them a place](#set-it-up-your-way) with **A screen**.

### Pause everything

**Pause all** stops every agent, in every hall, and starts none by itself, [to save what is left of your plan](../usage/#pause-everything). It needs two presses; the number is how many are at work. The features it stopped get a yellow badge with two bars.

- **One that cannot wait**: open it and press **Resume** on its page (where Stop agent was). The rest stays paused.
- **All of them**: the key is lit and says **Resume all** meanwhile. One press, and each carries on where it was.
- **Hold** it to pause again what you have resumed.

The key is under **More**; [give it a place](#set-it-up-your-way) with **Pause everything**.

![The deck while everything is paused: Resume all is lit, and the stopped features have a yellow badge](../../../assets/screenshots/stream-deck-paused.png)

### The parking lot

**Park** takes the open feature off the deck's Home, and Next passes it by. **Parking lot** shows what you parked, in the orchestra the deck is on, and after that what has no key; its badge is how many of the parked ones want you. Press one there to open it, and **Unpark** to give it a key again (or hold it there).

The control keys stay the same on every page and act on the open feature. The + XL has most of them at hand, smaller decks the most used ones; the rest are under **More**. This is the standard; [every key can be another](#set-it-up-your-way).

| Key | What it does |
| --- | --- |
| **Orchestra** | The next orchestra, or all of them, in the window too |
| **Parking lot** | What you parked |
| **Park** | Parks the open feature, or takes it back |
| **Next** | Opens the most urgent of those waiting for you (the number is how many) |
| **Answer** | Shows the open feature's question with its options as keys, or **Allow** and **Deny** for a permission request |
| **Talk** | Dictates while you hold it, into the message box or the field you are in. Nothing is sent by itself |
| **Changes** | Shows the changes, and the chat again |
| **Run** | Starts the feature's programs, and stops them |
| **Next step** | What the feature's header offers now: Create PRs, Fix CI or Merge |
| **Pause all** | Stops every agent, and lets them carry on |
| **New** | A new feature; hold it for a wish |
| **Touch strip** | What the strip shows: [the dials, Superconductor, your scripts](#what-the-strip-shows) |
| **More** | Every screen (Board, Planning, Playbill…), back and forward, the next hall, brightness |

## Dials and the strip

On the +, + XL and Studio, dials take over some of these. On the + XL:

| Dial | Turned | Pressed |
| --- | --- | --- |
| 1 | Through the features | Next; on a feature's page, back |
| 2 | Scrolls what is on screen | Talk, while held |
| 3 | Slides the features sideways | Back to the start |
| 4 | Through the feature's chats | Ready to write |
| 5 | Back and forward | Board |
| 6 | Through the deck's pages | More |

The strip names them; touching a name is pressing its dial. Brightness is under **More**. They change with what you do:

- **In Changes**, one dial goes file by file and one change by change, and the strip shows where you are.
- **Answering**, the strip shows the question. The first dial puts a frame around an answer, and pressing it gives that answer.

![The + XL's deck on screen: a question on the strip, its answers on the keys, one of them framed by the dial](../../../assets/screenshots/stream-deck-answer.png)

### What the strip shows

The **Touch strip** key, or a swipe along the strip, goes through its views. The dials do the same in all of them.

- **Dials:** what each dial does.
- **Superconductor:** how many agents work, how many features wait for you, how much of your Claude plan's 5-hour and weekly limits is used, and the most urgent thing. Copilot's monthly requests can be put there too. A limit's colour says how it ends at your pace so far: **green** under 75 % at the end of its window, **yellow** from 75 to 100 %, **red** when it runs out before. The line below it says how much that will be, or when it runs out. The pace is an average: nights and weekends count as any other hours. The limits show only for a login that has them; when they cannot be read just then, the part says so and asks again. With a long-lived token (`claude setup-token`, in `CLAUDE_CODE_OAUTH_TOKEN`) they come from Claude Code's own login, so the part asks you to run `claude auth login` once if there is none. Use the same account: it is that login's limits you see.
- **Scripts:** what [your own scripts](#show-your-own-numbers) found. The number on the key is how many of them say something is bad.

A question that waits for your answer is on the strip whichever view it is in.

## Show your own numbers

A script of yours can count the errors in a log, or ask for the length of a queue, and have it on the strip or on a key.

![The strip with blocks from scripts: errors in red, orders, a queue with a line for how full it is](../../../assets/screenshots/stream-deck-scripts.png)

Configure → **Deck** → **Info scripts** makes the folder for them, with an example. Put a file in it: its name says how often it runs.

```bash
#!/usr/bin/env bash
# prod-errors.30s.sh: every 30 seconds (s, m, h or d; every minute when the name does not say)
count=$(curl -fsS 'https://logs.example.com/count?level=error') || exit 1
[ "$count" -gt 10 ] && state=bad || state=ok
echo "{\"label\": \"Errors in prod\", \"value\": $count, \"state\": \"$state\", \"url\": \"https://logs.example.com\"}"
```

It prints a value, with a line about it below if you like, or JSON: one block, or a list of them.

| Field | What it is |
| --- | --- |
| `value` | What is shown large |
| `label` | The name above it; the file's name when left out |
| `sub` | A small line below |
| `state` | `ok`, `warn`, `bad` or `off`: its colour |
| `url` | Opens in your browser when the block is touched. Without one, a touch runs the script again |
| `progress` | 0 to 1: a line that shows how far, or how full |
| `width` | How many dials wide, in halves (`1.5`); 1 when left out |
| `orchestra` | Shown only while the deck is on that orchestra, or on all |
| `id` | A name that stays the same, so that you can give the block a place of its own |

- **Kinds:** `.sh`, `.js`, `.mjs`, `.cjs`, `.py` and `.ps1`; `.cmd`, `.bat` and `.exe` on Windows; any executable file on macOS and Linux. Python and PowerShell have to be installed.
- **Put one aside** with a `_` first in its name.
- **When they run:** only while a deck is in use and the screen is not locked, for 30 seconds at most. One that fails keeps its last numbers, dimmed, and Configure says what went wrong.
- **They run as you**, with your logins. Only put scripts there that you trust.

By themselves the blocks stand side by side, as wide as they say. To choose their places, or to have several views of them, [set up the strip](#set-it-up-your-way).

## Set it up your way

Configure → **Deck** → **Set up keys and dials…** shows the deck, with invented features so that every key has something on it. Choose your model, click a key, a dial or a part of the strip, and choose what it is for. Each change is saved, and on the deck, at once; **Undo** takes it back.

![The deck's setup: the + XL drawn as it looks, one part of the strip selected, and what it can be at the right](../../../assets/screenshots/stream-deck-setup.png)

- **Move things** by dragging a key onto another (they swap), or something from the list onto a key, dial or part of the strip. Delete empties the key you are on.
- **A key's options** are under its name: which screen it opens, which page it leads to. Give it your own name and sign too.
- **A prompt** is a key with your own words to the agent: written in the message box, or sent (after a second press).
- **One that wants you** and **One at work** are keys that fill by themselves. A feature is on one key of a page only: as one that wants you, else as one at work, else in its own place. Meanwhile the others close up, and it comes back to its place afterwards. When there are more than such keys, the rest are where they would otherwise be.
- **The same on every page** keeps a key where it is whichever page you are on.
- **Pages:** change the app's own (Home, A feature, Programs, Answer, More, Parking lot), or add yours with **+ Page** and lead to it with a **Go to a page** key. **Back to the standard** undoes your changes to one of the app's.
- **Dials and strip** can be others **In Changes** and when **Answering**: tick **Different here**.
- **The strip's views:** choose one under **The strip shows**, or add, rename and remove them with its **⋯**. Click a part to choose what it shows and how wide it is, in half dials, and move it left or right.
- **Several setups:** the **⋯** menu copies, renames and deletes them. **Copy as text** and **Paste a setup…** take one to another machine.

You only keep what you change: the rest follows the standard as it gets better.

## What it will not do by mistake

- **Merge** and **Pause all** need two presses.
- **Allow** is there only while the window shows the request, or while the strip shows all of a short command.
- A prompt that is sent needs two presses.
- A question answers only after it has been on the deck for a moment, so a press meant for the key that was there before does nothing.
- Archiving and deleting are not on the deck.
- When you lock the screen, the keys go dark and do nothing (macOS and Windows; Linux does not tell the app).
