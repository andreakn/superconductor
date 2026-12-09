# ether — a relay for Superconductor

ether is a small Cloudflare Worker that lets a Superconductor instance be reached (by a phone, or by another
instance's radio) when the machine it runs on may only make **outbound** HTTPS connections, for example beside a
work VPN such as GlobalProtect, where Tailscale cannot run. It is the third remote-access medium in Superconductor
(Configure → System → Remote access → Ether), beside Tailscale and the local network. The instance's side is
`src/main/core/ether.ts`.

There is no shared public relay: deploy your own (below, a few minutes on Cloudflare's free plan) and point your
instances at it.

```
phone / other instance ──HTTPS──▶ Worker ──▶ Durable Object "Channel" (one per channel)
                                                   ▲  one WebSocket, opened by the instance
                                                   └── Superconductor (EtherClient) ──▶ 127.0.0.1 remote server
```

## Addresses

- `GET /c/<channel>/~attach` with `Upgrade: websocket`: the instance's socket.
- `/c/<channel>/<anything>`: relayed to the instance as `/<anything>` (the page is `/c/<channel>/`, its API
  `/c/<channel>/api/…`, the radio `/c/<channel>/api/radio/…`).
- **Everything else gets the same bare 404**: `/`, malformed paths, unknown channels and offline channels.
  There is no index page and nothing to list.

## Protocol

All of it is in `worker/protocol.ts`. The app keeps its own copy in `src/main/core/ether.ts`, and both sides
check the same test vector (`ether/test/protocol.test.ts` and `test/ether.test.ts`). Change both together.

**Channel.** `base64url(SHA-256("superconductor ether v1\0" ‖ Ed25519 public key, 32 raw bytes))`, first 26
characters (156 bits). The instance's key pair stays in its data folder.

**Attach.** The Durable Object sends `{t:"challenge", nonce}` (32 random bytes, base64url). The instance
answers `{t:"attach", pub, ts, sig}`, where `sig` is Ed25519 over
`"ether-attach v1" ‖ channel ‖ nonce ‖ ts` (`ts` = Unix milliseconds as u64 big-endian). The DO checks that
`ts` is within ±60 s, that the hash of `pub` is the channel, and the signature (WebCrypto Ed25519). It then
answers `{t:"attached", channel}`, or `{t:"refused", reason}` and closes. Nothing is stored: only the holder of
the private key can serve a channel, and nobody can claim it first. A newer valid attach replaces the old socket
(close code 4001). A socket that does not attach within 10 s is closed.

**Requests.** JSON text frames carry control, and binary frames carry bodies (`u32 BE request id ‖ ≤ 512 KiB`):

| Direction | Frame |
| --- | --- |
| DO → instance | `req {id, method, path, headers, ip}`, body chunks, `end {id}`; `cancel {id}` when the caller hangs up |
| instance → DO | `res {id, status, headers}`, body chunks, `end {id}`; `error {id}` when it cannot answer |

Responses stream: the page's Server-Sent Events (`api/stream`) work through the relay. The response head must
arrive within 30 s (else 504). Once the head is there the body may run as long as the caller stays. The
instance sends `{"t":"ping"}` every 25 s; the runtime answers `{"t":"pong"}` without waking the DO.

## Limits

| What | Limit |
| --- | --- |
| Requests per caller IP and channel | 120 a minute, 10 open at once (429) |
| Request body | 64 MiB (Superconductor's `RADIO_CALL_MAX`; 413) |
| Body chunk | 512 KiB |
| Response head | 30 s (504) |
| Attach clock skew | ±60 s |

Headers pass an allowlist in each direction. Request: `accept`, `authorization`, `cache-control`,
`content-type`, `cookie`, `if-none-match`, `last-event-id`, `x-radio-session`, `x-superconductor`. Response:
`cache-control`, `content-security-policy`, `content-type`, `etag`, `location`, `referrer-policy`,
`retry-after`, `set-cookie`, `x-content-type-options`, `x-frame-options`. Every `cf-*` header is dropped. The
caller's `CF-Connecting-IP` travels in the `req` frame, so the instance's own per-caller limits (wrong pairing
codes, the radio's failed handshakes) count real callers, not the relay.

## Security trade-offs

- **The relay cannot read the radio.** Radio calls are SPAKE2 + AES-256-GCM end to end (Superconductor's
  `core/radio.ts`). The relay sees ciphertext and sizes only.
- **The relay can read the phone page.** It is TLS from the phone to Cloudflare's edge and plain inside the
  Worker, as for any site behind Cloudflare. This trade-off is accepted. The page still needs pairing (a
  one-time 6-digit code, 5 tries), and its cookie is HttpOnly, SameSite=Strict, `Secure` and
  `Path=/c/<channel>/`. Changes need a custom header, and the page has a strict CSP.
- **Nothing is logged.** The Worker never logs what passes through it. Invocation logs are off in
  `wrangler.jsonc`, because a URL holds a channel, and a channel is the capability to reach an instance.
  Errors are still logged.
- **The instance only trusts its own relay client.** On ether, Superconductor listens on 127.0.0.1 and
  refuses any request without its client's per-process secret, so a local process cannot go around the relay's
  caller IPs.
- **Timing is not uniform.** An attached channel answers after a round trip to the instance, so someone who
  already has a channel can tell whether it is online. Without the channel there is nothing to probe.

## Deploy your own

You need a Cloudflare account (the free plan is enough: Durable Objects with SQLite storage are included).

```sh
cd ether
npm ci
npx wrangler login
npx wrangler deploy
```

`wrangler deploy` prints the relay's address, `https://ether.<your-subdomain>.workers.dev`. To use a domain of
your own instead, uncomment `routes` in `wrangler.jsonc` with a hostname in a zone on your account and deploy
again.

Then, in each Superconductor that should be reachable through it: Configure → System → Remote access, *Listen on*
Ether, *Relay* your address (it is saved as `remote.etherUrl` in `superconductor.local.json`). The instance's own
address on the relay (`<relay>/c/<channel>/`) is shown there once it is attached; pair a phone with it as with
the other media. An instance's radio can call another one by that address too.

To deploy from CI instead, run `npx wrangler deploy` in `ether/` with a `CLOUDFLARE_API_TOKEN` (the *Edit
Cloudflare Workers* template) and `CLOUDFLARE_ACCOUNT_ID` in its environment.

## Develop and test

```sh
npm ci
npm run build   # tsc --noEmit
npm test        # vitest in the Workers runtime (@cloudflare/vitest-pool-workers)
npx wrangler dev --port 45510   # then set Superconductor's relay to http://127.0.0.1:45510
```

The repo's CI builds and tests `ether/` beside the app.
