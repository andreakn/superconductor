---
title: "Remote access: Offstage"
description: Your running Superconductor on a phone or another computer, over Tailscale, the local network or Ether.
---

**Offstage** is your running Superconductor on a phone or another computer. It is off by default; only paired devices get in.

## Turn it on

Configure → System → Remote access: pick the medium to **listen on**.

| Medium | When |
| --- | --- |
| **Tailscale** | Your machines and phone are on one tailnet. Nothing to deploy. |
| **Local network** | Phone and machine on the same Wi-Fi. |
| **Ether** | The machine may only make outbound connections (beside a work VPN, say). You deploy a small relay on Cloudflare yourself: see [Ether](../ether/). |

Then scan the QR code with the phone and enter the one-time pairing code (6 digits, 5 tries).

Offstage has one screen at a time, and your phone's back goes back. Its home has what needs you on top, then the tabs **Music**, **Chats**, **Wishes**, **Todo** and **Auditions**. Music follows the sidebar's folders (open or closed as on the desktop; toggled on the phone only). Chats, wishes, PRs and dialogs are the desktop's own, laid out for a phone.

## What you can do from the phone

- See what needs you, and what each is waiting for (the question it asks): questions, permissions (a wish's triage questions too: **Fully answered** removes `sc:needs-human` so it carries on), chats working or waiting.
- Send messages (Enter makes a new line; **Send** sends), attach files, choose what the transcript shows (**Show**), stop a chat, close a chat. The model, effort and permission mode are set on the desktop.
- Add a wish (**+ Wish**, with **Needs** for the tags it requires), start a feature (**+ New feature**: pick its repos, optionally say what you want, choose a size), take over or let go of wishes.
- Tap a feature for its PRs and its header's buttons, offered as on the desktop: ✈ Autopilot and Manual control, Create PR(s), Merge PRs, Archive or delete. On home, each feature shows its next step under its name.
- Under a feature's PRs, **Fix this** beside each failing check and each open review thread sends it to the repo's chat, as on the desktop (someone else's thread only once blessed).
- **🔇 Mute in Offstage** on a feature's page (or 🔇 on a chat's row in the Chats tab) hides a feature you do not need to follow from Offstage: from Music, Chats and Wishes, the tab counts and **Needs you**. It is saved with the feature, so it outlives a restart and holds on every paired device. Only Offstage changes: the desktop window (and the Desktop layout) still shows it, and its work carries on. **Muted (n)**, folded away at the bottom of home, lists what is muted, each with **Unmute**.
- Read, edit and post [auditions](../auditions/).
- The **Todo** tab is your Todo list: add, rename, check off and delete items.
- Browse the [liner notes](../liner-notes/).

Offstage picks the concert hall it follows on its own (the desktop's stays). It wears the desktop's colour scheme and Light/Dark choice and can change them (🎨 **Look** on its home screen): the desktop window and every open Offstage page change with it.

## Desktop layout on a tablet

On a tablet (an iPad), 🖥 **Desktop layout** at the top opens the desktop's own UI in the browser instead: every view (Changes, Files, Plan, Planning, Configure…), with long-press for right-click menus. Terminals, opening files on the machine and switching halls stay on the machine. The device remembers the choice; 📱 **Phone layout** in the sidebar's foot goes back.

## Scripts and agents

The same API serves scripts, and agents outside the app: they pair as a device and send the token as a Bearer header. The `sc` CLI in the repo (`scripts/sc.mjs`) starts features, adds wishes, sends to chats and reads status. See [HTTP API and CLI](../../reference/api/).

## Several instances, one phone

With the [radio](../several-machines/) on, Offstage also drives the other instances on your radio station: tap the host's name (host ▾) at the top, in either layout, and pick one. It is shown through the instance the device is paired with, over the radio, so you pair once.

## Security

The page needs pairing; its cookie is HttpOnly, SameSite=Strict and Secure; changes need a custom header, and the page has a strict content security policy. A device that is not paired gets the pairing page and nothing else. Over Ether, the relay can read the page but not the radio (see [Ether](../ether/) for the trade-offs).
