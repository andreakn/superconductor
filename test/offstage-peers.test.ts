// Offstage drives the other instances on its radio station: a device paired with A opens peer/<slug>/ and gets
// B's own page and API, forwarded over A's radio session with B; B's page events reach it through A's stream.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { gunzipSync } from "node:zlib";
import { emptyView } from "../src/shared/chat.ts";
import { RadioPeers } from "../src/main/core/radio-peers.ts";
import { peerSlug, type RemoteDeps, type RemoteOverview, RemoteServer } from "../src/main/core/remote.ts";

const STATION = "red lantern sky";
const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

function overviewOf(name: string): RemoteOverview {
  return {
    features: [{ id: `f-${name}`, name, pane: "features" }],
    wishesTab: false,
    tree: { folders: [], children: { root: [`f:f-${name}`] }, collapsed: [] },
    chats: [{ id: `c-${name}`, featureId: `f-${name}`, title: "Fix it", agent: "Claude", running: false, waiting: false }],
  };
}
function deps(name: string, more: Partial<RemoteDeps> = {}): RemoteDeps {
  const dataDir = mkdtempSync(join(tmpdir(), `superconductor-offstage-${name}-`));
  dirs.push(dataDir);
  return {
    dataDir,
    label: `Superconductor on ${name}`,
    station: () => STATION,
    overview: () => overviewOf(name),
    view: () => emptyView(),
    send: () => ({ ok: true, value: undefined }),
    answerPermission: () => {},
    answerQuestion: () => {},
    interrupt: async () => {},
    wishRepos: async () => [],
    wishAgents: async () => ({ agents: [] }),
    addWish: async () => ({ ok: false, error: "no" }),
    invoke: async (channel, args) => (channel === "echo" ? { from: name, args } : null),
    ...more,
  };
}

const sent: string[] = [];
const updates: string[] = [];
// B's built renderer (the desktop layout): an index and a hashed asset big enough to be gzipped on the wire.
const deskDir = mkdtempSync(join(tmpdir(), "superconductor-offstage-desk-"));
dirs.push(deskDir);
mkdirSync(join(deskDir, "assets"));
writeFileSync(join(deskDir, "index.html"), `<!doctype html><html><head><title>Superconductor</title><script type="module" crossorigin src="./assets/index-abc.js"></script></head><body></body></html>`);
const ASSET = Buffer.from("console.log('the app on bee');\n".repeat(200) + "åøæ");
writeFileSync(join(deskDir, "assets", "index-abc.js"), ASSET);
const b = new RemoteServer(
  deps("bee", {
    send: (chatId, text) => (sent.push(`${chatId}:${text}`), { ok: true, value: undefined }),
    deskRoot: () => deskDir,
    update: {
      info: async () => ({ branch: "main", ahead: 0, dirty: false, newer: [], commits: [], note: "" }) as never,
      start: () => (updates.push("start"), undefined),
      status: () => null,
    },
  }),
);
after(() => b.stop());
const bBase = await b.start("lan", 0, "127.0.0.1");
const bPort = Number(new URL(bBase).port);

const radio = new RadioPeers({ station: () => STATION, port: () => bPort, self: () => undefined, label: () => "Superconductor on ant", manual: () => [{ address: "127.0.0.1", port: bPort }], tailnet: async () => ({ peers: [] }) });
const a = new RemoteServer(
  deps("ant", {
    peers: {
      list: () => radio.peers().map((p) => ({ id: p.id, label: p.label ?? p.name, state: p.state })),
      page: (id, req) => radio.page(id, req),
      follow: (id, onBatch, onLost) => radio.follow(id, onBatch, onLost),
    },
  }),
);
after(() => a.stop());
const aBase = (await a.start("lan", 0, "127.0.0.1")).replace(/\/$/, "");
await radio.tick();
const slug = peerSlug(`127.0.0.1:${bPort}`);

// A device paired with A (and only with A).
const { code } = a.newPairingCode();
const paired = await fetch(`${aBase}/api/pair`, { method: "POST", headers: { "content-type": "application/json", "x-superconductor": "1" }, body: JSON.stringify({ code, name: "phone" }) });
const cookie = String(paired.headers.get("set-cookie")).split(";")[0];
const get = (path: string, headers: Record<string, string> = {}) => fetch(`${aBase}/${path}`, { headers: { cookie, ...headers }, redirect: "manual" });
const post = (path: string, body: unknown, headers: Record<string, string> = { "x-superconductor": "1" }) =>
  fetch(`${aBase}/${path}`, { method: "POST", headers: { cookie, "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

test("the instance picker lists the peers on the station, and says which one is shown", async () => {
  const root = (await (await get("api/peers")).json()) as { base: string; current: string | null; host: string; radio: boolean; peers: { id: string; host: string; state: string }[] };
  assert.equal(root.base, "");
  assert.equal(root.current, null);
  assert.equal(root.host, "ant");
  assert.equal(root.radio, true);
  assert.deepEqual(root.peers, [{ id: slug, label: "Superconductor on bee", host: "bee", state: "live" }]);
  const there = (await (await get(`peer/${slug}/api/peers`)).json()) as { base: string; current: string | null; host: string };
  assert.deepEqual([there.base, there.current, there.host], ["../../", slug, "ant"], "answered by A itself: the way back, and A's own peers");
});

test("a paired device gets the peer's own page and API through this instance", async () => {
  const page = await get(`peer/${slug}/`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<title>Offstage · bee<\/title>/, "the peer's page, with its name");
  const o = (await (await get(`peer/${slug}/api/overview`)).json()) as { host: string; device: string; features: { name: string }[] };
  assert.equal(o.host, "bee");
  assert.equal(o.features[0].name, "bee");
  assert.equal(o.device, "Superconductor on ant (radio)", "the peer knows who drives it");
  const r = await post(`peer/${slug}/api/chats/c-bee/send`, { text: "hello from the phone" });
  assert.equal(r.status, 200);
  assert.deepEqual(sent, ["c-bee:hello from the phone"]);
  const echo = (await (await post(`peer/${slug}/api/invoke`, { channel: "echo", args: [1] })).json()) as { value: { from: string } };
  assert.equal(echo.value.from, "bee", "the desktop layout's calls run on the peer");
});

test("unpaired devices, missing headers, pairing and chains are refused", async () => {
  const anon = await fetch(`${aBase}/peer/${slug}/api/overview`);
  assert.equal(anon.status, 401, "a device not paired here gets nothing of the peer");
  const anonPage = await fetch(`${aBase}/peer/${slug}/`, { redirect: "manual" });
  assert.equal(anonPage.status, 302);
  assert.equal(anonPage.headers.get("location"), "../../", "sent to pair with this instance");
  assert.equal((await post(`peer/${slug}/api/chats/c-bee/send`, { text: "x" }, {})).status, 403, "changes need the custom header");
  assert.equal((await post(`peer/${slug}/api/pair`, { code: "123456" })).status, 404, "no pairing with the peer through here");
  assert.equal((await get(`peer/${slug}/peer/${slug}/api/overview`)).status, 404, "one hop only");
  assert.equal((await get("peer/000000000000/api/overview")).status, 404, "an unknown peer");
  const gone = await get("peer/000000000000/");
  assert.equal(gone.status, 302, "an unknown peer's page goes back home");
  assert.equal(gone.headers.get("location"), "../../");
});

test("a peer's own controls stay its own: updating and restarting it is refused through the radio", async () => {
  const r = await post(`peer/${slug}/api/update`, {});
  assert.equal(r.status, 403);
  assert.deepEqual(updates, [], "the peer never started an update");
  assert.equal((await get(`peer/${slug}/api/update`)).status, 403, "not even its status");
  // A's own page still does (it is A's window's device, as ever): A has no update dep here, so 404, never B's.
  assert.equal((await post("api/update", {})).status, 404);
  assert.deepEqual(updates, []);
  // The same radio call B refuses on the window's channels.
  assert.equal((await post(`peer/${slug}/api/invoke`, { channel: "app:update", args: [] })).status, 403);
});

test("the desktop layout through a peer: its page, a gzipped asset's bytes, and its events", async () => {
  const page = await get(`peer/${slug}/desk/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type")!, /text\/html/);
  assert.match(page.headers.get("content-security-policy")!, /script-src 'self'/);
  assert.match(await page.text(), /src=".\/assets\/index-abc.js"/);

  // Raw bytes (fetch would unzip them): status, encoding and the compressed body must come through intact.
  const raw = await new Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }>((resolve, reject) => {
    const req = request(`${aBase}/peer/${slug}/desk/assets/index-abc.js`, { headers: { cookie, "accept-encoding": "gzip" } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
  assert.equal(raw.status, 200);
  assert.equal(raw.headers["content-encoding"], "gzip");
  assert.match(String(raw.headers["content-type"]), /javascript/);
  assert.match(String(raw.headers["cache-control"]), /immutable/);
  assert.deepEqual(gunzipSync(raw.body), ASSET, "the asset's bytes, byte for byte");

  const plain = await get(`peer/${slug}/desk/assets/index-abc.js`, { "accept-encoding": "identity" });
  assert.equal(plain.headers.get("content-encoding"), null);
  assert.deepEqual(Buffer.from(await plain.arrayBuffer()), ASSET);

  // The peer's events as a long poll, over the radio: a first call is told to start again from its cursor.
  const ev = (await (await get(`peer/${slug}/api/events?since=-1`)).json()) as { seq: number; events: unknown[]; reset?: boolean };
  assert.equal(ev.reset, true);
  assert.deepEqual(ev.events, []);
  assert.equal(typeof ev.seq, "number");
});

test("the peer's page events reach the device through this instance's stream", async () => {
  const ctl = new AbortController();
  const r = await fetch(`${aBase}/peer/${slug}/api/stream`, { headers: { cookie }, signal: ctl.signal });
  assert.equal(r.status, 200);
  const reader = r.body!.getReader();
  const seen: string[] = [];
  const until = async (want: RegExp) => {
    const dec = new TextDecoder();
    const deadline = Date.now() + 10_000;
    while (!want.test(seen.join("")) && Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      seen.push(dec.decode(value));
    }
    return seen.join("");
  };
  await until(/: hi/);
  // Following starts with a reset (no event); then a notice on the peer comes through.
  await new Promise((res) => setTimeout(res, 300));
  b.notify({ chatId: "c-bee" });
  assert.match(await until(/data: \{"chatId":"c-bee"\}/), /data: \{"chatId":"c-bee"\}/);
  ctl.abort();
});
