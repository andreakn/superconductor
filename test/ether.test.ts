// Ether: the channel and attach signature (the same test vector as ether/test/protocol.test.ts), and
// RemoteServer on ether through a fake relay that speaks the relay's frames (an http + WebSocket server here):
// pairing, the page's API, a streamed response, the local listener's secret, per-caller limits, the cookie,
// and a radio handshake between two instances over the relay.
import assert from "node:assert/strict";
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, verify } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { WebSocket as WsSocket, WebSocketServer } from "ws";
import { emptyView } from "../src/shared/chat.ts";
import { attachMessage, channelOf, identityOf, loadIdentity, parseEtherAddress, parseRelayUrl, REQUEST_HEADERS } from "../src/main/core/ether.ts";
import { dial } from "../src/main/core/radio.ts";
import { RadioPeers } from "../src/main/core/radio-peers.ts";
import { RemoteServer } from "../src/main/core/remote.ts";
import { type SecretCodec, SecretPending } from "../src/main/core/config.ts";

const RFC_SEED = "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60";
const rfcKey = () => createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(RFC_SEED, "hex")]), format: "der", type: "pkcs8" });

test("the channel and the attach signature match the relay's test vector", () => {
  assert.equal(channelOf(Buffer.from(Array.from({ length: 32 }, (_, i) => i))), "UXfCiFhYhM4mKdH4w4n2mC8mn1");
  const id = identityOf(rfcKey());
  assert.equal(id.pub.toString("hex"), "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a");
  assert.equal(id.channel, "FUhpJpKaSihK5Y3O5ojEocBV1P");
  const msg = attachMessage(id.channel, Buffer.alloc(32), 1_700_000_000_000);
  assert.equal(
    msg.toString("hex"),
    "65746865722d617474616368207631465568704a704b615369684b3559334f356f6a456f634256315000000000000000000000000000000000000000000000000000000000000000000000018bcfe56800",
  );
  assert.equal(id.sign(msg).toString("base64url"), "9y4IYcFYrBl-s0C-RISKUMQhK5E-jq_BHNs50hi20Gr0VFCGXToWU20VjmVjwj9OKAwmUaTIKrzKYwhm4CskBQ");
});

test("the key is made once, kept sealed in the data folder, and read back to the same channel", async () => {
  const dir = mkdtempSync(join(tmpdir(), "superconductor-ether-key-"));
  try {
    const codec: SecretCodec = { canEncrypt: true, encrypt: (s) => `x${Buffer.from(s).toString("hex")}`, decrypt: (s) => Buffer.from(s.slice(1), "hex").toString() };
    const a = await loadIdentity(dir, codec);
    const b = await loadIdentity(dir, codec);
    assert.equal(a.channel, b.channel);
    const stored = JSON.parse(readFileSync(join(dir, "ether-key.json"), "utf8")) as { key: { enc?: string } };
    assert.ok(stored.key.enc, "sealed with the keychain");
    // Another keychain cannot read it: a new key, a new channel.
    const other = await loadIdentity(dir, { ...codec, decrypt: () => { throw new Error("other keychain"); } });
    assert.notEqual(other.channel, a.channel);
    // Not read from the keychain yet: the key is kept, never replaced.
    const before = readFileSync(join(dir, "ether-key.json"), "utf8");
    await assert.rejects(loadIdentity(dir, { ...codec, decrypt: () => { throw new SecretPending(); } }), SecretPending);
    assert.equal(readFileSync(join(dir, "ether-key.json"), "utf8"), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("relay and peer addresses are parsed strictly", () => {
  assert.equal(parseRelayUrl("https://ether.example.com/"), "https://ether.example.com");
  assert.equal(parseRelayUrl("http://127.0.0.1:45510"), "http://127.0.0.1:45510");
  assert.equal(parseRelayUrl("http://ether.example.com"), null, "plain http only on this machine");
  assert.equal(parseEtherAddress("https://ether.example.com/c/FUhpJpKaSihK5Y3O5ojEocBV1P"), "https://ether.example.com/c/FUhpJpKaSihK5Y3O5ojEocBV1P/");
  assert.equal(parseEtherAddress("https://ether.example.com/c/short/"), null);
  assert.equal(parseEtherAddress("https://ether.example.com/c/FUhpJpKaSihK5Y3O5ojEocBV1P/#pair=123456"), null);
});

// ---- A fake relay: the Durable Object's job in Node (attach with the challenge, then requests as frames). ----

type Relay = { url: string; server: Server; attached: Map<string, WsSocket>; seen: { ip: string; headers: [string, string][] }[]; close(): Promise<void> };
async function fakeRelay(): Promise<Relay> {
  const attached = new Map<string, WsSocket>();
  const seen: Relay["seen"] = [];
  const pending = new Map<number, { head: (status: number, headers: [string, string][]) => void; chunk: (b: Buffer) => void; end: () => void }>();
  let nextId = 1;
  const wss = new WebSocketServer({ noServer: true });
  const server = createServer((req, res) => {
    const m = /^\/c\/([A-Za-z0-9_-]{26})(\/.*)$/.exec(req.url ?? "");
    const ws = m && attached.get(m[1]);
    if (!m || !ws) return void res.writeHead(404, { "content-type": "text/plain" }).end("Not found\n");
    const id = nextId++;
    const headers = Object.entries(req.headers).flatMap(([k, v]) => (REQUEST_HEADERS.has(k) && typeof v === "string" ? [[k, v] as [string, string]] : []));
    // The caller's IP as Cloudflare would say it (a test sets it; else the socket's).
    const ip = String(req.headers["x-test-ip"] ?? req.socket.remoteAddress);
    seen.push({ ip, headers });
    pending.set(id, {
      head: (status, h) => {
        res.writeHead(status, Object.fromEntries(h.reduce((acc, [k, v]) => acc.set(k, [...(acc.get(k) ?? []), v]), new Map<string, string[]>())));
        res.flushHeaders();
      },
      chunk: (b) => res.write(b),
      end: () => res.end(),
    });
    res.on("close", () => {
      if (pending.delete(id)) ws.send(JSON.stringify({ t: "cancel", id }));
    });
    ws.send(JSON.stringify({ t: "req", id, method: req.method, path: m[2], headers, ip }));
    req.on("data", (d: Buffer) => {
      const f = Buffer.alloc(4 + d.length);
      f.writeUInt32BE(id, 0);
      d.copy(f, 4);
      ws.send(f);
    });
    req.on("end", () => ws.send(JSON.stringify({ t: "end", id })));
  });
  server.on("upgrade", (req: IncomingMessage, socket, head) => {
    const m = /^\/c\/([A-Za-z0-9_-]{26})\/~attach$/.exec(req.url ?? "");
    if (!m) return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      const nonce = randomBytes(32);
      ws.send(JSON.stringify({ t: "challenge", nonce: nonce.toString("base64url") }));
      ws.on("message", (data, binary) => {
        const buf = data as Buffer;
        if (binary) {
          const p = pending.get(buf.readUInt32BE(0));
          return p?.chunk(buf.subarray(4));
        }
        const f = JSON.parse(buf.toString()) as { t: string; id: number; pub: string; ts: number; sig: string; status: number; headers: [string, string][] };
        if (f.t === "ping") return ws.send('{"t":"pong"}');
        if (f.t === "attach") {
          const pub = Buffer.from(f.pub, "base64url");
          const key = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: f.pub }, format: "jwk" });
          const ok = createHash("sha256").update(Buffer.concat([Buffer.from("superconductor ether v1\0"), pub])).digest("base64url").slice(0, 26) === m[1] && verify(null, attachMessage(m[1], nonce, f.ts), key, Buffer.from(f.sig, "base64url"));
          if (!ok) return ws.close(4003, "refused");
          attached.set(m[1], ws);
          ws.on("close", () => attached.get(m[1]) === ws && attached.delete(m[1]));
          return ws.send(JSON.stringify({ t: "attached", channel: m[1] }));
        }
        const p = pending.get(f.id);
        if (!p) return;
        if (f.t === "res") p.head(f.status, f.headers);
        else if (f.t === "end") {
          pending.delete(f.id);
          p.end();
        } else if (f.t === "error") {
          pending.delete(f.id);
          p.head(502, []);
          p.end();
        }
      });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return {
    url,
    server,
    attached,
    seen,
    close: async () => {
      for (const ws of wss.clients) ws.terminate();
      server.closeAllConnections();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
function instance(label: string, station?: string): RemoteServer {
  const dataDir = mkdtempSync(join(tmpdir(), "superconductor-ether-"));
  dirs.push(dataDir);
  return new RemoteServer({
    dataDir,
    label,
    station: () => station,
    overview: () => ({ features: [], tree: { folders: [], children: { root: [] }, collapsed: [] }, chats: [], wishesTab: false }),
    view: () => emptyView(),
    send: () => ({ ok: true, value: undefined }),
    answerPermission: () => {},
    answerQuestion: () => {},
    interrupt: async () => {},
    wishRepos: async () => [],
    wishAgents: async () => ({ agents: [] }),
    addWish: async () => ({ ok: false, error: "no" }),
  });
}
async function until(what: string, ok: () => boolean, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}
async function onEther(server: RemoteServer, relay: Relay, key = identityOf(generateKeyPairSync("ed25519").privateKey)): Promise<string> {
  const url = await server.start("ether", 0, undefined, { relay: relay.url, identity: key });
  await until("the relay connection", () => server.etherStatus?.state === "live");
  return url;
}

test("on ether: the page and its API through the relay, pairing, the Secure channel cookie, and a stream", async () => {
  const relay = await fakeRelay();
  const server = instance("Superconductor on ether");
  try {
    const url = await onEther(server, relay);
    const channel = /\/c\/([^/]+)\/$/.exec(url)![1];
    assert.equal(url, `${relay.url}/c/${channel}/`);
    assert.match(await (await fetch(url)).text(), /<title>Offstage · ether<\/title>/, "the page");
    assert.equal((await fetch(`${url}api/overview`)).status, 401, "not paired");
    const { code } = server.newPairingCode();
    const ok = await fetch(`${url}api/pair`, { method: "POST", headers: { "content-type": "application/json", "x-superconductor": "1" }, body: JSON.stringify({ code, name: "phone" }) });
    assert.equal(ok.status, 200);
    const cookie = ok.headers.get("set-cookie")!;
    assert.match(cookie, /HttpOnly; SameSite=Strict; Secure; Path=\/c\/[A-Za-z0-9_-]{26}\/;/);
    assert.ok(cookie.includes(`Path=/c/${channel}/`));
    const token = /sc_remote=([^;]+)/.exec(cookie)![1];
    const overview = await fetch(`${url}api/overview`, { headers: { cookie: `sc_remote=${token}` } });
    assert.equal(overview.status, 200);
    assert.equal(((await overview.json()) as { device: string }).device, "phone");

    // The page's live updates: the stream's first chunk arrives while the response is still open.
    const ac = new AbortController();
    const stream = await fetch(`${url}api/stream`, { headers: { cookie: `sc_remote=${token}` }, signal: ac.signal });
    assert.equal(stream.headers.get("content-type"), "text/event-stream");
    const reader = stream.body!.getReader();
    assert.equal(new TextDecoder().decode((await reader.read()).value), ": hi\n\n");
    await until("the open page", () => server.open === 1);
    server.notify({ chatId: "c1" });
    assert.equal(new TextDecoder().decode((await reader.read()).value), `data: {"chatId":"c1"}\n\n`, "pushed before any end");
    ac.abort();
    await until("the page to close (the cancel reached the instance)", () => server.open === 0);
  } finally {
    await server.stop();
    await relay.close();
  }
});

test("on ether: the 127.0.0.1 listener refuses anything without the relay client's secret", async () => {
  const relay = await fakeRelay();
  const server = instance("Superconductor on ether");
  try {
    await onEther(server, relay);
    const local = server.localAddress!;
    assert.match(local, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.equal((await fetch(local)).status, 403, "no secret");
    assert.equal((await fetch(`${local}api/overview`, { headers: { "x-ether-secret": "guess", "x-ether-client": "1.2.3.4" } })).status, 403, "a wrong secret");
    // A caller cannot smuggle the headers through the relay either (they are not on its allowlist, and the client sets its own).
    assert.equal((await fetch(`${relay.url}${new URL(server.url!).pathname}`, { headers: { "x-ether-secret": "guess" } })).status, 200);
  } finally {
    await server.stop();
    await relay.close();
  }
});

test("on ether: wrong pairing codes count per caller IP (from the relay), not per relay", async () => {
  const relay = await fakeRelay();
  const server = instance("Superconductor on ether");
  try {
    const url = await onEther(server, relay);
    const { code } = server.newPairingCode();
    const wrong = code === "000000" ? "000001" : "000000";
    const pair = (ip: string, c: string) => fetch(`${url}api/pair`, { method: "POST", headers: { "content-type": "application/json", "x-superconductor": "1", "x-test-ip": ip }, body: JSON.stringify({ code: c, name: ip }) });
    for (let i = 0; i < 4; i++) assert.equal((await pair("203.0.113.5", wrong)).status, 401);
    assert.equal((await pair("203.0.113.5", code)).status, 429, "that caller waits now, even with the right code");
    assert.equal((await pair("198.51.100.8", code)).status, 200, "another caller is not blocked by it");
  } finally {
    await server.stop();
    await relay.close();
  }
});

test("radio over the relay: two instances on ether with the same station become live peers, seen by real IP", async () => {
  const relay = await fakeRelay();
  const a = instance("Superconductor on a", "red lantern sky");
  const b = instance("Superconductor on b", "red lantern sky");
  try {
    const aUrl = await onEther(a, relay);
    const bUrl = await onEther(b, relay);
    // A direct handshake through the relay.
    const r = await dial(aUrl.replace(/\/$/, ""), "red lantern sky");
    assert.ok(r.ok, JSON.stringify(r));
    const o = await r.session.request<{ status: number; body: { label: string } }>({ op: "overview" });
    assert.equal(o?.body.label, "Superconductor on a");
    // B's radio with A's ether address typed in: live, and B's own address is never dialed.
    const peers = new RadioPeers({ station: () => "red lantern sky", port: () => 7744, self: () => undefined, selfUrl: () => bUrl, label: () => "Superconductor on b", manual: () => [{ url: aUrl }, { url: bUrl }], tailnet: async () => ({ peers: [] }) });
    await peers.tick();
    const list = peers.peers();
    assert.equal(list.length, 1);
    assert.equal(list[0].state, "live");
    assert.equal(list[0].url, aUrl);
    assert.equal(list[0].label, "Superconductor on a");
    // A sees its callers by the IP the relay passed (here the fake relay's caller, 127.0.0.1), not the relay itself.
    const conns = a.radio.connections();
    assert.ok(conns.length >= 1);
    assert.ok(conns.every((c) => c.peer === "127.0.0.1"), JSON.stringify(conns));
    peers.stop();
  } finally {
    await a.stop();
    await b.stop();
    await relay.close();
  }
});
