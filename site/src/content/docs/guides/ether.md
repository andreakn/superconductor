---
title: "Ether: your own relay"
description: A small Cloudflare Worker that lets a Superconductor behind a VPN be reached by your phone or another instance.
---

**Ether** is a small Cloudflare Worker, in the repo's `ether/` folder, that lets a Superconductor instance be reached by a phone or another instance's radio when the machine it runs on may only make **outbound** HTTPS connections, for example beside a work VPN such as GlobalProtect, where Tailscale cannot run. It is the third remote-access medium, beside Tailscale and the local network.

There is no shared public relay: deploy your own. It takes a few minutes on Cloudflare's free plan.

```
phone / other instance ──HTTPS──▶ Worker ──▶ Durable Object "Channel" (one per channel)
                                                   ▲  one WebSocket, opened by the instance
                                                   └── Superconductor ──▶ 127.0.0.1 remote server
```

## Deploy

You need a Cloudflare account; the free plan is enough (Durable Objects with SQLite storage are included).

```sh
cd ether
npm ci
npx wrangler login
npx wrangler deploy
```

`wrangler deploy` prints the relay's address, `https://ether.<your-subdomain>.workers.dev`. To use a domain of your own instead, uncomment `routes` in `wrangler.jsonc` with a hostname in a zone on your account and deploy again.

To deploy from CI instead, run `npx wrangler deploy` in `ether/` with a `CLOUDFLARE_API_TOKEN` (the *Edit Cloudflare Workers* template) and `CLOUDFLARE_ACCOUNT_ID` in its environment.

## Point Superconductor at it

In each Superconductor that should be reachable through it: Configure → System → Remote access, **Listen on** Ether, **Relay** your address (saved as `remote.etherUrl` in `superconductor.local.json`). The instance's own address on the relay (`<relay>/c/<channel>/`) is shown there once it is attached; pair a phone with it as with the other media. An instance's radio can call another one by that address too.

## How it works

- The instance opens one WebSocket to the Worker and proves it holds the channel's Ed25519 key (a challenge signed with a timestamp). Nothing is stored: only the holder of the private key can serve a channel, and nobody can claim it first. The key pair stays in the instance's data folder.
- Requests to `/c/<channel>/…` are relayed to the instance; responses stream, so the page's live updates work through the relay. Everything else, including unknown and offline channels, gets the same bare 404. There is no index page and nothing to list.
- Limits: 120 requests a minute and 10 open at once per caller IP and channel, 64 MiB bodies, a 30 s response head.

## Security trade-offs

- **The relay cannot read the radio.** Radio calls are SPAKE2 + AES-256-GCM end to end; the relay sees ciphertext and sizes only.
- **The relay can read the phone page.** It is TLS from the phone to Cloudflare's edge and plain inside the Worker, as for any site behind Cloudflare. The page still needs pairing, its cookie is HttpOnly, SameSite=Strict, Secure and scoped to the channel, changes need a custom header, and the page has a strict CSP.
- **Nothing is logged.** The Worker never logs what passes through it; invocation logs are off because a URL holds a channel, and a channel is the capability to reach an instance. Errors are still logged.
- **The instance only trusts its own relay client.** On Ether, Superconductor listens on 127.0.0.1 and refuses any request without its client's per-process secret.
- **Timing is not uniform.** Someone who already has a channel can tell whether it is online. Without the channel there is nothing to probe.

The full protocol is in `ether/README.md` in the repo.
