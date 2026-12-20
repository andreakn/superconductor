// Radio station: normalization, the handshake (success, a wrong or missing station, tampering), the sealed
// channel (replays refused), rate limiting with backoff, and the tailnet's status parsing.
import assert from "node:assert/strict";
import { createCipheriv, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { emptyView } from "../src/shared/chat.ts";
import { normalizeStation, stationHint, STATION_MIN_LENGTH } from "../src/shared/radio.ts";
import { Caller, dial, FailureLimiter, FREE_FAILURES, packBytes, RadioGate, stationScalars, unpackBytes } from "../src/main/core/radio.ts";
import { configView, plainCodec, seal, unseal } from "../src/main/core/config.ts";
import { parsePeerAddress, parseTailscaleStatus, RadioPeers } from "../src/main/core/radio-peers.ts";
import { RemoteServer } from "../src/main/core/remote.ts";
import { localChannel, REMOTE_API_VERSION, remoteDenied, runsHere } from "../src/shared/remote-api.ts";

test("a station name is trimmed, case-folded and has single spaces", () => {
  assert.equal(normalizeStation("  Red   Lantern\tSky "), "red lantern sky");
  assert.equal(normalizeStation("ＲＥＤ"), "red", "full-width letters fold (NFKC)");
  assert.equal(normalizeStation("   "), "");
  assert.equal(normalizeStation("Oslo"), normalizeStation("oslo  "));
});

test("a short name gets a hint (a warning, not a refusal); an empty one none", () => {
  assert.ok(stationHint("oslo")?.includes(String(STATION_MIN_LENGTH)));
  assert.equal(stationHint(""), undefined);
  assert.equal(stationHint("a long enough phrase"), undefined);
  assert.equal(stationHint("  OSLO  "), stationHint("oslo"), "the hint judges the normalized name");
});

test("the same name gives the same scalars, another name other ones", () => {
  const a = stationScalars("Red Lantern Sky");
  assert.deepEqual(stationScalars("  red lantern   sky"), a);
  assert.notDeepEqual(stationScalars("red lantern sk"), a);
});

test("a handshake with the same name completes on both sides with the same channel keys", () => {
  const gate = new RadioGate(() => "red lantern sky");
  const caller = new Caller("Red Lantern Sky");
  const hello = gate.hello("p1", caller.xHex);
  assert.ok(hello.ok);
  const fin = caller.finish(hello.value.y);
  assert.ok(fin);
  const confirmed = gate.confirm("p1", hello.value.sid, fin.mac);
  assert.ok(confirmed.ok, "the answerer accepts the caller's proof");
  assert.ok(fin.checkAnswer(confirmed.value.mac), "the caller accepts the answerer's proof: mutual");
  assert.ok(gate.channel(hello.value.sid));
});

test("a wrong name, a missing station, and a tampered proof all fail the same way", () => {
  const gate = new RadioGate(() => "red lantern sky");
  const wrong = new Caller("blue harbour light");
  const h1 = gate.hello("p1", wrong.xHex);
  assert.ok(h1.ok);
  const f1 = wrong.finish(h1.value.y);
  assert.ok(f1);
  const c1 = gate.confirm("p1", h1.value.sid, f1.mac);
  assert.equal(c1.ok, false);

  const off = new RadioGate(() => undefined);
  const right = new Caller("red lantern sky");
  const h2 = off.hello("p1", right.xHex);
  assert.ok(h2.ok, "a probe with radio off answers too (it reveals nothing)");
  const f2 = right.finish(h2.value.y);
  assert.ok(f2);
  const c2 = off.confirm("p1", h2.value.sid, f2.mac);
  assert.equal(c2.ok, false);
  assert.ok(!c1.ok && !c2.ok);
  assert.deepEqual([c1.status, c1.error], [c2.status, c2.error], "the same refusal either way");

  const good = new Caller("red lantern sky");
  const h3 = gate.hello("p1", good.xHex);
  assert.ok(h3.ok);
  const f3 = good.finish(h3.value.y);
  assert.ok(f3);
  const tampered = gate.confirm("p1", h3.value.sid, f3.mac.replace(/^./, (c) => (c === "0" ? "1" : "0")));
  assert.equal(tampered.ok, false, "a changed proof is refused");
});

test("a malformed point is refused, a probe with radio off returns a point of the same shape", () => {
  const gate = new RadioGate(() => "red lantern sky");
  const bad = gate.hello("p9", "not hex");
  assert.equal(bad.ok, false);
  const off = new RadioGate(() => undefined).hello("p9", new Caller("x").xHex);
  assert.ok(off.ok);
  assert.match(off.value.y, /^0[23][0-9a-f]{64}$/, "a compressed point, as with a station");
});

test("the channel opens requests once, in order, and seals responses for the caller", () => {
  const gate = new RadioGate(() => "red lantern sky");
  const caller = new Caller("red lantern sky");
  const h = gate.hello("p2", caller.xHex);
  assert.ok(h.ok);
  const fin = caller.finish(h.value.y);
  assert.ok(fin);
  const c = gate.confirm("p2", h.value.sid, fin.mac);
  assert.ok(c.ok);
  const ch = gate.channel(h.value.sid);
  assert.ok(ch);
  const sealed = (seq: number, plain: string) => {
    const iv = randomBytes(12);
    const k = createCipheriv("aes-256-gcm", fin.channel.toAnswerer, iv);
    k.setAAD(Buffer.from(`req:${h.value.sid}:${seq}`));
    const data = Buffer.concat([k.update(plain), k.final(), k.getAuthTag()]);
    return { iv: iv.toString("base64url"), data: data.toString("base64url") };
  };
  const one = sealed(1, '{"op":"overview"}');
  assert.equal(ch.open(1, one.iv, one.data)?.toString(), '{"op":"overview"}');
  assert.equal(ch.open(1, one.iv, one.data), null, "the same message twice is a replay");
  const zero = sealed(0, "{}");
  assert.equal(ch.open(0, zero.iv, zero.data), null, "an older sequence number is refused");
  const two = sealed(2, "{}");
  assert.equal(ch.open(3, two.iv, two.data), null, "the sequence number is part of what is authenticated");
  const answer = ch.seal(2, Buffer.from("{}"));
  assert.ok(answer.iv && answer.data);
});

test("failed handshakes wait: three are free, then a doubling wait (5 s …), forgotten after an hour", () => {
  let t = 1_000_000;
  const lim = new FailureLimiter(() => t);
  for (let i = 0; i < FREE_FAILURES; i++) assert.equal(lim.fail("p"), 0);
  assert.equal(lim.fail("p"), 5_000);
  assert.equal(lim.retryIn("p"), 5_000);
  t += 4_999;
  assert.equal(lim.retryIn("p"), 1);
  t += 1;
  assert.equal(lim.retryIn("p"), 0, "after the wait it may try again");
  assert.equal(lim.fail("p"), 10_000, "and a failure after the wait doubles it");
  for (let i = 0; i < 20; i++) lim.fail("p");
  assert.equal(lim.fail("p"), 30 * 60_000, "capped at 30 minutes");
  assert.equal(lim.retryIn("q"), 0, "per caller: another caller is free");
  t += 61 * 60_000;
  assert.equal(lim.retryIn("p"), 0, "forgotten after an hour without a failure");
  lim.ok("p");
});

const dir = mkdtempSync(join(tmpdir(), "superconductor-radio-"));
after(() => rmSync(dir, { recursive: true, force: true }));
let station: string | undefined = "red lantern sky";
const server = new RemoteServer({
  dataDir: dir,
  label: "Superconductor on test",
  station: () => station,
  overview: () => ({
    features: [{ id: "f", name: "Autumn Leaves", pane: "features" }],
    wishesTab: false,
    tree: { folders: [], children: { root: ["f:f"] }, collapsed: [] },
    chats: [{ id: "c1", featureId: "f", title: "Fix it", agent: "Claude", running: false, waiting: true }],
  }),
  view: () => emptyView(),
  send: () => ({ ok: true, value: undefined }),
  answerPermission: () => {},
  answerQuestion: () => {},
  interrupt: async () => {},
  wishRepos: async () => [],
  wishAgents: async () => ({ agents: [] }),
  addWish: async () => ({ ok: false, error: "no" }),
  invoke: async (channel, args) => {
    if (channel === "state:get") return args;
    if (channel === "run:summary") throw new Error("the handler failed");
    return null;
  },
});
after(() => server.stop());

// The local test callers all come from one address: its failures are forgotten before each HTTP test.
const forget = () => {
  for (const peer of ["127.0.0.1", "::ffff:127.0.0.1", "::1"]) server.radio.limiter.ok(peer);
};

test("over HTTP: a peer on the station gets a session and reads the overview and a chat's view", async () => {
  forget();
  const base = await server.start("lan", 0, "127.0.0.1");
  const r = await dial(base.replace(/\/$/, ""), "Red  Lantern Sky");
  assert.ok(r.ok, JSON.stringify(r));
  const overview = await r.session.request<{ status: number; body: { label: string; chats: { id: string }[] } }>({ op: "overview" });
  assert.equal(overview?.status, 200);
  assert.equal(overview?.body.label, "Superconductor on test");
  assert.equal(overview?.body.chats[0].id, "c1");
  const view = await r.session.request<{ status: number }>({ op: "view", chat: "c1" });
  assert.equal(view?.status, 200);
  const missing = await r.session.request<{ status: number }>({ op: "view", chat: "nope" });
  assert.equal(missing?.status, 404);
  const sent = await r.session.request<{ status: number }>({ op: "send", text: "hi" });
  assert.equal(sent?.status, 400, "only reads: no other operation exists over the radio");
});

test("over HTTP: with radio off the answer to a wrong name is the same as a wrong name", async () => {
  forget();
  station = undefined;
  try {
    const base = (await server.start("lan", 0, "127.0.0.1")).replace(/\/$/, "");
    const r = await dial(base, "red lantern sky");
    assert.deepEqual(r, { ok: false, reason: "other-station" });
  } finally {
    station = "red lantern sky";
    forget();
  }
});

test("over HTTP: a wrong name is refused, and failed attempts are limited and shown", async () => {
  forget();
  const base = (await server.start("lan", 0, "127.0.0.1")).replace(/\/$/, "");
  for (let i = 0; i < FREE_FAILURES + 1; i++) {
    const r = await dial(base, "blue harbour light");
    assert.deepEqual(r, { ok: false, reason: "other-station" });
  }
  const blocked = await dial(base, "blue harbour light");
  assert.equal(blocked.ok, false);
  assert.equal(blocked.ok === false && blocked.reason, "blocked", "the next try waits");
  const failures = server.radio.failures();
  assert.equal(failures.length, 1, "one entry per caller, however many tries");
  assert.ok(failures[0].count >= FREE_FAILURES + 1);
  assert.equal(failures[0].reason, "a wrong station name, or none here");
  const right = await dial(base, "red lantern sky");
  assert.equal(right.ok, false, "even the right name waits while the failures are fresh");
});

test("the tailnet's status: the peers with a Tailscale IPv4 address, online or not; no one else", () => {
  const status = JSON.stringify({
    Self: { HostName: "me", TailscaleIPs: ["100.64.0.1"] },
    Peer: {
      "nodekey:a": { HostName: "laptop", DNSName: "laptop.tail1234.ts.net.", TailscaleIPs: ["100.100.1.5", "fd7a::5"], Online: true, OS: "windows" },
      "nodekey:b": { HostName: "phone", DNSName: "phone.tail1234.ts.net.", TailscaleIPs: ["100.100.1.6"], Online: false },
      "nodekey:c": { HostName: "outside", TailscaleIPs: ["8.8.8.8"], Online: true },
      "nodekey:d": { DNSName: "studio.tail1234.ts.net.", TailscaleIPs: ["100.127.0.9"], Online: true },
      "nodekey:e": "junk",
    },
  });
  assert.deepEqual(parseTailscaleStatus(status), [
    { name: "laptop", address: "100.100.1.5", online: true, os: "windows" },
    { name: "phone", address: "100.100.1.6", online: false },
    { name: "studio.tail1234.ts.net", address: "100.127.0.9", online: true },
  ]);
  assert.deepEqual(parseTailscaleStatus("not json"), []);
  assert.deepEqual(parseTailscaleStatus('{"Peer": null}'), []);
});

test("a typed address: a name or IP, with an optional port; anything else is refused", () => {
  assert.deepEqual(parsePeerAddress("100.100.1.5"), { address: "100.100.1.5" });
  assert.deepEqual(parsePeerAddress(" studio:7755 "), { address: "studio", port: 7755 });
  assert.deepEqual(parsePeerAddress("[fd7a::5]:7744"), { address: "fd7a::5", port: 7744 });
  assert.deepEqual(parsePeerAddress("fd7a::5"), { address: "fd7a::5" });
  assert.equal(parsePeerAddress(""), null);
  assert.equal(parsePeerAddress("host name"), null);
  assert.equal(parsePeerAddress("studio:99999"), null);
  assert.equal(parsePeerAddress("studio:abc"), null);
  assert.equal(parsePeerAddress("http://studio"), null);
});

test("the channel takes requests out of order (overlapping calls), but never the same one twice", () => {
  const gate = new RadioGate(() => "red lantern sky");
  const caller = new Caller("red lantern sky");
  const h = gate.hello("p3", caller.xHex);
  assert.ok(h.ok);
  const fin = caller.finish(h.value.y);
  assert.ok(fin);
  assert.ok(gate.confirm("p3", h.value.sid, fin.mac).ok);
  const ch = gate.channel(h.value.sid);
  assert.ok(ch);
  const sealed = (seq: number) => {
    const iv = randomBytes(12);
    const k = createCipheriv("aes-256-gcm", fin.channel.toAnswerer, iv);
    k.setAAD(Buffer.from(`req:${h.value.sid}:${seq}`));
    const data = Buffer.concat([k.update("{}"), k.final(), k.getAuthTag()]);
    return { iv: iv.toString("base64url"), data: data.toString("base64url") };
  };
  const three = sealed(3);
  const two = sealed(2);
  assert.ok(ch.open(3, three.iv, three.data), "3 arrives first");
  assert.ok(ch.open(2, two.iv, two.data), "then 2: accepted, it is new");
  assert.equal(ch.open(2, two.iv, two.data), null, "2 again is a replay");
});

test("only the window's channels a peer may call: the terminals, the shell and the radio itself stay here", () => {
  assert.equal(remoteDenied("term:list"), true);
  assert.equal(remoteDenied("shell:openPath"), true);
  assert.equal(remoteDenied("radio:setStation"), true);
  assert.equal(remoteDenied("remote:setEnabled"), true);
  assert.equal(remoteDenied("state:get"), false);
  assert.equal(remoteDenied("chat:send"), false);
  assert.equal(remoteDenied("config:save"), true, "settings set scripts: not remote");
  assert.equal(remoteDenied("foo:bar"), true, "an allow-list: unknown is refused");
  assert.equal(localChannel("radio:status"), true);
  assert.equal(localChannel("chat:send"), false);
});

test("over HTTP: a peer reads the version, calls a channel, and is refused the local ones", async () => {
  forget();
  station = "red lantern sky";
  const base = (await server.start("lan", 0, "127.0.0.1")).replace(/\/$/, "");
  const r = await dial(base, "red lantern sky");
  assert.ok(r.ok);
  const overview = await r.session.request<{ status: number; body: { api: number } }>({ op: "overview" });
  assert.equal(overview?.body.api, REMOTE_API_VERSION);
  const echo = await r.session.request<{ status: number; body: unknown }>({ op: "invoke", channel: "state:get", args: [1, "a"] });
  assert.deepEqual(echo, { status: 200, body: [1, "a"] });
  const boom = await r.session.request<{ status: number; body: { error: string } }>({ op: "invoke", channel: "run:summary", args: [] });
  assert.equal(boom?.status, 500);
  assert.equal(boom?.body.error, "the handler failed");
  const term = await r.session.request<{ status: number }>({ op: "invoke", channel: "term:list", args: [] });
  assert.equal(term?.status, 403);
  const radio = await r.session.request<{ status: number }>({ op: "invoke", channel: "radio:setStation", args: [] });
  assert.equal(radio?.status, 403);
});

test("over HTTP: events follow with a cursor: a waiting poll wakes on the next event, an old cursor resets", async () => {
  forget();
  const base = (await server.start("lan", 0, "127.0.0.1")).replace(/\/$/, "");
  const r = await dial(base, "red lantern sky");
  assert.ok(r.ok);
  server.publish({ kind: "state" });
  const first = await r.session.request<{ status: number; body: { seq: number; events: unknown[]; reset?: boolean } }>({ op: "events", since: 0 });
  assert.ok(first?.body.events.some((e) => (e as { kind: string }).kind === "state"));
  const cursor = first!.body.seq;
  const started = Date.now();
  const waiting = r.session.request<{ status: number; body: { events: unknown[] } }>({ op: "events", since: cursor });
  setTimeout(() => server.publish({ kind: "chat", chatId: "c1", event: { t: "text" } }), 100);
  const woke = await waiting;
  assert.ok(woke?.body.events.some((e) => (e as { kind: string }).kind === "chat"), "the waiting poll gets the new event");
  assert.ok(Date.now() - started < 5000, "and wakes at once, not at the timeout");
  const reset = await r.session.request<{ body: { reset?: boolean } }>({ op: "events", since: 10_000_000 });
  assert.equal(reset?.body.reset, true, "a cursor from the future (a restart) reloads");
});

test("rotation: a changed radio ends every open channel; the old session stops answering", async () => {
  forget();
  station = "red lantern sky";
  const base = (await server.start("lan", 0, "127.0.0.1")).replace(/\/$/, "");
  const r = await dial(base, "red lantern sky");
  assert.ok(r.ok);
  assert.ok(await r.session.request<{ status: number }>({ op: "overview" }), "works before the change");
  server.resetRadio();
  assert.equal(await r.session.request({ op: "overview" }), null, "after the change it is refused");
  const again = await dial(base, "red lantern sky");
  assert.equal(again.ok, true, "the same name handshakes again (a new session)");
});

test("link-opening stays on the window that asks; a peer may not open a link here", () => {
  assert.equal(runsHere("shell:openUrl"), true);
  assert.equal(remoteDenied("shell:openUrl"), true);
  assert.equal(runsHere("chat:send"), false);
});

test("an unknown or expired handshake is refused without counting as a guess", () => {
  let t = 1_000_000;
  const gate = new RadioGate(() => "red lantern sky", () => t);
  for (let i = 0; i < 10; i++) assert.equal(gate.confirm("p", "no-such-handshake", "00".repeat(32)).ok, false);
  const caller = new Caller("red lantern sky");
  const h = gate.hello("p", caller.xHex);
  assert.ok(h.ok);
  t += 61_000;
  const fin = caller.finish(h.value.y);
  assert.ok(fin);
  assert.equal(gate.confirm("p", h.value.sid, fin.mac).ok, false, "expired");
  assert.equal(gate.limiter.retryIn("p"), 0, "not one of those counts against the caller");
  assert.deepEqual(gate.failures(), []);
});

test("a flood of probes from one caller cannot push out another caller's handshake", () => {
  const gate = new RadioGate(() => "red lantern sky");
  const caller = new Caller("red lantern sky");
  const h = gate.hello("friend", caller.xHex);
  assert.ok(h.ok);
  const junk = new Caller("x").xHex;
  for (let i = 0; i < 500; i++) gate.hello("flooder", junk);
  const fin = caller.finish(h.value.y);
  assert.ok(fin);
  assert.equal(gate.confirm("friend", h.value.sid, fin.mac).ok, true);
  assert.equal(gate.confirm("flooder", h.value.sid, fin.mac).ok, false, "nor use another caller's handshake");
});

test("bytes survive the channel's JSON both ways; other values are left alone", () => {
  const value = { name: "shot.png", data: new Uint8Array([1, 2, 3]), nested: [new Uint8Array([255])], n: 1, s: "x", none: null };
  const packed = packBytes(value) as { data: unknown };
  assert.deepEqual(packed.data, { $bytes: "AQID" });
  assert.deepEqual(unpackBytes(JSON.parse(JSON.stringify(packed))), value);
  assert.deepEqual(unpackBytes({ $bytes: "AQID", other: 1 }), { $bytes: "AQID", other: 1 }, "only a lone $bytes is bytes");
});

test("the station is sealed like other secrets (plain where there is no keychain) and never in the window's config", () => {
  const sealed = seal("red lantern sky", plainCodec);
  assert.deepEqual(sealed, { plain: "red lantern sky" });
  assert.equal(unseal(sealed, plainCodec), "red lantern sky");
  const view = configView({ radio: { enabled: true, station: sealed, peers: [{ address: "studio" }] } }) as Record<string, unknown>;
  assert.equal("radio" in view, false);
});

test("over HTTP: many requests at once with no session share one handshake, so none fails and nothing waits", async () => {
  forget();
  station = "red lantern sky";
  const port = Number(new URL(await server.start("lan", 0, "127.0.0.1")).port);
  const peers = new RadioPeers({
    station: () => "red lantern sky",
    port: () => port,
    self: () => undefined,
    manual: () => [{ address: "127.0.0.1", port }],
    tailnet: async () => ({ peers: [] }),
  });
  const id = `127.0.0.1:${port}`;
  // As when a window opens a peer, or every request redials after the peer closed the channel: each one
  // dialed before, the peer kept only four handshakes per caller, and the others failed as "not on this station".
  const results = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => peers.invoke(id, "state:get", [i])));
  assert.deepEqual(
    results.map((r) => (r.status === "fulfilled" ? r.value : (r.reason as Error).message)),
    Array.from({ length: 20 }, (_, i) => [i]),
  );
  assert.equal(peers.peers()[0].state, "live");
  assert.deepEqual(server.radio.failures(), [], "the peer counted no failed attempt");
});

test("over HTTP: a call needs its open session before its body is read; who is connected, and who is viewing", async () => {
  forget();
  const base = (await server.start("lan", 0, "127.0.0.1")).replace(/\/$/, "");
  const noSession = await fetch(`${base}/api/radio/call`, { method: "POST", headers: { "content-type": "application/json", "x-superconductor": "1" }, body: "{}" });
  assert.equal(noSession.status, 401);
  const r = await dial(base, "red lantern sky");
  assert.ok(r.ok);
  await r.session.request({ op: "iam", label: "Superconductor on studio" });
  await r.session.request({ op: "overview" });
  const mine = server.radio.connections().find((c) => c.label === "Superconductor on studio");
  assert.ok(mine, "it is listed, under its own name");
  assert.equal(mine.viewing, false, "a heartbeat is not viewing");
  const echo = await r.session.request<{ status: number; body: unknown }>({ op: "invoke", channel: "state:get", args: packBytes([new Uint8Array([1, 2, 3])]) });
  assert.deepEqual(echo?.body, [{ $bytes: "AQID" }], "bytes go in and come back");
  assert.equal(server.radio.connections().find((c) => c.label === "Superconductor on studio")?.viewing, true, "a call is viewing");
});

test("over HTTP: a new follower gets the current cursor and a reset at once, not old events", async () => {
  forget();
  const base = (await server.start("lan", 0, "127.0.0.1")).replace(/\/$/, "");
  const r = await dial(base, "red lantern sky");
  assert.ok(r.ok);
  server.publish({ kind: "chat", chatId: "c1", event: { t: "user", id: "u1", text: "old" } });
  const started = Date.now();
  const first = await r.session.request<{ body: { seq: number; events: unknown[]; reset?: boolean } }>({ op: "events", since: -1 });
  assert.equal(first?.body.reset, true);
  assert.deepEqual(first?.body.events, [], "the old user message is not replayed (it would show twice)");
  const restarted = await r.session.request<{ body: { reset?: boolean } }>({ op: "events", since: 10_000_000 });
  assert.equal(restarted?.body.reset, true);
  assert.ok(Date.now() - started < 3000, "both at once, without the 15 s wait");
});

test("a peer may start this instance's update and follow it, but not call the window's own (blocking) update", () => {
  assert.equal(remoteDenied("app:updateStart"), false);
  assert.equal(remoteDenied("app:updateStatus"), false);
  assert.equal(remoteDenied("app:checkForUpdate"), false);
  assert.equal(remoteDenied("app:update"), true, "it waits for the build: a peer starts and follows instead");
});
