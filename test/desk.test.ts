// Offstage's layouts: the desktop's own UI served to a paired device (phone/ and desk/), its calls (api/invoke, as a
// radio peer's: the same channels refused) and its events (api/events, the radio's feed).
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { emptyView } from "../src/shared/chat.ts";
import { deskFile, deskIndex, type RemoteDeps, RemoteServer } from "../src/main/core/remote.ts";
import { pairPage } from "../src/main/core/remote-pair.ts";
import { INVOKE_CHANNELS } from "../src/shared/api-channels.ts";

const dir = mkdtempSync(join(tmpdir(), "superconductor-desk-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const desk = join(dir, "renderer");
mkdirSync(join(desk, "assets"), { recursive: true });
const BUILT = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; frame-src linernotes:" />
    <title>Superconductor</title>
    <script type="module" crossorigin src="./assets/index-abc.js"></script>
  </head>
  <body><div id="root"></div></body>
</html>`;
writeFileSync(join(desk, "index.html"), BUILT);
writeFileSync(join(desk, "assets", "index-abc.js"), "console.log('the app');\n".repeat(200));
writeFileSync(join(dir, "secret.txt"), "not for the tablet");

const calls: [string, unknown[]][] = [];
const bareDeps: RemoteDeps = {
  dataDir: dir,
  label: "Superconductor on test",
  look: () => ({ scheme: "ocean", theme: "dark" }),
  overview: () => ({ features: [], tree: { folders: [], children: { root: [] }, collapsed: [] }, chats: [], wishesTab: false }),
  view: () => emptyView(),
  send: () => ({ ok: true, value: undefined }),
  answerPermission: () => {},
  answerQuestion: () => {},
  interrupt: async () => {},
  wishRepos: async () => [],
  wishAgents: async () => ({ agents: [] }),
  addWish: async () => ({ ok: false, error: "no" }),
};
const server = new RemoteServer({
  ...bareDeps,
  deskRoot: () => desk,
  invoke: async (channel, args) => {
    calls.push([channel, args]);
    if (channel === "run:summary") throw new Error("It broke.");
    if (channel === "chat:attach") return { ok: true, value: [`got ${(args[1] as { data: Uint8Array }[])[0].data.length} bytes`] };
    return { channel, echo: args, bytes: new Uint8Array([1, 2, 3]) };
  },
});
after(() => server.stop());

async function paired(): Promise<{ base: string; auth: Record<string, string> }> {
  const base = await server.start("lan", 0, "127.0.0.1");
  const { code } = server.newPairingCode();
  const r = await fetch(base + "api/pair", { method: "POST", headers: { "content-type": "application/json", "x-superconductor": "1" }, body: JSON.stringify({ code, name: "iPad" }) });
  const token = /sc_remote=([^;]+)/.exec(r.headers.get("set-cookie")!)![1];
  return { base, auth: { cookie: `sc_remote=${token}` } };
}
const invoke = (base: string, headers: Record<string, string>, body: unknown) =>
  fetch(base + "api/invoke", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

test("desk/ serves the desktop's UI to a paired device only, with a tablet's viewport, the desktop's look and scripts from itself only", async () => {
  const { base, auth } = await paired();
  const away = await fetch(base + "desk/", { redirect: "manual" });
  assert.equal(away.status, 302, "unpaired: to Offstage, which pairs");
  assert.equal(away.headers.get("location"), "../");
  assert.equal((await fetch(base + "desk/assets/index-abc.js")).status, 401);
  assert.equal((await fetch(base + "desk", { redirect: "manual", headers: auth })).headers.get("location"), "desk/", "relative, so it works under the ether's path");

  const page = await fetch(base + "desk/", { headers: auth });
  assert.equal(page.status, 200);
  const csp = page.headers.get("content-security-policy")!;
  assert.match(csp, /script-src 'self'(;|$)/, "no inline scripts");
  assert.match(csp, /connect-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  const html = await page.text();
  assert.doesNotMatch(html, /http-equiv="Content-Security-Policy"/, "the window's own CSP (linernotes: frames) is dropped");
  assert.match(html, /name="viewport" content="width=device-width/);
  assert.match(html, /<title>Offstage<\/title>/);
  assert.match(html, /name="superconductor-look" content="ocean dark"/);
  assert.match(html, /src=".\/assets\/index-abc.js"/, "the bundle is loaded relative to desk/");

  const js = await fetch(base + "desk/assets/index-abc.js", { headers: { ...auth, "accept-encoding": "gzip" } });
  assert.equal(js.status, 200);
  assert.match(js.headers.get("content-type")!, /javascript/);
  assert.match(js.headers.get("cache-control")!, /immutable/, "hashed names: kept");
  assert.equal(js.headers.get("content-encoding"), "gzip", "a few MB: gzipped on the wire");
  assert.match(await js.text(), /the app/);

  for (const bad of ["desk/../secret.txt", "desk/%2e%2e/secret.txt", "desk/..%2fsecret.txt", "desk/assets/missing.js"]) {
    assert.equal((await fetch(base + bad, { headers: auth })).status, 404, bad);
  }
});

test("phone/ is the same build for a phone: the root leads a paired device there, an unpaired one gets only the page that pairs", async () => {
  const { base, auth } = await paired();
  const go = async (path: string, headers: Record<string, string> = auth) => {
    const r = await fetch(base + path, { redirect: "manual", headers });
    return [r.status, r.headers.get("location")];
  };
  assert.deepEqual(await go(""), [302, "phone/"], "relative, so it works under the ether's path and peer/<slug>/");
  assert.deepEqual(await go("?layout=phone"), [302, "phone/?layout=phone"], "the query goes with it");
  assert.deepEqual(await go("phone"), [302, "phone/"]);
  const page = await fetch(base, { headers: auth });
  assert.equal(new URL(page.url).pathname, "/phone/");
  assert.match(page.headers.get("content-security-policy")!, /script-src 'self'(;|$)/, "no inline scripts");
  const html = await page.text();
  assert.match(html, /src=".\/assets\/index-abc.js"/);
  assert.match(html, /name="superconductor-look" content="ocean dark"/);
  const viewport = /<meta name="viewport" content="([^"]*)"/.exec(html)![1];
  assert.match(viewport, /maximum-scale=1(?![\d.])/, "iOS never zooms in on a focused field");
  assert.doesNotMatch(viewport, /user-scalable/, "pinch zoom stays available");
  assert.equal((await fetch(base + "phone/assets/index-abc.js", { headers: auth })).status, 200);
  assert.doesNotMatch(await (await fetch(base + "desk/", { headers: auth })).text(), /maximum-scale/, "the tablet's viewport is as it was");

  assert.deepEqual(await go("phone/", {}), [302, "../"], "unpaired: to the root, which pairs");
  assert.deepEqual(await go("phone/index.html", {}), [302, "../"]);
  assert.equal((await go("phone/assets/index-abc.js", {}))[0], 401);
  assert.equal((await go("api/state", {}))[0], 401);
  const root = await fetch(base, { redirect: "manual" });
  assert.equal(root.status, 200);
  assert.match(await root.text(), /<b>Pair this device<\/b>/);

  // A device revoked while its page is open: its calls answer 401, and its page leads back to pairing.
  server.revoke(server.devices().at(-1)!.id);
  assert.equal((await go("api/state"))[0], 401);
  assert.equal((await go("api/events?since=-1"))[0], 401);
  assert.equal((await go("phone/assets/index-abc.js"))[0], 401);
  assert.deepEqual(await go("phone/"), [302, "../"]);
  assert.equal((await go(""))[0], 200, "the page that pairs");
});

test("without a built renderer, phone/ says in words what to run", async () => {
  const bare = new RemoteServer({ ...bareDeps, dataDir: mkdtempSync(join(dir, "bare-")) });
  after(() => bare.stop());
  const base = await bare.start("lan", 0, "127.0.0.1");
  const auth = { cookie: `sc_remote=${bare.pair(bare.newPairingCode().code, "phone")!}` };
  const r = await fetch(base, { headers: auth });
  assert.equal(r.status, 404);
  assert.match(r.headers.get("content-type")!, /text\/plain/);
  assert.match(await r.text(), /npm run build/);
});

test("the pairing page pairs, and nothing else: no feature, chat or wish in it, no way to make markup; it takes #pair= and keeps #chat=", () => {
  const page = pairPage({ host: "test", lookAttrs: "", colorScheme: "light dark" });
  const script = /<script>([\s\S]*)<\/script>/.exec(page)![1];
  assert.doesNotThrow(() => new Function(script), "it lives in a template string: it still parses");
  assert.doesNotMatch(page, /innerHTML|insertAdjacentHTML|document\.write/);
  assert.deepEqual([...script.matchAll(/"(api\/[^"]*)"/g)].map((m) => m[1]), ["api/pair"], "the one route it calls");
  assert.doesNotMatch(page, /wish|feature|audition/i);

  // Run it: a QR code's link pairs at once, drops the code from the address, and goes on to the chat it names.
  const run = (hash: string, search = "") => {
    const seen = { posts: [] as unknown[], went: "", kept: "" };
    const els: Record<string, Record<string, unknown>> = {};
    const doc = { getElementById: (id: string) => (els[id] ??= { value: "", textContent: "" }) };
    const location = { hash, search, pathname: "/x/", replace: (to: string) => void (seen.went = to) };
    const history = { replaceState: (_s: unknown, _t: string, to: string) => void (seen.kept = to) };
    const fetch = async (_url: string, init: { body: string }) => (seen.posts.push(JSON.parse(init.body)), { ok: true, json: async () => ({}) });
    new Function("document", "location", "history", "navigator", "fetch", script)(doc, location, history, { userAgent: "iPhone" }, fetch);
    return { seen, els };
  };
  return (async () => {
    const qr = run("#pair=123456&chat=c-1", "?layout=phone");
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(qr.seen, { posts: [{ code: "123456", name: "iPhone" }], went: "phone/?layout=phone#chat=c-1", kept: "/x/?layout=phone#chat=c-1" });
    const typed = run("#chat=c-1");
    assert.deepEqual(typed.seen.posts, [], "without a code it waits for one");
    typed.els.code = Object.assign(typed.els.code ?? {}, { value: " 654321 " });
    (typed.els.pair.onsubmit as (e: unknown) => void)({ preventDefault() {} });
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(typed.seen.posts, [{ code: "654321", name: "" }]);
    assert.equal(typed.seen.went, "phone/#chat=c-1");
  })();
});

test("deskFile: files under the root only, of known types; deskIndex keeps the bundle and adds what a tablet needs", () => {
  assert.ok(deskFile(desk, "/"));
  assert.equal(deskFile(desk, "/../secret.txt"), null);
  assert.equal(deskFile(desk, "/..%2Fsecret.txt"), null);
  assert.equal(deskFile(desk, "/C:/Windows/win.ini"), null);
  assert.equal(deskFile(desk, "/assets\\index-abc.js"), null);
  writeFileSync(join(desk, "notes.txt"), "x");
  assert.equal(deskFile(desk, "/notes.txt"), null, "only the renderer's own file types");
  const out = deskIndex(BUILT, { scheme: "ember", theme: "system" });
  assert.match(out, /content="ember system"/);
  assert.ok(out.indexOf("charset") < out.indexOf('name="viewport"'), "the charset stays first");
  assert.equal(out.match(/<script/g)?.length, 1, "nothing inline is added");
});

test("api/invoke runs a window channel for a paired device, bytes both ways, and refuses what a radio peer may not call", async () => {
  const { base, auth } = await paired();
  const h = { ...auth, "x-superconductor": "1" };
  assert.equal((await invoke(base, { "x-superconductor": "1" }, { channel: "state:get", args: [] })).status, 401, "unpaired");
  assert.equal((await invoke(base, auth, { channel: "state:get", args: [] })).status, 403, "changes need the custom header");
  assert.equal((await fetch(base + "api/invoke", { headers: auth })).status, 405);

  calls.length = 0;
  const ok = await invoke(base, h, { channel: "docs:get", args: ["f1", { n: 1 }] });
  assert.equal(ok.status, 200);
  const j = (await ok.json()) as { value: { channel: string; echo: unknown[]; bytes: { $bytes: string } } };
  assert.equal(j.value.channel, "docs:get");
  assert.deepEqual(j.value.echo, ["f1", { n: 1 }]);
  assert.deepEqual(j.value.bytes, { $bytes: Buffer.from([1, 2, 3]).toString("base64") }, "bytes go back packed, as the radio packs them");

  const att = await invoke(base, h, { channel: "chat:attach", args: ["c1", [{ name: "shot.png", data: { $bytes: Buffer.from("hello").toString("base64") } }]] });
  assert.deepEqual(((await att.json()) as { value: unknown }).value, { ok: true, value: ["got 5 bytes"] }, "attachments arrive as bytes");

  for (const channel of ["term:list", "term:write", "shell:openPath", "apps:open", "remote:setEnabled", "radio:select", "halls:switch", "spotify:connect", "app:update", "chat:pickFiles", ""]) {
    const r = await invoke(base, h, { channel, args: [] });
    assert.equal(r.status, 403, channel);
  }
  assert.deepEqual(calls.map((c) => c[0]), ["docs:get", "chat:attach"], "nothing refused reached the handlers");

  const boom = await invoke(base, h, { channel: "run:summary", args: [] });
  assert.equal(boom.status, 500);
  assert.equal(((await boom.json()) as { error: string }).error, "It broke.");
});

test("api/events is the radio's feed for a paired device: reset at first, then what was published since, waiting for it", async () => {
  const { base, auth } = await paired();
  assert.equal((await fetch(base + "api/events?since=-1")).status, 401);
  const first = (await (await fetch(base + "api/events?since=-1", { headers: auth })).json()) as { seq: number; reset?: boolean };
  assert.equal(first.reset, true);
  const later = fetch(base + `api/events?since=${first.seq}`, { headers: auth }).then((r) => r.json() as Promise<{ seq: number; events: unknown[] }>);
  setTimeout(() => server.publish({ kind: "window", channel: "todolist:changed", args: [] }), 50);
  const got = await later;
  assert.deepEqual(got.events, [{ kind: "window", channel: "todolist:changed", args: [] }]);
  assert.equal(got.seq, first.seq + 1);
});

/** The members of the window's API (shared/types.ts), by name. */
function apiMembers(): string[] {
  const src = readFileSync(new URL("../src/shared/types.ts", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("export type SuperconductorApi = {"));
  const block = body.slice(0, body.indexOf("\n};"));
  return [...block.matchAll(/^  ([a-zA-Z]+)\??[(:]/gm)].map((m) => m[1]);
}

test("one table of channels: every API member is a channel in the table or the preload's own, and the browser's API has it too", () => {
  const preload = readFileSync(new URL("../src/preload/index.ts", import.meta.url), "utf8");
  const web = readFileSync(new URL("../src/renderer/src/webapi.ts", import.meta.url), "utf8");
  const members = apiMembers();
  assert.ok(members.length > 250, "the API was read");
  const inTable = new Set(Object.keys(INVOKE_CHANNELS));
  for (const m of members) {
    if (m === "browser") continue;
    const own = new RegExp(`^  ${m}: `, "m");
    assert.ok(inTable.has(m) || own.test(preload), `the preload has ${m}`);
    assert.ok(inTable.has(m) || own.test(web) || new RegExp(`^    ${m}[:,]`, "m").test(web), `the browser's API has ${m}`);
  }
  for (const m of inTable) assert.ok(members.includes(m), `${m} is in the API`);
});
