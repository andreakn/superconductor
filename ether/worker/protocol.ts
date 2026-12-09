// The ether wire protocol, shared by the Worker, the Durable Object and the tests.
// Superconductor (src/main/core/ether.ts in its own repo) keeps its own copy of this spec, checked by the
// same test vector (test/protocol.test.ts here, test/ether.test.ts there). Change both together.
//
// Channel: base64url(SHA-256("superconductor ether v1\0" ‖ Ed25519 public key (32 raw bytes)))[:26]
// Attach:  the DO sends {t:"challenge", nonce} (32 random bytes, base64url); the instance answers
//          {t:"attach", pub, ts, sig} where sig = Ed25519(ATTACH_PREFIX ‖ channel ‖ nonce ‖ ts as u64 BE),
//          ts in Unix milliseconds, accepted within ±60 s.
// Frames:  JSON text frames carry control ({t:"req"|"res"|"end"|"cancel"|"error", id, …}); binary frames
//          carry body bytes: u32 BE request id ‖ up to CHUNK_MAX bytes.

export const CHANNEL_PREFIX = "superconductor ether v1\0";
export const ATTACH_PREFIX = "ether-attach v1";
export const CHANNEL_LENGTH = 26;
/** `/c/<channel>/<rest>`: the only shape the Worker answers anything but the uniform 404 to. */
export const PATH = /^\/c\/([A-Za-z0-9_-]{26})(\/.*)$/;
export const ATTACH_PATH = "/~attach";

/** A body chunk at most (either direction). */
export const CHUNK_MAX = 512 * 1024;
/** A request body at most: Superconductor's RADIO_CALL_MAX. */
export const BODY_MAX = 64 * 1024 * 1024;
/** How long the instance has to start answering (the response head) once the request is sent. */
export const HEAD_TIMEOUT_MS = 30_000;
/** How far the attach timestamp may be from the relay's clock. */
export const ATTACH_SKEW_MS = 60_000;
/** A socket that has not attached by then is closed. */
export const ATTACH_WAIT_MS = 10_000;
/** Per caller IP and channel: requests per minute, and requests open at once. */
export const RATE_PER_MINUTE = 120;
export const CONCURRENT_MAX = 10;
/** The keepalive: answered by the runtime without waking the Durable Object. */
export const PING = '{"t":"ping"}';
export const PONG = '{"t":"pong"}';

/** Request headers passed to the instance (everything else, every cf-* header included, is dropped). */
export const REQUEST_HEADERS = new Set([
  "accept",
  "authorization",
  "cache-control",
  "content-type",
  "cookie",
  "if-none-match",
  "last-event-id",
  "x-radio-session",
  "x-superconductor",
]);
/** Response headers passed back to the caller. */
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

export type Headers2 = [string, string][];
export type RelayFrame =
  | { t: "challenge"; nonce: string }
  | { t: "attached"; channel: string }
  | { t: "refused"; reason: string }
  | { t: "req"; id: number; method: string; path: string; headers: Headers2; ip: string }
  | { t: "end"; id: number }
  | { t: "cancel"; id: number };
export type InstanceFrame =
  | { t: "attach"; pub: string; ts: number; sig: string }
  | { t: "res"; id: number; status: number; headers: Headers2 }
  | { t: "end"; id: number }
  | { t: "error"; id: number };

/** Header pairs kept by an allowlist, names lower-cased; cf-* never passes. */
export function filterHeaders(pairs: Iterable<[string, string]>, allow: Set<string>): Headers2 {
  const out: Headers2 = [];
  for (const [k, v] of pairs) {
    const name = k.toLowerCase();
    if (name.startsWith("cf-") || !allow.has(name)) continue;
    out.push([name, v]);
  }
  return out;
}

export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function fromB64url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

const utf8 = (s: string) => new TextEncoder().encode(s);
function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The channel a public key serves: only the holder of its private key can attach to it. */
export async function channelOf(pub: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", concat(utf8(CHANNEL_PREFIX), pub)));
  return b64url(digest).slice(0, CHANNEL_LENGTH);
}

/** What the instance signs to attach. */
export function attachMessage(channel: string, nonce: Uint8Array, ts: number): Uint8Array {
  const t = new Uint8Array(8);
  new DataView(t.buffer).setBigUint64(0, BigInt(ts));
  return concat(utf8(ATTACH_PREFIX), utf8(channel), nonce, t);
}

/** Why an attach is refused, or null when it is good. */
export async function checkAttach(channel: string, nonce: Uint8Array, f: { pub?: unknown; ts?: unknown; sig?: unknown }, now: number): Promise<string | null> {
  const pub = typeof f.pub === "string" ? fromB64url(f.pub) : null;
  const sig = typeof f.sig === "string" ? fromB64url(f.sig) : null;
  if (!pub || pub.length !== 32 || !sig || sig.length !== 64 || typeof f.ts !== "number" || !Number.isSafeInteger(f.ts) || f.ts < 0) return "malformed";
  if ((await channelOf(pub)) !== channel) return "channel";
  if (Math.abs(now - f.ts) > ATTACH_SKEW_MS) return "stale";
  try {
    const key = await crypto.subtle.importKey("raw", pub, { name: "Ed25519" }, false, ["verify"]);
    return (await crypto.subtle.verify({ name: "Ed25519" }, key, sig, attachMessage(channel, nonce, f.ts))) ? null : "signature";
  } catch {
    return "signature";
  }
}

/** A binary body frame: the request id, then the bytes. */
export function encodeChunk(id: number, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + data.length);
  new DataView(out.buffer).setUint32(0, id);
  out.set(data, 4);
  return out;
}
export function decodeChunk(buf: ArrayBuffer | Uint8Array): { id: number; data: Uint8Array } | null {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (b.length < 4) return null;
  return { id: new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(0), data: b.subarray(4) };
}

/** The one answer for anything that is not a live channel: root, malformed paths, unknown and offline channels. */
export function notFound(): Response {
  return new Response("Not found\n", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
