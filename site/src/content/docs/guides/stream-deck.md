---
title: Stream Deck
description: Every feature on a key of its own, with its state, and a row of keys for what you do most.
---

Superconductor drives an [Elgato Stream Deck](https://www.elgato.com/stream-deck) itself, over USB. Each feature and chat has a key that shows how it is and opens it. Elgato's own app is not needed.

![The deck on screen, in the XL's size: features and chats on the upper keys, the control keys on the bottom row](../../../assets/screenshots/stream-deck.png)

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

The four bars at the bottom fill as its work comes along: a PR is open, merged, in test, in prod. A white name is the one open in the window. A round plate is a chat.

## Pressing keys

- **Press** a feature to open it, at the chat that wants you.
- **Press the open one again** for its page: its tabs, its repos (with their PRs and CI; hold one to open its PR on GitHub), Autopilot, Fight, Fix CI, Ask Copilot, Merge, Terminal, Stop agent, and taking it off the deck.
- **Hold** a feature until it has a white frame, then press the key it is to move to. On the deck on screen, drag it.

New features and chats take the first free key, and one that ends leaves its key empty; nothing else moves. Wishes worked unsupervised get no key. An empty key takes the feature open in the window.

The control keys stay the same on every page and act on the open feature. The XL has them all; smaller decks have the most used ones, and the rest under **More**.

| Key | What it does |
| --- | --- |
| **Next** | Opens the most urgent of those waiting for you (the number is how many) |
| **Answer** | Shows the open feature's question with its options as keys, or **Allow** and **Deny** for a permission request |
| **Talk** | Dictates while you hold it, into the message box or the field you are in. Nothing is sent by itself |
| **Changes** | Shows the changes, and the chat again |
| **Run** | Starts the feature's programs, and stops them |
| **Next step** | What the feature's header offers now: Create PRs, Fix CI or Merge |
| **New** | A new feature; hold it for a wish |
| **More** | Every screen (Board, Planning, Playbill…), back and forward, the next hall, brightness |

On a deck with dials, the first goes through the features, and others dictate, scroll what is on screen and turn the pages. The labels on the strip say which is which.

## What it will not do by mistake

- **Merge** needs two presses.
- **Allow** is there only while the window shows the request, since a key has no room for a whole command.
- A question answers only after it has been on the deck for a moment, so a press meant for the key that was there before does nothing.
- Archiving and deleting are not on the deck.
- When you lock the screen, the keys go dark and do nothing (macOS and Windows; Linux does not tell the app).
