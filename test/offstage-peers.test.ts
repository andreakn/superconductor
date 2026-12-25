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
    state: (hall) => ({ hall: `hall-${hall}`, halls: [], state: { features: [], chats: [], comments: [], visits: [], sidebar: { folders: [], children: {}, collapsed: [] } }, activity: [] }),
    view: () => emptyView(),
    send: () => ({ ok: true, value: undefined }),
    answerPermission: () => {},
    answerQuestion: () => {},
    interrupt: async () => {},
    wishRepos: async () => [],
    wishAgents: async () => ({ agents: [] }),
    addWish: async () => ({ ok: false, error: "no" }),
    invoke: async (channel, args) => (channel === "state:get" ? { from: name, args } : null),
    ...more,
  };
}

const sent: string[] = [];
const updates: string[] = [];
const looks: unknown[] = [];
const radioStarts: string[] = [];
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
    // B's window channels the update goes through (what A's radio invoke reaches).
    invoke: async (channel, args) => {
      if (channel === "state:get") return { from: "bee", args };
      if (channel === "app:updateStart") return (radioStarts.push("start"), null);
      if (channel === "app:updateStatus") return radioStarts.length ? { state: "running", startedAt: 1, log: ["pulling"] } : null;
      if (channel === "app:checkForUpdate") return { ok: true, value: { branch: "main", commit: "abc1234", behind: 1, ahead: 0, dirty: false, newer: [], commits: ["abc1234 News"], note: "" } };
      return null;
    },
    deskRoot: () => deskDir,
    setLook: (l) => void looks.push(l),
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
      invoke: (id, channel, args) => radio.invoke(id, channel, args),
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
  const root = await get(`peer/${slug}/`);
  assert.equal(root.status, 302);
  assert.equal(root.headers.get("location"), "phone/", "the peer sends it to its phone layout, relative: still under peer/<slug>/");
  const page = await get(`peer/${slug}/phone/`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /src=".\/assets\/index-abc.js"/, "the peer's own build");
  assert.match(html, /maximum-scale=1/, "for a phone");
  assert.equal((await get(`peer/${slug}/phone/assets/index-abc.js`)).status, 200);
  const st = (await (await get(`peer/${slug}/api/state?hall=x`)).json()) as { host: string; hall: string };
  assert.deepEqual([st.host, st.hall], ["bee", "hall-x"], "the peer's state, of the hall asked for");
  const o = (await (await get(`peer/${slug}/api/overview`)).json()) as { host: string; device: string; features: { name: string }[] };
  assert.equal(o.host, "bee");
  assert.equal(o.features[0].name, "bee");
  assert.equal(o.device, "Superconductor on ant (radio)", "the peer knows who drives it");
  const r = await post(`peer/${slug}/api/chats/c-bee/send`, { text: "hello from the phone" });
  assert.equal(r.status, 200);
  assert.deepEqual(sent, ["c-bee:hello from the phone"]);
  const echo = (await (await post(`peer/${slug}/api/invoke`, { channel: "state:get", args: [1] })).json()) as { value: { from: string } };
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
  assert.equal((await get("peer/000000000000/phone/")).headers.get("location"), "../../../", "its phone layout too");
});

test("B's page op still refuses api/update, and app:update through invoke", async () => {
  for (const method of ["GET", "POST"] as const) {
    const r = await radio.page(`127.0.0.1:${bPort}`, { method, path: "/api/update", headers: { "x-superconductor": "1" } });
    assert.equal(r.status, 403, `a forwarded ${method} page op is refused by the peer`);
  }
  assert.deepEqual(updates, [], "the peer never started an update through its page");
  // A's own page still answers for itself: A has no update dep here, so 404, never B's.
  assert.equal((await post("api/update", {})).status, 404);
  assert.deepEqual(updates, []);
  assert.equal((await post(`peer/${slug}/api/invoke`, { channel: "app:update", args: [] })).status, 403);
});

test("a peer's look is that machine's own: B's page op refuses api/look, and so does A's peer/<slug>/api/look", async () => {
  for (const method of ["GET", "POST"] as const) {
    const r = await radio.page(`127.0.0.1:${bPort}`, { method, path: "/api/look", headers: { "x-superconductor": "1", "content-type": "application/json" }, body: Buffer.from(JSON.stringify({ scheme: "ocean", theme: "dark" })).toString("base64") });
    assert.equal(r.status, 403, `a forwarded ${method} page op is refused by the peer`);
  }
  assert.equal((await post(`peer/${slug}/api/look`, { scheme: "ocean", theme: "dark" })).status, 403);
  assert.deepEqual(looks, [], "the peer's look never changed");
});

test("A updates a peer for its paired device over the radio's invoke channels", async () => {
  const before = (await (await get(`peer/${slug}/api/update?fetch=1`)).json()) as { count: number; commits: string[]; run: unknown };
  assert.equal(before.count, 1);
  assert.deepEqual(before.commits, ["abc1234 News"]);
  assert.equal(before.run, null);
  const r = await post(`peer/${slug}/api/update`, {});
  assert.equal(r.status, 200);
  assert.equal(((await r.json()) as { run: unknown }).run, null, "B's app:updateStart answers nothing; the page follows the status");
  assert.deepEqual(radioStarts, ["start"], "B's app:updateStart ran");
  const after = (await (await get(`peer/${slug}/api/update`)).json()) as { count: number; run: { state: string } };
  assert.equal(after.run.state, "running");
  assert.deepEqual(updates, [], "not through B's page");
});

test("an unpaired device, or one without the header, cannot update a peer", async () => {
  const n = radioStarts.length;
  const anon = await fetch(`${aBase}/peer/${slug}/api/update`, { method: "POST", headers: { "x-superconductor": "1" } });
  assert.equal(anon.status, 401);
  assert.equal((await fetch(`${aBase}/peer/${slug}/api/update`)).status, 401);
  assert.equal((await post(`peer/${slug}/api/update`, {}, {})).status, 403);
  assert.equal(radioStarts.length, n);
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
