// Ether: remote access through a relay (a Cloudflare Worker each user deploys from ether/) for machines that
// may only make outbound HTTPS connections (a work VPN such as GlobalProtect beside Tailscale). This instance keeps
// one WebSocket to the relay; a phone or another instance reaches it at <relay>/c/<channel>/…, and each request
// arrives over the socket and is passed to the remote server on 127.0.0.1 (core/remote.ts), with a per-process
// secret header (so only this client gets in there) and the caller's real IP (for the per-caller limits).
//
// The relay's side lives in ether/ (ether/worker/protocol.ts). This is our own copy of its spec; the
// test vector in test/ether.test.ts is the same as in ether/test/protocol.test.ts. Change both together.
//
// Channel: base64url(SHA-256("superconductor ether v1\0" ‖ Ed25519 public key (32 raw bytes)))[:26]: only the
//          holder of the private key (kept in the data folder, sealed like the other secrets) can attach to it.
// Attach:  the relay sends {t:"challenge", nonce}; we answer {t:"attach", pub, ts, sig}, sig = Ed25519 over
//          "ether-attach v1" ‖ channel ‖ nonce (32 bytes) ‖ ts (Unix ms, u64 big-endian); then {t:"attached"}.
// Frames:  JSON text frames for control: req {id, method, path, headers, ip}, res {id, status, headers},
//          end {id}, cancel {id}, error {id}; binary frames for bodies: u32 BE id ‖ at most 512 KiB.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, type KeyObject, sign } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { type ClientRequest, type IncomingMessage, request as httpRequest } from "node:http";
import { join } from "node:path";
import type { Secret } from "../../shared/types.ts";
import { type SecretCodec, SecretPending, seal, unseal } from "./config.ts";

export const CHANNEL_PREFIX = "superconductor ether v1\0";
export const ATTACH_PREFIX = "ether-attach v1";
export const CHUNK_MAX = 512 * 1024;
export const PING = '{"t":"ping"}';
/** Set by this client only (a per-process random value): the remote server refuses requests without it. */
export const SECRET_HEADER = "x-ether-secret";
/** The caller's IP as the relay saw it; trusted only together with the secret. */
export const CLIENT_HEADER = "x-ether-client";
/** As the relay's allowlists (a second filter here: nothing else reaches the local server or goes back). */
export const REQUEST_HEADERS = new Set(["accept", "authorization", "cache-control", "content-type", "cookie", "if-none-match", "last-event-id", "x-radio-session", "x-superconductor"]);
export const RESPONSE_HEADERS = new Set([
  "cache-control",
  "content-security-policy",
  "content-type",
  "etag",
  "location",
  "referrer-policy",
  "retry-after",
  "set-cookie",
  "x-content-type-options",
  "x-frame-options",
]);
const PING_MS = 25_000;
/** No word from the relay for this long (not even a pong): the socket is taken for dead. */
const SILENT_MS = 70_000;
const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 30_000, 60_000];

export type EtherState = "connecting" | "live" | "error";
export type EtherStatus = { state: EtherState; error?: string };

/** This instance on the ether: its channel, public key and the signing of its attach. */
export type EtherIdentity = { channel: string; pub: Buffer; sign(msg: Buffer): Buffer };

export function channelOf(pub: Uint8Array): string {
  return createHash("sha256")
    .update(Buffer.concat([Buffer.from(CHANNEL_PREFIX), pub]))
    .digest("base64url")
    .slice(0, 26);
}

export function attachMessage(channel: string, nonce: Uint8Array, ts: number): Buffer {
  const t = Buffer.alloc(8);
  t.writeBigUInt64BE(BigInt(ts));
  return Buffer.concat([Buffer.from(ATTACH_PREFIX), Buffer.from(channel), nonce, t]);
}

export function identityOf(key: KeyObject): EtherIdentity {
  const pub = Buffer.from(createPublicKey(key).export({ format: "jwk" }).x as string, "base64url");
  return { channel: channelOf(pub), pub, sign: (msg) => sign(null, msg, key) };
}

/** Where this instance's key is kept (see loadIdentity). */
export const etherKeyFile = (dataDir: string) => join(dataDir, "ether-key.json");

/**
 * This instance's key (ether-key.json in the data folder: the private key sealed with the OS keychain where there
 * is one), made the first time. A key sealed with another keychain cannot be read: a new one is made, and with it
 * a new channel (the address to share changes).
 */
export async function loadIdentity(dataDir: string, codec: SecretCodec): Promise<EtherIdentity> {
  const file = etherKeyFile(dataDir);
  if (existsSync(file)) {
    try {
      const stored = JSON.parse(readFileSync(file, "utf8")) as { key: Secret };
      return identityOf(createPrivateKey({ key: Buffer.from(unseal(stored.key, codec), "base64"), format: "der", type: "pkcs8" }));
    } catch (e) {
      // Not read from the keychain yet is not unreadable: never replace a key that may be good.
      if (e instanceof SecretPending) throw e;
      // unreadable: a new key below
    }
  }
  const { privateKey } = generateKeyPairSync("ed25519");
  const der = privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
  await codec.prepare?.([der]);
  writeFileSync(file, `${JSON.stringify({ v: 1, key: seal(der, codec) }, null, 2)}\n`, { mode: 0o600 });
  return identityOf(privateKey);
}

const isLoopback = (host: string) => host === "localhost" || host === "127.0.0.1" || host === "[::1]";

/** A relay address: https, or http on this machine (a relay under `wrangler dev`). Null when it is not one. */
export function parseRelayUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.username || u.password || u.search || u.hash) return null;
    if (u.protocol !== "https:" && !(u.protocol === "http:" && isLoopback(u.hostname))) return null;
    return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

/** The address callers use: <relay>/c/<channel>/. */
export function etherUrl(relay: string, channel: string): string {
  return `${relay.replace(/\/+$/, "")}/c/${channel}/`;
}

/** Another instance's ether address as typed ("https://…/c/<channel>/", the slash optional): normalized, or null. */
export function parseEtherAddress(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    const m = /^(.*)\/c\/([A-Za-z0-9_-]{26})\/?$/.exec(u.pathname);
    if (!m || u.search || u.hash || u.username || u.password) return null;
    const relay = parseRelayUrl(`${u.origin}${m[1]}`);
    return relay ? etherUrl(relay, m[2]) : null;
  } catch {
    return null;
  }
}

function filterPairs(raw: string[], allow: Set<string>): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const k = raw[i].toLowerCase();
    if (!k.startsWith("cf-") && allow.has(k)) out.push([k, raw[i + 1]]);
  }
  return out;
}

export type EtherClientOptions = {
  relay: string;
  identity: EtherIdentity;
  /** The local remote server: its port on 127.0.0.1 and the secret it wants. */
  target: { port: number; secret: string };
  /** The state changed (for the window's status). */
  onState?(s: EtherStatus): void;
  /** Tests: the WebSocket class (else Node's global one). */
  WebSocket?: typeof WebSocket;
};

type Exchange = { req: ClientRequest; res?: IncomingMessage };

/** The one outbound socket to the relay, and the requests that come over it. */
export class EtherClient {
  readonly url: string;
  private o: EtherClientOptions;
  private ws?: WebSocket;
  private open = new Map<number, Exchange>();
  private stopped = false;
  private failures = 0;
  private retry?: ReturnType<typeof setTimeout>;
  private ping?: ReturnType<typeof setInterval>;
  private heard = 0;
  private current: EtherStatus = { state: "connecting" };

  constructor(o: EtherClientOptions) {
    this.o = o;
    this.url = etherUrl(o.relay, o.identity.channel);
  }

  get status(): EtherStatus {
    return this.current;
  }
  private set(s: EtherStatus): void {
    this.current = s;
    this.o.onState?.(s);
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    this.drop();
  }

  /** Closes the socket and every request in flight over it. */
  private drop(): void {
    if (this.ping) clearInterval(this.ping);
    this.ping = undefined;
    const ws = this.ws;
    this.ws = undefined;
    if (ws) {
      ws.onclose = null;
      ws.onmessage = null;
      ws.onerror = null;
      try {
        ws.close();
      } catch {
        // already closed
      }
    }
    for (const x of this.open.values()) {
      x.req.destroy();
      x.res?.destroy();
    }
    this.open.clear();
  }

  private connect(): void {
    if (this.stopped) return;
    const WS = this.o.WebSocket ?? globalThis.WebSocket;
    if (!WS) return this.set({ state: "error", error: "This build has no WebSocket client." });
    this.set({ state: "connecting", ...(this.current.error ? { error: this.current.error } : {}) });
    const url = `${this.o.relay.replace(/^http/, "ws")}/c/${this.o.identity.channel}/~attach`;
    let ws: WebSocket;
    try {
      ws = new WS(url);
    } catch (e) {
      return this.lost(`Cannot reach the relay: ${(e as Error).message}`);
    }
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    this.heard = Date.now();
    ws.onmessage = (e) => {
      this.heard = Date.now();
      if (typeof e.data === "string") this.control(e.data);
      else this.chunk(Buffer.from(e.data as ArrayBuffer));
    };
    ws.onclose = (e) => this.lost(e.code === 4001 ? "Another connection with this instance's key replaced this one." : this.current.state === "live" ? "The relay closed the connection." : this.current.error ?? "The relay is unreachable.");
    ws.onerror = () => {
      // onclose follows
    };
    this.ping = setInterval(() => {
      if (Date.now() - this.heard > SILENT_MS) return this.lost("The relay stopped answering.");
      this.send(PING);
    }, PING_MS);
  }

  /** The socket is gone: requests over it end, and a new one is tried after a wait that grows. */
  private lost(why: string): void {
    this.drop();
    if (this.stopped) return;
    this.set({ state: "error", error: why });
    const wait = BACKOFF_MS[Math.min(this.failures, BACKOFF_MS.length - 1)];
    this.failures++;
    this.retry = setTimeout(() => this.connect(), wait);
  }

  private send(frame: string | Buffer): void {
    try {
      this.ws?.send(frame as string | Uint8Array<ArrayBuffer>);
    } catch {
      // closed: onclose handles it
    }
  }
  private sendJson(frame: Record<string, unknown>): void {
    this.send(JSON.stringify(frame));
  }

  private control(text: string): void {
    let f: { t?: unknown; id?: unknown; nonce?: unknown; reason?: unknown; method?: unknown; path?: unknown; headers?: unknown; ip?: unknown };
    try {
      f = JSON.parse(text) as typeof f;
    } catch {
      return;
    }
    const id = typeof f.id === "number" ? f.id : -1;
    switch (f.t) {
      case "challenge": {
        const nonce = Buffer.from(String(f.nonce ?? ""), "base64url");
        const ts = Date.now();
        const sig = this.o.identity.sign(attachMessage(this.o.identity.channel, nonce, ts));
        return this.sendJson({ t: "attach", pub: this.o.identity.pub.toString("base64url"), ts, sig: sig.toString("base64url") });
      }
      case "attached":
        this.failures = 0;
        return this.set({ state: "live" });
      case "refused":
        this.current = { state: "error", error: f.reason === "stale" ? "The relay refused: this machine's clock is off by more than a minute." : `The relay refused this instance's key (${String(f.reason)}).` };
        return;
      case "pong":
        return;
      case "req":
        return this.request(id, String(f.method ?? "GET"), String(f.path ?? "/"), Array.isArray(f.headers) ? (f.headers as unknown[]) : [], String(f.ip ?? "unknown"));
      case "end":
        return void this.open.get(id)?.req.end();
      case "cancel": {
        const x = this.open.get(id);
        this.open.delete(id);
        x?.req.destroy();
        x?.res?.destroy();
        return;
      }
    }
  }

  private chunk(buf: Buffer): void {
    if (buf.length < 4) return;
    const x = this.open.get(buf.readUInt32BE(0));
    if (x && !x.req.writableEnded) x.req.write(buf.subarray(4));
  }

  /** A caller's request, passed to the local server; its answer streams back as it comes. */
  private request(id: number, method: string, path: string, rawHeaders: unknown[], ip: string): void {
    if (id < 0 || !path.startsWith("/")) return;
    const headers: Record<string, string | string[]> = {};
    for (const h of rawHeaders) {
      if (!Array.isArray(h) || typeof h[0] !== "string" || typeof h[1] !== "string") continue;
      const k = h[0].toLowerCase();
      if (REQUEST_HEADERS.has(k)) headers[k] = h[1];
    }
    headers[SECRET_HEADER] = this.o.target.secret;
    headers[CLIENT_HEADER] = ip.slice(0, 64);
    const req = httpRequest({ host: "127.0.0.1", port: this.o.target.port, method, path, headers });
    const x: Exchange = { req };
    this.open.set(id, x);
    req.on("response", (res) => {
      if (!this.open.has(id)) return void res.destroy();
      x.res = res;
      this.sendJson({ t: "res", id, status: res.statusCode ?? 502, headers: filterPairs(res.rawHeaders, RESPONSE_HEADERS) });
      res.on("data", (data: Buffer) => {
        if (!this.open.has(id)) return;
        for (let at = 0; at < data.length; at += CHUNK_MAX) {
          const part = data.subarray(at, at + CHUNK_MAX);
          const frame = Buffer.alloc(4 + part.length);
          frame.writeUInt32BE(id, 0);
          part.copy(frame, 4);
          this.send(frame);
        }
      });
      res.on("end", () => {
        if (this.open.delete(id)) this.sendJson({ t: "end", id });
      });
      res.on("error", () => {
        if (this.open.delete(id)) this.sendJson({ t: "error", id });
      });
    });
    req.on("error", () => {
      if (this.open.delete(id)) this.sendJson({ t: "error", id });
    });
  }
}
