// Radio station, the protocol: two Superconductors that know the same station name prove it to each
// other and get a session key; anyone else learns nothing, not even whether the other side has a station.
//
// SPAKE2 (RFC 9382's construction) on P-256 with SHA-256, written here on @noble/curves (audited; no
// maintained, audited SPAKE2 package existed for Node, so the protocol code itself is ours, see
// docs/DECISIONS.md 246). M and N are RFC 9382's P-256 points (checked against pake-js's copies).
// The name becomes two scalars through scrypt. SPAKE2 itself already makes a recorded handshake
// useless for guessing names offline; scrypt is a second layer, should the scalars ever leak.
// Both sides send a point, then a MAC over the
// other's point with a key only the right name yields (mutual key confirmation); then an
// AES-256-GCM channel, one key per direction, with sequence numbers against replay.
//
// Each handshake is one guess: a wrong name fails at the confirmation, and failed confirmations are
// rate-limited per caller with backoff (FailureLimiter). A probe (hello) answers the same way with or
// without a station, so it reveals nothing about the station or whether one is set.
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { p256 } from "@noble/curves/nist.js";
import { normalizeStation } from "../../shared/radio.ts";

const P = p256.Point;
const Fn = P.Fn;
const G = P.BASE;
// RFC 9382, P-256: the two fixed points (compressed).
const M = P.fromHex("02886e2f97ace46e55ba9dd7242579f2993b64e16ef3dcab95afd497333d8fa12f");
const N = P.fromHex("03d8bbd6c639c62937b04d997f38c3770719c629d7014d49a24b4f98baa1292b49");
type Point = typeof G;

const SALT = "superconductor radio station v1";
const ID_CALLER = Buffer.from("superconductor radio: the one who calls");
const ID_ANSWERER = Buffer.from("superconductor radio: the one who answers");
const IDLE_MS = 30 * 60_000;
const PENDING_MS = 60_000;
const MAX_PENDING = 256;
const MAX_CHANNELS = 64;
const LOG_MAX = 30;

/** What a name becomes: the password scalars w0 and w1 (both sides compute the same ones). */
export type Scalars = { w0: bigint; w1: bigint };
const scalarsMemo = new Map<string, Scalars>();
const SCALARS_KEPT = 4;

/** scrypt on the normalized name: two scalars from 80 bytes. Memoized for the last few names used (scrypt is slow). */
export function stationScalars(station: string): Scalars {
  const name = normalizeStation(station);
  const hit = scalarsMemo.get(name);
  if (hit) return hit;
  const out = scryptSync(name, SALT, 80, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  const s = { w0: Fn.create(BigInt(`0x${out.subarray(0, 40).toString("hex")}`)), w1: Fn.create(BigInt(`0x${out.subarray(40).toString("hex")}`)) };
  scalarsMemo.set(name, s);
  if (scalarsMemo.size > SCALARS_KEPT) scalarsMemo.delete(scalarsMemo.keys().next().value as string);
  return s;
}

const randomScalar = (): bigint => {
  for (;;) {
    const s = Fn.create(BigInt(`0x${randomBytes(40).toString("hex")}`));
    if (s !== 0n) return s;
  }
};

/** A byte string with its 8-byte little-endian length in front (the transcript's framing). */
const framed = (b: Uint8Array): Buffer => {
  const len = Buffer.alloc(8);
  len.writeBigUInt64LE(BigInt(b.length));
  return Buffer.concat([len, b]);
};
const scalarBytes = (s: bigint): Buffer => Buffer.from(Fn.toBytes(s));
const mac = (key: Uint8Array, msg: Uint8Array): Buffer => createHmac("sha256", key).update(msg).digest();
const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");

/** The keys of one handshake, from the transcript TT (RFC 9382 §3): Ka||Ke = Hash(TT), then KcA||KcB. */
function handshakeKeys(X: Point, Y: Point, Z: Point, V: Point, w0: bigint): { KcCaller: Buffer; KcAnswerer: Buffer; Ke: Buffer } {
  const TT = Buffer.concat([
    framed(ID_CALLER),
    framed(ID_ANSWERER),
    framed(M.toBytes(true)),
    framed(N.toBytes(true)),
    framed(X.toBytes(true)),
    framed(Y.toBytes(true)),
    framed(Z.toBytes(true)),
    framed(V.toBytes(true)),
    framed(scalarBytes(w0)),
  ]);
  const K = createHash("sha256").update(TT).digest();
  const Ka = K.subarray(0, 16);
  const Ke = Buffer.from(K.subarray(16));
  const kc = Buffer.from(hkdfSync("sha256", Ka, Buffer.alloc(0), Buffer.alloc(0), 64));
  return { KcCaller: kc.subarray(0, 32), KcAnswerer: kc.subarray(32), Ke };
}

export type ChannelKeys = { toAnswerer: Buffer; toCaller: Buffer };
/** The channel keys from Ke: one per direction (the caller's requests, the answerer's responses). */
function channelKeys(Ke: Buffer): ChannelKeys {
  const k = (info: string) => Buffer.from(hkdfSync("sha256", Ke, Buffer.alloc(0), info, 32));
  return { toAnswerer: k("radio caller to answerer"), toCaller: k("radio answerer to caller") };
}

/** A point from hex, or null when it is not a valid, non-zero point of the curve. */
function pointFrom(h: string): Point | null {
  if (!/^[0-9a-f]{66}$/i.test(h)) return null;
  try {
    const p = P.fromBytes(Buffer.from(h, "hex"));
    return p.is0() ? null : p;
  } catch {
    return null;
  }
}
const isMac = (h: string): boolean => /^[0-9a-f]{64}$/i.test(h);

/** The caller's side of one handshake: send `xHex`, then `finish` with the answerer's point. */
export class Caller {
  private x: bigint;
  private X: Point;
  private w: Scalars;
  constructor(station: string) {
    this.w = stationScalars(station);
    this.x = randomScalar();
    this.X = G.multiply(this.x).add(M.multiply(this.w.w0));
  }
  get xHex(): string {
    return hex(this.X.toBytes(true));
  }
  /** Given the answerer's point: the caller's confirmation (to send), a check for the answerer's, and the channel keys; null if Y is not a point. */
  finish(yHex: string): { mac: string; checkAnswer(macHex: string): boolean; channel: ChannelKeys } | null {
    const Y = pointFrom(yHex);
    if (!Y) return null;
    const { w0, w1 } = this.w;
    const yPart = Y.subtract(N.multiply(w0));
    const Z = yPart.multiply(this.x);
    const V = yPart.multiply(w1);
    if (Z.is0() || V.is0()) return null;
    const keys = handshakeKeys(this.X, Y, Z, V, w0);
    const expected = mac(keys.KcAnswerer, this.X.toBytes(true));
    return {
      mac: hex(mac(keys.KcCaller, Y.toBytes(true))),
      checkAnswer: (macHex) => isMac(macHex) && timingSafeEqual(Buffer.from(macHex, "hex"), expected),
      channel: channelKeys(keys.Ke),
    };
  }
}

/** The answerer's side of one handshake: its own point, and the way to confirm the caller's MAC. */
export function answer(
  station: string | undefined,
  X: Point,
): { Y: Point; confirm(macHex: string): { mac: string; channel: ChannelKeys } | null } {
  const y = randomScalar();
  // Without a station: a random-looking point and keys no caller can match (the same answer as a wrong name).
  if (!station) return { Y: G.multiply(y), confirm: () => null };
  const { w0, w1 } = stationScalars(station);
  const Y = G.multiply(y).add(N.multiply(w0));
  const Z = X.subtract(M.multiply(w0)).multiply(y);
  const V = G.multiply(w1).multiply(y);
  const keys = Z.is0() || V.is0() ? null : handshakeKeys(X, Y, Z, V, w0);
  return {
    Y,
    confirm(macHex: string) {
      if (!keys || !isMac(macHex)) return null;
      if (!timingSafeEqual(Buffer.from(macHex, "hex"), mac(keys.KcCaller, Y.toBytes(true)))) return null;
      return { mac: hex(mac(keys.KcAnswerer, X.toBytes(true))), channel: channelKeys(keys.Ke) };
    },
  };
}

/** AES-256-GCM: the AAD names the direction, the session and the sequence number. */
function sealMsg(key: Buffer, aad: string, plain: Buffer): { iv: string; data: string } {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(aad));
  const data = Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
  return { iv: iv.toString("base64url"), data: data.toString("base64url") };
}
function openMsg(key: Buffer, aad: string, iv: string, data: string): Buffer | null {
  try {
    const raw = Buffer.from(data, "base64url");
    if (raw.length < 16) return null;
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(raw.subarray(raw.length - 16));
    return Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]);
  } catch {
    return null;
  }
}

/** Failed handshakes per caller: three free, then a wait that doubles (5 s … 30 min), forgotten after an hour. */
export const FREE_FAILURES = 3;
const BASE_WAIT_MS = 5_000;
const MAX_WAIT_MS = 30 * 60_000;
const FORGET_MS = 60 * 60_000;
export class FailureLimiter {
  private peers = new Map<string, { fails: number; last: number; until: number }>();
  private now: () => number;
  constructor(now: () => number = Date.now) {
    this.now = now;
  }
  /** Milliseconds until this caller may try again (0: now). */
  retryIn(peer: string): number {
    const p = this.peers.get(peer);
    if (!p) return 0;
    if (this.now() - p.last > FORGET_MS) {
      this.peers.delete(peer);
      return 0;
    }
    return Math.max(0, p.until - this.now());
  }
  /** Counts a failed attempt; returns the wait it now earns (0 for the free ones). */
  fail(peer: string): number {
    const t = this.now();
    const p = this.peers.get(peer);
    const fails = !p || t - p.last > FORGET_MS ? 1 : p.fails + 1;
    const wait = fails <= FREE_FAILURES ? 0 : Math.min(MAX_WAIT_MS, BASE_WAIT_MS * 2 ** (fails - FREE_FAILURES - 1));
    this.peers.set(peer, { fails, last: t, until: t + wait });
    return wait;
  }
  ok(peer: string): void {
    this.peers.delete(peer);
  }
}

/**
 * An open channel on the answerer's side. Requests may overlap, so they can arrive out of order: a sequence
 * number is accepted once, anywhere in a window of the last REPLAY_WINDOW numbers (a replay is refused).
 */
const REPLAY_WINDOW = 64;
/** A caller that followed events or called a channel within this long is "viewing" this instance (heartbeats do not count). */
const VIEWING_MS = 60_000;
export class Channel {
  /** The caller's address, and its own name for itself once it said it (the "iam" request, over the channel). */
  readonly peer: string;
  label?: string;
  readonly opened: number;
  lastSeen: number;
  /** When it last followed events or called a channel (what a window viewing this instance does). */
  lastViewed = 0;
  private highest = 0;
  private seen = new Set<number>();
  private expires: number;
  private keys: ChannelKeys;
  private sid: string;
  private now: () => number;
  constructor(keys: ChannelKeys, sid: string, now: () => number, peer = "") {
    this.keys = keys;
    this.sid = sid;
    this.now = now;
    this.peer = peer;
    this.opened = this.lastSeen = now();
    this.expires = this.opened + IDLE_MS;
  }
  /** The plaintext of a request with sequence number `seq`, or null (bad tag, a replay, or too old). */
  open(seq: number, iv: string, data: string): Buffer | null {
    if (!Number.isSafeInteger(seq) || seq < 1 || seq <= this.highest - REPLAY_WINDOW || this.seen.has(seq)) return null;
    const plain = openMsg(this.keys.toAnswerer, `req:${this.sid}:${seq}`, iv, data);
    if (plain) {
      this.seen.add(seq);
      this.highest = Math.max(this.highest, seq);
      for (const s of this.seen) if (s <= this.highest - REPLAY_WINDOW) this.seen.delete(s);
      this.lastSeen = this.now();
      this.expires = this.lastSeen + IDLE_MS;
    }
    return plain;
  }
  seal(seq: number, plain: Buffer): { iv: string; data: string } {
    return sealMsg(this.keys.toCaller, `res:${this.sid}:${seq}`, plain);
  }
  /** It followed events or called a channel just now. */
  viewed(): void {
    this.lastViewed = this.now();
  }
  get live(): boolean {
    return this.now() < this.expires;
  }
}

/** Failed attempts, one entry per caller: how many, since when, the latest and why. */
export type RadioFailure = { peer: string; count: number; first: string; last: string; reason: string };
/** A peer on the station with an open channel to this instance, and whether it is viewing (driving) it now. */
export type RadioConnection = { peer: string; label?: string; since: string; lastSeen: string; viewing: boolean };
export type GateReply<T> = { ok: true; value: T } | { ok: false; status: number; error: string; retryMs?: number };

const MAX_PENDING_PER_PEER = 4;
const MAX_CHANNELS_PER_PEER = 4;

/** The answerer's state: pending handshakes (one per probe), open channels, the failure limiter and its log. */
export class RadioGate {
  readonly limiter: FailureLimiter;
  private pending = new Map<string, { peer: string; confirm: (macHex: string) => { mac: string; channel: ChannelKeys } | null; expires: number }>();
  private channels = new Map<string, Channel>();
  private log = new Map<string, RadioFailure>();
  private station: () => string | undefined;
  private now: () => number;
  constructor(station: () => string | undefined, now: () => number = Date.now) {
    this.station = station;
    this.now = now;
    this.limiter = new FailureLimiter(now);
  }

  /** A wrong guess (or a malformed probe): counted against the caller, and shown, one entry per caller. */
  private failed(peer: string, reason: string, status: number, error: string): GateReply<never> {
    const wait = this.limiter.fail(peer);
    const at = new Date(this.now()).toISOString();
    const was = this.log.get(peer);
    this.log.delete(peer);
    this.log.set(peer, { peer, count: (was?.count ?? 0) + 1, first: was?.first ?? at, last: at, reason });
    if (this.log.size > LOG_MAX) this.log.delete(this.log.keys().next().value as string);
    return { ok: false, status, error, ...(wait ? { retryMs: wait } : {}) };
  }
  private blocked(peer: string): GateReply<never> | null {
    const wait = this.limiter.retryIn(peer);
    return wait > 0 ? { ok: false, status: 429, error: "Too many failed attempts from here: wait, then try again.", retryMs: wait } : null;
  }

  /**
   * The probe: the caller's point in, the answerer's point out. The same answer with or without a station.
   * Pending handshakes are capped per caller (its own oldest goes), so a flood from one caller cannot push out
   * another caller's handshake; and in total.
   */
  hello(peer: string, xHex: string): GateReply<{ sid: string; y: string }> {
    const blocked = this.blocked(peer);
    if (blocked) return blocked;
    const X = pointFrom(xHex);
    if (!X) return this.failed(peer, "a malformed probe", 400, "That is not a handshake.");
    const a = answer(this.station(), X);
    for (const [k, v] of this.pending) if (v.expires < this.now()) this.pending.delete(k);
    const own = [...this.pending].filter(([, v]) => v.peer === peer);
    if (own.length >= MAX_PENDING_PER_PEER) this.pending.delete(own[0][0]);
    if (this.pending.size >= MAX_PENDING) this.pending.delete(this.pending.keys().next().value as string);
    const sid = randomBytes(16).toString("base64url");
    this.pending.set(sid, { peer, confirm: a.confirm, expires: this.now() + PENDING_MS });
    return { ok: true, value: { sid, y: hex(a.Y.toBytes(true)) } };
  }

  /**
   * The caller's confirmation: on success the answerer's confirmation and an open channel. An unknown or expired
   * handshake (or another caller's) is refused without counting as a guess: no name was tried against it.
   */
  confirm(peer: string, sid: string, macHex: string): GateReply<{ mac: string }> {
    const blocked = this.blocked(peer);
    if (blocked) return blocked;
    const p = this.pending.get(sid);
    if (!p || p.peer !== peer || p.expires < this.now()) {
      if (p && p.expires < this.now()) this.pending.delete(sid);
      return { ok: false, status: 401, error: "That handshake has expired: start again." };
    }
    this.pending.delete(sid);
    const done = p.confirm(macHex);
    if (!done) return this.failed(peer, "a wrong station name, or none here", 401, "Not on this radio station.");
    this.limiter.ok(peer);
    this.log.delete(peer);
    const own = [...this.channels].filter(([, c]) => c.peer === peer);
    if (own.length >= MAX_CHANNELS_PER_PEER) this.channels.delete(own[0][0]);
    if (this.channels.size >= MAX_CHANNELS) this.channels.delete(this.channels.keys().next().value as string);
    this.channels.set(sid, new Channel(done.channel, sid, this.now, peer));
    return { ok: true, value: { mac: done.mac } };
  }

  /** The open channel of a session, if it is still live. */
  channel(sid: string): Channel | undefined {
    const c = this.channels.get(sid);
    if (!c) return undefined;
    if (!c.live) {
      this.channels.delete(sid);
      return undefined;
    }
    return c;
  }

  /** Station rotation: every pending handshake and open channel ends (callers must handshake again). */
  forget(): void {
    this.pending.clear();
    this.channels.clear();
  }

  /** Failed attempts, newest first, one entry per caller. */
  failures(): RadioFailure[] {
    return [...this.log.values()].reverse();
  }

  /** Who has a live channel to this instance (one entry per caller, its latest), and who is viewing it now. */
  connections(): RadioConnection[] {
    const byPeer = new Map<string, Channel>();
    for (const c of this.channels.values()) {
      if (!c.live) continue;
      const was = byPeer.get(c.peer);
      if (!was || c.lastSeen > was.lastSeen) byPeer.set(c.peer, c);
    }
    const iso = (ms: number) => new Date(ms).toISOString();
    return [...byPeer.values()].map((c) => ({
      peer: c.peer,
      ...(c.label ? { label: c.label } : {}),
      since: iso(c.opened),
      lastSeen: iso(c.lastSeen),
      viewing: this.now() - c.lastViewed < VIEWING_MS,
    }));
  }
}

/** JSON has no bytes: they cross the channel as { $bytes: base64 }, packed by the sender and unpacked by the receiver. */
export function packBytes(v: unknown): unknown {
  if (v instanceof Uint8Array) return { $bytes: Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString("base64") };
  if (Array.isArray(v)) return v.map(packBytes);
  if (isPlain(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, packBytes(x)]));
  return v;
}
export function unpackBytes(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(unpackBytes);
  if (isPlain(v)) {
    if (typeof v.$bytes === "string" && Object.keys(v).length === 1) return new Uint8Array(Buffer.from(v.$bytes, "base64"));
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpackBytes(x)]));
  }
  return v;
}
const isPlain = (v: unknown): v is Record<string, unknown> => {
  if (!v || typeof v !== "object") return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

/** The caller's side of an open channel: one request after another, each answered. */
export class Session {
  readonly sid: string;
  private seq = 0;
  private keys: ChannelKeys;
  private send: (body: { sid: string; seq: number; iv: string; data: string }) => Promise<{ iv: string; data: string } | null>;
  constructor(sid: string, keys: ChannelKeys, send: (body: { sid: string; seq: number; iv: string; data: string }) => Promise<{ iv: string; data: string } | null>) {
    this.sid = sid;
    this.keys = keys;
    this.send = send;
  }
  /** One request (a JSON object): the answer's JSON, or null when it does not open. */
  async request<T>(op: Record<string, unknown>): Promise<T | null> {
    this.seq++;
    const seq = this.seq;
    const { iv, data } = sealMsg(this.keys.toAnswerer, `req:${this.sid}:${seq}`, Buffer.from(JSON.stringify(op)));
    const r = await this.send({ sid: this.sid, seq, iv, data });
    if (!r) return null;
    const plain = openMsg(this.keys.toCaller, `res:${this.sid}:${seq}`, r.iv, r.data);
    return plain ? (JSON.parse(plain.toString("utf8")) as T) : null;
  }
}

/** Why a dial failed: unreachable (or not a Superconductor), not on this station (or radio off there), or blocked for now. */
export type DialFailure = { reason: "offline" } | { reason: "other-station" } | { reason: "blocked"; retryMs: number };
export type Post = (path: string, body: unknown) => Promise<{ status: number; body: Record<string, unknown> }>;

/**
 * A handshake with the peer at `base` ("http://host:port"): the probe, the confirmation, then a session.
 * `post` is injectable (tests); by default it is a JSON POST that rejects when the peer is unreachable.
 */
export async function dial(base: string, station: string, post: Post = (path, body) => postJson(`${base}${path}`, body)): Promise<({ ok: true; session: Session } | ({ ok: false } & DialFailure))> {
  const caller = new Caller(station);
  let hello: Awaited<ReturnType<Post>>;
  try {
    hello = await post("/api/radio/hello", { x: caller.xHex });
  } catch {
    return { ok: false, reason: "offline" };
  }
  if (hello.status === 429) return { ok: false, reason: "blocked", retryMs: Number(hello.body.retryMs ?? 0) };
  const y = typeof hello.body.y === "string" ? hello.body.y : "";
  const sid = typeof hello.body.sid === "string" ? hello.body.sid : "";
  if (hello.status !== 200 || !sid || !y) return { ok: false, reason: "offline" };
  const fin = caller.finish(y);
  if (!fin) return { ok: false, reason: "offline" };
  let confirm: Awaited<ReturnType<Post>>;
  try {
    confirm = await post("/api/radio/confirm", { sid, mac: fin.mac });
  } catch {
    return { ok: false, reason: "offline" };
  }
  if (confirm.status === 429) return { ok: false, reason: "blocked", retryMs: Number(confirm.body.retryMs ?? 0) };
  if (confirm.status !== 200 || typeof confirm.body.mac !== "string" || !fin.checkAnswer(confirm.body.mac)) return { ok: false, reason: "other-station" };
  const session = new Session(sid, fin.channel, async (body) => {
    const r = await post("/api/radio/call", body);
    return r.status === 200 && typeof r.body.iv === "string" && typeof r.body.data === "string" ? { iv: r.body.iv, data: r.body.data } : null;
  });
  return { ok: true, session };
}

async function postJson(url: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-superconductor": "1",
      // The session rides in a header too, so the answerer refuses an unknown one before reading a big body.
      ...(url.endsWith("/api/radio/call") ? { "x-radio-session": String((body as { sid?: unknown }).sid ?? "") } : {}),
    },
    body: JSON.stringify(body),
    // Calls may be long-polls (the events wait up to 15 s): only the handshake steps have a short timeout.
    signal: AbortSignal.timeout(url.endsWith("/api/radio/call") ? 30_000 : 5_000),
  });
  const json = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: r.status, body: json };
}
