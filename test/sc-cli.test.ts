// scripts/sc.mjs, the CLI over Offstage's API (docs/api.md): run as its own process against a real RemoteServer on
// 127.0.0.1, its calls going through the same allow-list and argument check as the app's (dispatchGuarded).
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { emptyView } from "../src/shared/chat.ts";
import { RemoteServer, type RemoteOverview } from "../src/main/core/remote.ts";
import { dispatchGuarded, type HandlerEntry, handlerEntry } from "../src/main/core/remote-guard.ts";
import { REMOTE_ALLOWED } from "../src/shared/remote-api.ts";

const CLI = join(import.meta.dirname, "..", "scripts", "sc.mjs");
const dir = mkdtempSync(join(tmpdir(), "superconductor-sc-"));
const home = join(dir, "home");
const configFile = join(home, ".config", "superconductor", "sc.json");
after(() => rmSync(dir, { recursive: true, force: true }));

const overview: RemoteOverview = {
  features: [
    { id: "f-1", name: "rap-god", title: "A documented HTTP API", pane: "features", status: "review", prs: [{ repo: "app", state: "OPEN", checks: "passing" }] },
    { id: "f-2", name: "hey-jude", title: "Something else", pane: "features" },
  ],
  tree: { folders: [], children: { root: [] }, collapsed: [] },
  chats: [
    { id: "c-repo", featureId: "f-1", title: "app", repo: "app", agent: "claude", running: true, waiting: false },
    { id: "c-central", featureId: "f-1", title: "Conductor", agent: "claude", running: false, waiting: true },
  ],
  wishesTab: false,
};

const calls: [string, unknown[]][] = [];
const wishes: { repo: string; title: string; body: string }[] = [];
const handlers = new Map<string, HandlerEntry>(
  Object.entries({
    "feature:create": (_e: unknown, input: { title?: string }) => ({ ok: true, value: { id: "f-3", name: "bohemian-rhapsody", title: input.title } }),
    "chat:send": (_e: unknown, chatId: string) => (chatId === "c-repo" || chatId === "c-central" ? { ok: true } : { ok: false, error: "Unknown chat." }),
    "state:get": () => ({ features: [] }),
  }).map(([ch, fn]) => [ch, handlerEntry(ch, fn)]),
);
const server = new RemoteServer({
  dataDir: dir,
  label: "Superconductor on test",
  overview: () => overview,
  view: () => emptyView(),
  send: () => ({ ok: true, value: undefined }),
  answerPermission: () => {},
  answerQuestion: () => {},
  interrupt: async () => {},
  wishRepos: async () => ["app"],
  wishAgents: async () => ({ agents: [] }),
  addWish: async (repo, title, body) => {
    wishes.push({ repo, title, body });
    return { ok: true, value: { number: 42, url: `https://github.com/o/${repo}/issues/42` } };
  },
  invoke: (channel, args) => {
    calls.push([channel, args]);
    return dispatchGuarded(handlers, channel, args, "test");
  },
});
let base = "";
before(async () => {
  base = await server.start("lan", 0, "127.0.0.1");
});
after(() => server.stop());

/** Runs the CLI with a home of its own (and the given environment); its exit code and output. */
function sc(args: string[], env: Record<string, string> = {}, input?: string): Promise<{ code: number; out: string; err: string }> {
  return new Promise((done) => {
    const child = execFile(
      process.execPath,
      [CLI, ...args],
      { env: { PATH: process.env.PATH ?? "", HOME: home, USERPROFILE: home, ...env }, timeout: 20_000 },
      (e, out, err) => done({ code: e ? (typeof e.code === "number" ? e.code : 1) : 0, out, err }),
    );
    child.stdin?.end(input ?? "");
  });
}

test("pair: a wrong code exits non-zero with the server's message; the right one keeps url and token", async () => {
  server.newPairingCode();
  const wrong = await sc(["pair", base, "000000x"]);
  assert.equal(wrong.code, 1);
  assert.match(wrong.err, /That code is wrong or has expired/);
  assert.equal(existsSync(configFile), false);

  const { code } = server.newPairingCode();
  const ok = await sc(["pair", base.replace(/\/$/, ""), code, "--name", "laptop agent"]);
  assert.equal(ok.code, 0, ok.err);
  const cfg = JSON.parse(readFileSync(configFile, "utf8")) as { url: string; token: string };
  assert.equal(cfg.url, base);
  assert.ok(cfg.token.length > 20);
  assert.ok(server.device(cfg.token), "the token is a paired device's");
  assert.equal(server.devices().at(-1)?.name, "laptop agent");
  if (process.platform !== "win32") assert.equal(statSync(configFile).mode & 0o777, 0o600);
});

test("status lists the overview's features and chats, and the raw JSON with --json", async () => {
  const r = await sc(["status"]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /rap-god {2}A documented HTTP API {2}\[review\] {2}PRs: app open\/passing/);
  assert.match(r.out, /hey-jude/);
  assert.match(r.out, /c-central {2}waiting {2}rap-god \(central\)/);
  assert.match(r.out, /c-repo {2}running {2}rap-god\/app/);
  const j = await sc(["status", "--json"]);
  assert.deepEqual(
    (JSON.parse(j.out) as RemoteOverview).features.map((f) => f.name),
    ["rap-god", "hey-jude"],
  );
});

test("feature new invokes feature:create with the title, repos, text and size", async () => {
  calls.length = 0;
  const r = await sc(["feature", "new", "Dark mode", "--repo", "app", "--repo=site", "--text", "Make it dark", "--size", "sketch"]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(calls, [["feature:create", [{ title: "Dark mode", repos: ["app", "site"], text: "Make it dark", size: "sketch" }]]]);
  assert.match(r.out, /bohemian-rhapsody \(id f-3\)/);
  const bad = await sc(["feature", "new", "x", "--size", "huge"]);
  assert.equal(bad.code, 2, "a usage error");
});

test("wish add posts to /api/wishes and prints the issue's number and URL", async () => {
  const bodyFile = join(dir, "body.md");
  writeFileSync(bodyFile, "From a file.");
  const r = await sc(["wish", "add", "app", "Faster builds", "--body-file", bodyFile]);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(wishes.at(-1), { repo: "app", title: "Faster builds", body: "From a file." });
  assert.match(r.out, /#42: https:\/\/github\.com\/o\/app\/issues\/42/);
  const refused = await sc(["wish", "add", "nope", "x"]);
  assert.equal(refused.code, 1);
  assert.match(refused.err, /Wishes cannot be added to that repo\./);
});

test("chat send invokes chat:send with (chatId, text); a feature's name or id means its central chat; - reads stdin", async () => {
  calls.length = 0;
  assert.equal((await sc(["chat", "send", "c-repo", "run", "the", "tests"])).code, 0);
  assert.equal((await sc(["chat", "send", "rap-god", "what", "next?"])).code, 0);
  assert.equal((await sc(["chat", "send", "f-1", "-"], {}, "from stdin\n")).code, 0);
  assert.deepEqual(calls, [
    ["chat:send", ["c-repo", "run the tests"]],
    ["chat:send", ["c-central", "what next?"]],
    ["chat:send", ["c-central", "from stdin\n"]],
  ]);
  const none = await sc(["chat", "send", "no-such", "hi"]);
  assert.equal(none.code, 1);
  assert.match(none.err, /No chat or feature "no-such"/);
});

test("SC_URL and SC_TOKEN override the file; without a token the server's Not paired. comes back", async () => {
  const unpaired = await sc(["status"], { SC_CONFIG: join(dir, "none.json"), SC_URL: base });
  assert.equal(unpaired.code, 1);
  assert.match(unpaired.err, /Not paired\./);
  const { token } = JSON.parse(readFileSync(configFile, "utf8")) as { token: string };
  const viaEnv = await sc(["status"], { SC_CONFIG: join(dir, "none.json"), SC_URL: base, SC_TOKEN: token });
  assert.equal(viaEnv.code, 0, viaEnv.err);
  const noUrl = await sc(["status"], { SC_CONFIG: join(dir, "none.json") });
  assert.equal(noUrl.code, 1);
  assert.match(noUrl.err, /Not paired: run sc pair/);
});

test("invoke: an allowed channel answers; one off the list is refused (403); bad arguments are refused before the handler", async () => {
  const ok = await sc(["invoke", "state:get"]);
  assert.equal(ok.code, 0, ok.err);
  assert.deepEqual(JSON.parse(ok.out), { features: [] });
  calls.length = 0;
  const refused = await sc(["invoke", "term:create", '["f-1"]']);
  assert.equal(refused.code, 1);
  assert.match(refused.err, /only works on the machine Superconductor runs on/);
  assert.deepEqual(calls, [], "never reaches the app");
  const badArgs = await sc(["invoke", "chat:send", '["c-repo"]']);
  assert.equal(badArgs.code, 1);
  assert.match(badArgs.err, /Refused: bad arguments/);
});

test("usage errors exit 2; help exits 0", async () => {
  assert.equal((await sc(["frobnicate"])).code, 2);
  assert.equal((await sc(["status", "--nope"])).code, 2);
  assert.equal((await sc(["invoke", "state:get", "{not json"])).code, 2);
  const help = await sc(["help"]);
  assert.equal(help.code, 0);
  assert.match(help.out, /sc pair <url> <code>/);
});

test("docs/api.md names only channels on the allow-list (and lists the local-only ones as refused)", () => {
  const doc = readFileSync(join(import.meta.dirname, "..", "docs", "api.md"), "utf8");
  // The section on what is refused is the only place a channel off the list may be named.
  const [listed, rest = ""] = doc.split("<!-- local-only -->");
  const [refused, after = ""] = rest.split("<!-- /local-only -->");
  const channels = (s: string) => [...s.matchAll(/`([a-z][a-zA-Z]*:[a-z][a-zA-Z]*)`/g)].map((m) => m[1]);
  const named = [...channels(listed), ...channels(after)];
  assert.ok(named.length > 100, "the doc lists the allowed channels");
  for (const c of named) assert.ok(REMOTE_ALLOWED.has(c), `docs/api.md names ${c}, which is not in REMOTE_ALLOWED`);
  for (const c of channels(refused)) assert.ok(!REMOTE_ALLOWED.has(c), `docs/api.md calls ${c} local-only, but it is allowed`);
});
