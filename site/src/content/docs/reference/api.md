---
title: HTTP API and CLI
description: Drive a running Superconductor from a script, another machine or your own agent session, over Offstage's API.
---

[Offstage](../../guides/remote-access/) is the web server a running Superconductor serves for remote access. Its API
is open to scripts and agents too. A script pairs as a device, as a phone does, and can then do what Offstage can:
read what runs, start features, add wishes, talk to chats.

The full reference, with every route, request and answer, is
[docs/api.md](https://github.com/andreakn/superconductor/blob/main/docs/api.md) in the repo.

## Pair and authenticate

1. Turn on remote access (Configure → System → Remote access: Tailscale, local network or [Ether](../../guides/ether/)).
2. **Pair a device** shows a 6-digit code (5 minutes, 5 tries).
3. `POST /api/pair` with `{"code": "123456", "name": "build box"}`: the device's token comes back in `Set-Cookie`.
4. Send it as `Authorization: Bearer <token>` on every request. Every non-GET request also needs the header `x-superconductor: 1`.

A paired device is listed in the same panel, with **Revoke**.

## What it offers

- `GET /api/overview`: the features (status, PRs) and their chats (running, waiting).
- `GET /api/state`: one hall's whole state, as Offstage's phone layout reads it.
- `POST /api/invoke` with `{"channel", "args"}`: the desktop's own channels, the ones on the remote allow-list only
  (`feature:create`, `chat:create`, `chat:send`, `chat:events`, `wishes:create`, `docs:get`…). Terminals, settings and
  anything that opens things on the machine stay local.
- `POST /api/wishes`: add a wish. `/api/wishes/*` and `/api/wish/*` cover the wishlist and the wishes waiting for you.
- `GET /api/events` (long poll) and `GET /api/stream` (server-sent events): what changed.
- `/api/chats/<id>` (read, send, stop, answer) and `/api/todos` (your Todo list).

## The `sc` CLI

`scripts/sc.mjs` in the repo is a client for this API, in one file: plain Node, no dependencies, on macOS,
Windows and Linux.

```sh
node scripts/sc.mjs pair http://100.64.0.1:7744/ 123456 --name "claude on laptop"
node scripts/sc.mjs status
node scripts/sc.mjs feature new "Dark mode" --repo app --size sketch --text "Add a dark theme"
node scripts/sc.mjs wish add app "Faster builds" --body "CI takes 20 minutes."
node scripts/sc.mjs chat send rap-god "Rebase on main and run the tests"
node scripts/sc.mjs invoke chat:events '["c-1234"]'
```

`pair` keeps the address and token in `~/.config/superconductor/sc.json`. `SC_URL` and `SC_TOKEN` override it, for a
CI job or a sandbox. `chat send` takes a chat's id, or a feature's name or id for its central chat.

This is how your own Claude Code or Copilot session, outside the app, can drive Superconductor: give it the CLI and a
pairing code. Whoever holds the token can drive your agents, so keep it secret and revoke the device when you are
done.
