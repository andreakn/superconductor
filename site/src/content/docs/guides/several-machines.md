---
title: Several machines
description: Instances that share wishlists, the radio that lets them find each other, and one phone for all of them.
---

Superconductor is one instance per machine, each with its own features and chats. Several of them can share the work.

## This instance

Configure → System → This instance gives the machine a **name** (default: the host's), the **tags** of the wishes it can do (its OS always, plus the ones you add, say `gpu` or `mac`), and how long a holder may be quiet before this instance takes over its wishes (default 120 minutes).

![Configure → System: this instance, remote access](../../../assets/screenshots/configure-system-dark.png)

## One wishlist, several workers

Instances on other machines can work the same wishlists. Each claims a wish on its issue (a comment and the label `sc:by:<name>`) before it starts and says it is alive every 5 minutes; the others leave it alone. A machine quiet for 2 hours has its wishes taken over by another, which starts again from triage. The Wishlist's **Take over** and **Let go** do it by hand, on the desktop and on the phone.

Wishes labelled `sc:on:<tag>` are taken only by an instance with that tag. Triage can find that a wish needs a tag (an iOS app needs `mac`): it labels the issue, and an instance without it lets the wish go to one that has it. [Commissions](../slack/) are shared by the same claims, kept in the Slack thread.

## The radio

The **radio** (the antenna at the bottom of the sidebar) lets instances on the same Tailscale network find each other by a station name you give them. The name is sealed with the OS keychain, never sent and never shown to the window; peers can also be typed in by hand, including an instance's address on an [Ether](../ether/) relay. Radio calls are SPAKE2 + AES-256-GCM end to end.

With the radio on:

- The **instance selector** at the top of the sidebar switches the window to another instance, shown through this one, and the window wears that instance's own look. One handshake per peer at a time.
- [Offstage](../remote-access/) drives every instance on the station from one phone: tap the host's name (host ▾) at the top and pick one. You pair once, with the instance the device is paired with.
