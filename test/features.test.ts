// Features against real git repos (and a fake Jira).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import type { ResolvedLocalConfig } from "../src/main/core/config.ts";
import { applyHall } from "../src/main/core/config.ts";
import { ClaudeProvider } from "../src/main/core/agents/claude.ts";
import { Chats } from "../src/main/core/chats.ts";
import { checkRepo, Features, hasKey, scanRepos } from "../src/main/core/features.ts";
import { GitHub } from "../src/main/core/github.ts";
import { DEFAULT_HALL_ID, hallPaths } from "../src/main/core/halls.ts";
import { HallStores } from "../src/main/core/hallstores.ts";
import { LocalSync } from "../src/main/core/localsync.ts";
import type { Jira } from "../src/main/core/jira.ts";
import { archivePath, Store } from "../src/main/core/store.ts";
import { SONGS } from "../src/shared/songs.ts";
import { featureMetrics } from "../src/shared/linernotes.ts";
import { branchTag } from "../src/main/core/naming.ts";
import { superconductorInstructions } from "../src/main/core/mcp.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-feat-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();

/** A repo with an origin, cloned into tmp/code/<name>. */
function makeRepo(name: string, files: Record<string, string>) {
  const origin = join(tmp, "origins", name);
  sh(tmp, "init", "-q", "-b", "main", origin);
  for (const [f, c] of Object.entries(files)) {
    mkdirSync(dirname(join(origin, f)), { recursive: true });
    writeFileSync(join(origin, f), c);
  }
  sh(origin, "add", ".");
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", "init");
  const clone = join(tmp, "code", name);
  sh(tmp, "clone", "-q", origin, clone);
  return clone;
}

let web: string;
let api: string;
before(() => {
  const gitignore = ".env*\n*.local.*\nsetup.txt\n";
  web = makeRepo("web", {
    "README.md": "web\n",
    ".gitignore": gitignore,
    ".devtools/config.json": JSON.stringify({ setup: "echo port=$DEVTOOLS_PORT > setup.txt", copy: [".env"] }),
  });
  writeFileSync(join(web, ".env"), "SECRET=1\n");
  api = makeRepo("api", { "README.md": "api\n", ".gitignore": gitignore });
});

function config(over: Partial<ResolvedLocalConfig> = {}): ResolvedLocalConfig {
  return {
    featuresRoot: join(tmp, "features"),
    archiveRoot: join(tmp, "archive"),
    branchPrefix: "superconductor",
    repos: [{ name: "web", path: web }, { name: "api", path: api }],
    jira: { level: "off" },
    defaultAgent: "claude",
    defaultMode: "bypassPermissions",
    lines: {},
    ...over,
  };
}

/** A GitHub whose gh finds no PRs. */
const noPrs = () => new GitHub(async (_f, args) => (args[1] === "list" ? "[]" : ""));

const settled = (store: Store) => () => store.get().features.every((f) => f.repos.every((r) => r.setup !== "running"));
async function until(fn: () => boolean) {
  for (let i = 0; i < 400 && !fn(); i++) await new Promise((r) => setTimeout(r, 25));
  assert.ok(fn(), "timed out");
}

test("a feature is a station folder with a worktree per repo on fresh, untracked branches", async () => {
  const store = new Store(join(tmp, "s1", "state.json"));
  const features = new Features(store, config(), join(tmp, "s1", "logs"));
  const r = await features.create({ repos: ["web", "api"] });
  assert.ok(r.ok, !r.ok ? r.error : "");
  const f = r.value;
  assert.equal(f.folder, join(tmp, "features", f.name));
  assert.ok(existsSync(join(f.folder, ".context")));
  assert.deepEqual(f.repos.map((x) => [x.name, x.path, x.branch]), [
    ["web", join(f.folder, "web"), `superconductor/${f.name}-${branchTag(f.id)}`],
    ["api", join(f.folder, "api"), `superconductor/${f.name}-${branchTag(f.id)}`],
  ]);
  for (const x of f.repos) {
    assert.equal(sh(x.path, "branch", "--show-current"), x.branch);
    assert.equal(x.baseRef, "origin/main");
    assert.throws(() => sh(x.path, "rev-parse", "--abbrev-ref", "@{upstream}"), "must not track origin/main");
  }
  assert.equal(readFileSync(join(f.folder, "web", ".env"), "utf8"), "SECRET=1\n");
  await until(settled(store));
  assert.equal(readFileSync(join(f.folder, "web", "setup.txt"), "utf8").trim(), `port=${f.port}`);
  assert.equal(features.scriptEnv(f.id, "api").DEVTOOLS_PORT, String(f.port + 10));
  assert.equal(features.scriptEnv(f.id).DEVTOOLS_FEATURE_PATH, f.folder);

  const second = await features.create({ repos: ["api"] });
  assert.ok(second.ok);
  assert.notEqual(second.value.name, f.name);
  assert.equal(second.value.port, f.port + 100);
});

test("a feature is starting from the moment it is listed until its first chat is made, so the window makes none beside it", async () => {
  const store = new Store(join(tmp, "s-starting", "state.json"));
  const features = new Features(store, config(), join(tmp, "s-starting", "logs"));
  const chats = new Chats(store, join(tmp, "s-starting"), { claude: new ClaudeProvider(() => assert.fail("no session is started")) }, () => {});
  // What the window could see at any time: a feature with no chat that is not said to be starting gets one from it.
  const bare: string[] = [];
  store.subscribe(() => {
    const s = store.get();
    for (const f of s.features) if (!f.starting && !s.chats.some((c) => c.featureId === f.id)) bare.push(f.name);
  });
  const r = await features.create({ repos: ["web", "api"] });
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(features.get(r.value.id)?.starting, true);
  assert.ok(chats.create(r.value.id).ok);
  assert.equal("starting" in features.get(r.value.id)!, false);
  await until(settled(store));
  assert.deepEqual(bare, []);
});

test("a feature whose making failed, or was cut off by a quit, is not starting any more; a wish's goes on", async () => {
  const store = new Store(join(tmp, "s-starting2", "state.json"));
  const features = new Features(store, config({ repos: [{ name: "web", path: web }, { name: "gone", path: join(tmp, "code", "gone") }] }), join(tmp, "s-starting2", "logs"));
  assert.equal((await features.create({ repos: ["gone"] })).ok, false);
  assert.deepEqual(store.get().features.map((f) => f.starting), [undefined]);

  const cut = await features.create({});
  const wish = await features.create({});
  const paused = await features.create({});
  assert.ok(cut.ok && wish.ok && paused.ok);
  const run = { repo: "web", title: "", url: "", line: "", rounds: 0, startedAt: "", updatedAt: "" };
  store.update((s) => ({
    ...s,
    wishRuns: [
      { ...run, key: "web#1", number: 1, stage: "triaging", featureId: wish.value.id },
      { ...run, key: "web#2", number: 2, stage: "needs-human", featureId: paused.value.id },
    ],
  }));
  features.endStarting();
  assert.equal(features.get(cut.value.id)?.starting, undefined);
  assert.equal(features.get(wish.value.id)?.starting, true);
  assert.equal(features.get(paused.value.id)?.starting, undefined);
});

test("repos can be added later; archive keeps branches and folder, restore brings worktrees back", async () => {
  const store = new Store(join(tmp, "s2", "state.json"));
  const features = new Features(store, config(), join(tmp, "s2", "logs"));
  const r = await features.create({ repos: ["api"] });
  assert.ok(r.ok);
  const add = await features.addRepo(r.value.id, "web");
  assert.ok(add.ok, !add.ok ? add.error : "");
  assert.equal((await features.addRepo(r.value.id, "web")).ok, false);
  await until(settled(store));
  const f = features.get(r.value.id)!;
  writeFileSync(join(f.folder, "api", "work.txt"), "wip\n");
  sh(join(f.folder, "api"), "add", "work.txt");
  sh(join(f.folder, "api"), "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", "wip");

  assert.ok((await features.archive(f.id)).ok);
  assert.equal(existsSync(join(f.folder, "api")), false);
  assert.ok(existsSync(f.folder));
  assert.ok(sh(api, "branch", "--list", f.repos[0].branch));
  const back = await features.restore(f.id);
  assert.ok(back.ok, !back.ok ? back.error : "");
  assert.equal(readFileSync(join(f.folder, "api", "work.txt"), "utf8").replace(/\r\n/g, "\n"), "wip\n");
  await until(settled(store));
});

test("required Jira: no task, no feature; a repo's subtask comes with its PR, its key then into its branch", async () => {
  const created: string[] = [];
  let n = 100;
  const fake = {
    issue: async (key: string) => ({ key, summary: "Checkout v2", status: "To Do", type: "Story", url: "" }),
    createTask: async (_p: string, s: string) => (created.push(`task:${s}`), `ABC-${n++}`),
    createSubtask: async (parent: string, s: string) => (created.push(`${parent}>${s}`), `ABC-${n++}`),
  } as unknown as Jira;
  const store = new Store(join(tmp, "s3", "state.json"));
  const cfg = config({ jira: { level: "required", project: "ABC" } });
  const features = new Features(store, cfg, join(tmp, "s3", "logs"), () => fake);

  assert.equal((await features.create({ repos: ["web"] })).ok, false);
  const r = await features.create({ repos: ["web", "api"], jira: { key: "https://x.atlassian.net/browse/ABC-1" } });
  assert.ok(r.ok, !r.ok ? r.error : "");
  // No subtasks yet: a repo that never ships (dropped, say) leaves none behind.
  assert.deepEqual(created, []);
  assert.equal(readFileSync(join(r.value.folder, "jira.txt"), "utf8"), "ABC-1\n");
  assert.deepEqual(r.value.repos.map((x) => x.branch), [`superconductor/ABC-1-${r.value.name}`, `superconductor/ABC-1-${r.value.name}`]);

  // web's PR is about to open: its subtask now, its key into its (unpushed) branch; api is left alone.
  const prs = await features.subtasksForPrs(r.value.id, ["web"]);
  assert.ok(prs.ok, !prs.ok ? prs.error : "");
  assert.deepEqual(created, ["ABC-1>web: Checkout v2"]);
  assert.deepEqual(prs.value.created, ["ABC-100"]);
  assert.deepEqual(features.jiraOf(r.value.id), { task: "ABC-1", subtasks: { web: "ABC-100" } });
  assert.deepEqual(features.get(r.value.id)!.repos.map((x) => x.branch), [`superconductor/ABC-100-${r.value.name}`, `superconductor/ABC-1-${r.value.name}`]);
  // Asked again (autopilot asking twice): nothing new.
  assert.deepEqual((await features.subtasksForPrs(r.value.id, ["web"])).ok && created.length, 1);

  // One repo: the task is its issue, no subtask even with its PR.
  const made = await features.create({ repos: ["api"], jira: { create: "Brand new" } });
  assert.ok(made.ok, !made.ok ? made.error : "");
  assert.ok((await features.subtasksForPrs(made.value.id, ["api"])).ok);
  assert.deepEqual(features.jiraOf(made.value.id), { task: "ABC-101", subtasks: {} });
  await until(settled(store));
});

test("linking a task later: its key into each branch (a pushed one pushed again under it); subtasks come with the PRs", async () => {
  let n = 7;
  const fake = {
    issue: async (key: string) => ({ key, summary: "Thing", status: "", type: "", url: "" }),
    createSubtask: async () => `ABC-${n++}`,
  } as unknown as Jira;
  const store = new Store(join(tmp, "s4", "state.json"));
  const features = new Features(store, config({ jira: { level: "optional" } }), join(tmp, "s4", "logs"), () => fake, noPrs());
  const r = await features.create({ repos: ["api", "web"], title: "  Checkout v2 " });
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.value.title, "Checkout v2");
  assert.equal(r.value.status, "planning", "a new feature starts in planning (it moves on by itself)");
  assert.deepEqual(r.value.statusLog?.map((c) => [c.status, c.by]), [["planning", "auto"]]);
  assert.equal(r.value.repos[0].branch, `superconductor/${r.value.name}-${branchTag(r.value.id)}`);
  // web gets pushed before the task is linked
  const web = r.value.repos[1];
  sh(web.path, "push", "-q", "-u", "origin", web.branch);

  assert.equal((await features.setTask(r.value.id, "nope")).ok, false);
  const linked = await features.setTask(r.value.id, "ABC-5");
  assert.ok(linked.ok, !linked.ok ? linked.error : "");
  assert.deepEqual(linked.value.created, [], "no PRs yet, so no subtasks");
  assert.deepEqual(linked.value.renamed.map((x) => [x.repo, x.to]), [["api", `superconductor/ABC-5-${r.value.name}`]]);
  assert.deepEqual(linked.value.skipped, []);
  assert.deepEqual(linked.value.repushed, [{ repo: "web", from: web.branch, to: `superconductor/ABC-5-${r.value.name}` }]);
  assert.deepEqual(features.jiraOf(r.value.id), { task: "ABC-5", subtasks: {} });

  // Both PRs about to open: their subtasks, and the keys into the branches (web's pushed again).
  const prs = await features.subtasksForPrs(r.value.id, ["api", "web"]);
  assert.ok(prs.ok, !prs.ok ? prs.error : "");
  assert.deepEqual(prs.value.created, ["ABC-7", "ABC-8"]);
  assert.deepEqual(prs.value.renamed.map((x) => [x.repo, x.to]), [["api", `superconductor/ABC-7-${r.value.name}`]]);
  assert.deepEqual(prs.value.repushed, [{ repo: "web", from: `superconductor/ABC-5-${r.value.name}`, to: `superconductor/ABC-8-${r.value.name}` }]);
  const api = features.get(r.value.id)!.repos[0];
  assert.equal(sh(api.path, "branch", "--show-current"), `superconductor/ABC-7-${r.value.name}`);
  assert.deepEqual(features.jiraOf(r.value.id), { task: "ABC-5", subtasks: { api: "ABC-7", web: "ABC-8" } });

  assert.ok(features.setDetails(r.value.id, { status: "review", title: "" }).ok);
  assert.equal(features.get(r.value.id)!.status, "review");
  assert.equal(features.get(r.value.id)!.title, undefined);
  await until(settled(store));
});

test("a repo's own Jira key, linked by hand without a feature task, goes into its branch, pushed or not", async () => {
  const store = new Store(join(tmp, "s-own-key", "state.json"));
  const features = new Features(store, config({ jira: { level: "optional" } }), join(tmp, "s-own-key", "logs"), () => null, noPrs());
  const r = await features.create({ repos: ["api", "web"] });
  assert.ok(r.ok, !r.ok ? r.error : "");
  const web = r.value.repos[1];
  sh(web.path, "push", "-q", "-u", "origin", web.branch);

  assert.equal((await features.setSubtask(r.value.id, "api", "nope")).ok, false);
  const api = await features.setSubtask(r.value.id, "api", "https://x.atlassian.net/browse/ABC-42");
  assert.ok(api.ok, !api.ok ? api.error : "");
  assert.deepEqual(api.value.renamed.map((x) => [x.repo, x.to]), [["api", `superconductor/ABC-42-${r.value.name}`]]);
  const now = features.get(r.value.id)!.repos[0];
  assert.equal(now.branch, `superconductor/ABC-42-${r.value.name}`);
  assert.equal(sh(now.path, "branch", "--show-current"), now.branch);

  const pushed = await features.setSubtask(r.value.id, "web", "ABC-43");
  assert.ok(pushed.ok, !pushed.ok ? pushed.error : "");
  const moved = `superconductor/ABC-43-${r.value.name}`;
  assert.deepEqual(pushed.value.repushed, [{ repo: "web", from: web.branch, to: moved }]);
  assert.equal(features.get(r.value.id)!.repos[1].branch, moved);
  assert.deepEqual(features.jiraOf(r.value.id), { subtasks: { api: "ABC-42", web: "ABC-43" } });

  assert.ok((await features.setSubtask(r.value.id, "web", null)).ok);
  assert.deepEqual(features.jiraOf(r.value.id), { subtasks: { api: "ABC-42" } });
  await until(settled(store));
});

test("scripts come from the config, with the repo's .devtools/config.json adding to them", () => {
  const store = new Store(join(tmp, "s6", "state.json"));
  const cfg = config({
    repos: [
      { name: "web", path: web, scripts: { run: [{ name: "dev", command: "npm run dev" }] } },
      { name: "api", path: api, scripts: { setup: "dotnet restore", run: [{ name: "run", command: "dotnet run" }] } },
    ],
  });
  const features = new Features(store, cfg, join(tmp, "s6", "logs"));
  // web's .devtools/config.json has a setup script and no run script
  assert.deepEqual(features.scriptsFor("web", web), { setup: "echo port=$DEVTOOLS_PORT > setup.txt", archive: undefined, run: [{ name: "dev", command: "npm run dev" }] });
  mkdirSync(join(api, ".devtools"), { recursive: true });
  writeFileSync(join(api, ".devtools", "config.json"), JSON.stringify({ setup: "ignored: the config has one", run: "make serve" }));
  assert.deepEqual(features.scriptsFor("api", api), {
    setup: "dotnet restore",
    archive: undefined,
    run: [
      { name: "run", command: "dotnet run" },
      { name: "config.json", command: "make serve" },
    ],
  });
  rmSync(join(api, ".devtools"), { recursive: true });
});

test("local files: each repo's patterns pick the gitignored files to bring; copy again overwrites", async () => {
  // In the main checkouts: gitignored files of different kinds.
  writeFileSync(join(web, ".env.local"), "WEB_LOCAL=1\n");
  writeFileSync(join(web, "app.local.yaml"), "x: 1\n");
  writeFileSync(join(api, ".env"), "API=1\n");
  writeFileSync(join(api, "secrets.local.json"), "{}\n");
  const store = new Store(join(tmp, "s5", "state.json"));
  const cfg = config({
    repos: [
      { name: "web", path: web }, // no patterns: the defaults (.env*, *.local.*), plus .devtools/config.json's ".env"
      { name: "api", path: api, localFiles: [".env", "!*.local.*"] },
    ],
  });
  const features = new Features(store, cfg, join(tmp, "s5", "logs"));
  const r = await features.create({ repos: ["web", "api"] });
  assert.ok(r.ok, !r.ok ? r.error : "");
  const [w, a] = r.value.repos;
  assert.deepEqual(w.copied, [".env", ".env.local", "app.local.yaml"]);
  assert.deepEqual(a.copied, [".env"]);
  assert.ok(existsSync(join(w.path, "app.local.yaml")));
  assert.equal(existsSync(join(a.path, "secrets.local.json")), false);

  writeFileSync(join(api, ".env"), "API=2\n");
  const again = await features.copyLocalFilesAgain(r.value.id, "api");
  assert.ok(again.ok && again.value.join() === ".env");
  assert.equal(readFileSync(join(a.path, ".env"), "utf8"), "API=2\n");
  await until(settled(store));

  // Copying again leaves what is known of the files it did not copy: one deleted in the main checkout does not pass for one made here.
  writeFileSync(join(web, "gone.local.txt"), "1");
  writeFileSync(join(web, "left.local.txt"), "1");
  assert.ok((await features.copyLocalFilesAgain(r.value.id, "web")).ok);
  rmSync(join(web, "gone.local.txt"));
  rmSync(join(web, "left.local.txt"));
  const sync = new LocalSync({ store, patterns: (repo, root) => features.localFilePatterns(repo, root) });
  const webRepo = () => features.get(r.value.id)!.repos[0];
  const all = () => sync.check(() => true);
  await all();
  assert.ok((await sync.sync(r.value.id, "web", ["left.local.txt"], "keep")).ok);
  const before = webRepo();
  assert.deepEqual(before.localDrift, [{ path: "gone.local.txt", change: "source-deleted" }]);
  assert.ok((await features.copyLocalFilesAgain(r.value.id, "web")).ok);
  assert.deepEqual(webRepo().localBase, before.localBase);
  assert.deepEqual(webRepo().localKept, before.localKept);
  await all();
  assert.deepEqual(webRepo().localDrift, [{ path: "gone.local.txt", change: "source-deleted" }]);

  // Archived and restored: the copies went with the worktree, so they are offered as new, not as deleted here.
  assert.ok((await features.archive(r.value.id)).ok);
  assert.ok((await features.restore(r.value.id)).ok);
  await until(settled(store));
  await all();
  assert.deepEqual(webRepo().localDrift?.map((d) => `${d.path} ${d.change}`), [".env new", ".env.local new", "app.local.yaml new"]);
});

test("a feature can start with no repos and get them later", async () => {
  const store = new Store(join(tmp, "s7", "state.json"));
  const features = new Features(store, config(), join(tmp, "s7", "logs"));
  const r = await features.create({ title: "Just an idea" });
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.deepEqual(r.value.repos, []);
  assert.ok(existsSync(r.value.folder));
  assert.ok((await features.addRepo(r.value.id, "api")).ok);
  await until(settled(store));
});

test("repos are found by folder and by scanning a parent folder", async () => {
  const c = await checkRepo(join(web));
  assert.ok(c.ok && c.value.name === "web");
  assert.equal((await checkRepo(tmp)).ok, false);
  assert.deepEqual(scanRepos(join(tmp, "code")).map((r) => r.name), ["api", "web"]);
});

test("lines: a feature never mixes them; repos on no line go anywhere; a feature takes its first repo's line", async () => {
  const store = new Store(join(tmp, "s9", "state.json"));
  // web is a customer's, api is on no line, mine is on the Personal line (same checkout, another name).
  const repos = [
    { name: "web", path: web, line: "Acme" },
    { name: "api", path: api },
    { name: "mine", path: api, line: "Personal" },
  ];
  const features = new Features(store, config({ repos }), join(tmp, "s9", "logs"));

  const a = await features.create({ title: "No line chosen" });
  assert.ok(a.ok);
  assert.ok((await features.addRepo(a.value.id, "api")).ok, "a repo on no line keeps the feature on no line");
  assert.equal(features.get(a.value.id)?.line, undefined);
  assert.ok((await features.addRepo(a.value.id, "web")).ok);
  assert.equal(features.get(a.value.id)?.line, "Acme", "taken from its first repo on a line");
  const mixed = await features.addRepo(a.value.id, "mine");
  assert.ok(!mixed.ok && /mine plays in the Personal orchestra, and this feature is played by Acme/.test(mixed.error));

  const b = await features.create({ line: "Personal", repos: ["web"] });
  assert.ok(!b.ok && /web plays in the Acme orchestra/.test(b.error));
  const c = await features.create({ line: "Personal" });
  assert.ok(c.ok && c.value.line === "Personal");
  assert.ok(!features.setDetails(a.value.id, { line: "Personal" }).ok, "web is in it, and on Acme");
  assert.ok(features.setDetails(c.value.id, { line: null }).ok);
  assert.equal(features.get(c.value.id)?.line, undefined);
  await until(settled(store));
});

test("a feature on a line with its own folder and branch prefix uses them", async () => {
  const store = new Store(join(tmp, "s10", "state.json"));
  const lineRoot = join(tmp, "acme-features");
  const features = new Features(
    store,
    config({ repos: [{ name: "web", path: web, line: "Acme" }, { name: "api", path: api }], lines: { Acme: { featuresRoot: lineRoot, branchPrefix: "feature" } } }),
    join(tmp, "s10", "logs"),
  );
  const r = await features.create({ repos: ["web"] });
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.value.line, "Acme", "no line chosen: the first repo's");
  assert.equal(r.value.folder, join(lineRoot, r.value.name));
  assert.match(r.value.repos[0].branch, /^feature\//);
  const plain = await features.create({ repos: ["api"] });
  assert.ok(plain.ok && plain.value.folder.startsWith(join(tmp, "features")) && plain.value.repos[0].branch.startsWith("superconductor/"));
  await until(settled(store));
});

test("a feature remembers which components of a repo it touches", async () => {
  const store = new Store(join(tmp, "s11", "state.json"));
  const features = new Features(store, config(), join(tmp, "s11", "logs"));
  const r = await features.create({ repos: ["api"] });
  assert.ok(r.ok);
  assert.ok(features.setComponents(r.value.id, "api", [" orders", "stock", "orders", ""]).ok);
  assert.deepEqual(features.get(r.value.id)?.components, { api: ["orders", "stock"] });
  assert.ok(!features.setComponents(r.value.id, "web", ["x"]).ok, "web is not in it");
  assert.ok(features.setComponents(r.value.id, "api", null).ok);
  assert.equal(features.get(r.value.id)?.components, undefined, "all of them again");
  assert.deepEqual(features.get(r.value.id)?.componentsBy, { api: "agent" }, "all, by the agent's choice: the suggestion no longer applies");
  await until(settled(store));
});

test("who chose a repo's components is kept, re-suggesting forgets the choice, and each change is logged", async () => {
  const { readLog } = await import("../src/main/core/docs.ts");
  const store = new Store(join(tmp, "s11b", "state.json"));
  const features = new Features(store, config(), join(tmp, "s11b", "logs"));
  const r = await features.create({ repos: ["api"] });
  assert.ok(r.ok);
  const id = r.value.id;
  assert.ok(features.setComponents(id, "api", ["cri"], "user", []).ok);
  assert.deepEqual(features.get(id)?.components, { api: ["cri"] });
  assert.deepEqual(features.get(id)?.componentsBy, { api: "user" });
  assert.ok(features.setComponents(id, "api", ["cri"], "user").ok, "the same choice again");
  assert.ok(features.setComponents(id, "api", ["cri", "301-1"], "agent").ok);
  assert.deepEqual(features.get(id)?.components, { api: ["301-1", "cri"] });
  assert.deepEqual(features.get(id)?.componentsBy, { api: "agent" });
  assert.ok(features.setComponents(id, "api", null, null, ["301-1", "cri"]).ok);
  assert.equal(features.get(id)?.components, undefined);
  assert.equal(features.get(id)?.componentsBy, undefined, "back to the suggestion");
  const notes = readLog(r.value.folder)
    .map((e) => `${e.from}: ${e.text}`)
    .filter((t) => t.includes("api: "));
  assert.deepEqual(notes, [
    "user: api: tracking cri (was: all).",
    "superconductor: api: tracking 301-1, cri (was: cri), set by the agent.",
    "superconductor: api: back to the suggested components (was: 301-1, cri).",
  ]);
  await until(settled(store));
});

test("continuing an archived feature: its repos on fresh branches, line, title, Jira task and subtasks, files and chats' history", async () => {
  const { readArchived } = await import("../src/main/core/archived.ts");
  const store = new Store(join(tmp, "s12", "state.json"));
  const features = new Features(store, config({ jira: { level: "optional" } }), join(tmp, "s12", "logs"));
  // An archive folder as retire() writes it.
  const dest = join(tmp, "archive12", "2026-11-01_10-00_oslo");
  mkdirSync(join(dest, "chats"), { recursive: true });
  mkdirSync(join(dest, "briefs"), { recursive: true });
  const old = { id: "old1", name: "oslo", title: "Gift receipts", folder: "/gone", createdAt: "2026-10-30T09:00:00Z", archived: false, port: 41000, repos: [{ name: "web", source: web, path: "/gone/web", branch: "superconductor/ABC-2-oslo", baseRef: "origin/main", setup: "done" }, { name: "legacy", source: "/x", path: "/gone/legacy", branch: "b", baseRef: "main", setup: "done" }] };
  writeFileSync(join(dest, "feature.json"), JSON.stringify({ feature: old, archivedAt: "2026-11-01T10:00:00Z", chats: [{ id: "c1", featureId: "old1", title: "Gift receipts", agent: "claude" }], closedPrs: [] }));
  writeFileSync(join(dest, "jira.txt"), "ABC-1\nweb: ABC-2\nlegacy: ABC-3\n");
  writeFileSync(join(dest, "brief.md"), "# Gift receipts\n");
  writeFileSync(join(dest, "plan.md"), "- [x] cart toggle\n- [ ] receipt PDF\n");
  writeFileSync(join(dest, "briefs", "web.md"), "the toggle\n");
  writeFileSync(join(dest, "log.md"), "- 2026-10-30 09:00 web: started\n");
  writeFileSync(join(dest, "chats", "01-gift-receipts.md"), "# Gift receipts\n\n## You\n\nAdd a toggle\n");
  writeFileSync(join(dest, "chats", "01-gift-receipts.jsonl"), `${JSON.stringify({ t: "user", id: "u1", text: "Add a toggle", at: "x" })}\n`);
  const a = readArchived(dest)!;

  const r = await features.continueFrom(a, { repos: ["web", "legacy"] });
  assert.ok(r.ok, !r.ok ? r.error : "");
  const f = r.value;
  assert.notEqual(f.name, "oslo", "a new station");
  assert.equal(f.title, "Gift receipts");
  assert.deepEqual(f.continuedFrom, { name: "oslo", folder: dest, archivedAt: "2026-11-01T10:00:00Z" });
  assert.deepEqual(f.repos.map((x) => x.name), ["web"], "legacy is not configured here");
  assert.equal(f.repos[0].branch, `superconductor/ABC-2-${f.name}`, "the subtask's key in a fresh branch");
  assert.deepEqual(features.jiraOf(f.id), { task: "ABC-1", subtasks: { web: "ABC-2" } });
  assert.equal(readFileSync(join(f.folder, "plan.md"), "utf8"), "- [x] cart toggle\n- [ ] receipt PDF\n");
  assert.equal(readFileSync(join(f.folder, "briefs", "web.md"), "utf8"), "the toggle\n");
  assert.equal(readFileSync(join(f.folder, "history", "01-gift-receipts.md"), "utf8"), "# Gift receipts\n\n## You\n\nAdd a toggle\n");
  assert.match(readFileSync(join(f.folder, "log.md"), "utf8"), /web: started[\s\S]*superconductor: Continues oslo \(archived 2026-11-01/);
  await until(settled(store));
});

test("a task for a feature made without one: created in the project, linked, its key into the branch (one repo: no subtask)", async () => {
  const created: string[] = [];
  let n = 500;
  const fake = {
    issue: async (key: string) => ({ key, summary: "Gift receipts", status: "To Do", type: "Story", url: "" }),
    createTask: async (p: string, s: string) => (created.push(`task ${p}:${s}`), `ABC-${n++}`),
    createSubtask: async (parent: string, s: string) => (created.push(`${parent}>${s}`), `ABC-${n++}`),
  } as unknown as Jira;
  const store = new Store(join(tmp, "s13", "state.json"));
  const features = new Features(store, config({ jira: { level: "optional", project: "ABC" } }), join(tmp, "s13", "logs"), () => fake);
  const f = await features.create({ repos: ["web"], title: "Gift receipts" });
  assert.ok(f.ok && !features.jiraOf(f.value.id).task);
  assert.equal((await features.createTask(f.value.id, "  ")).ok, false);
  const r = await features.createTask(f.value.id, "Gift receipts");
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.value.task, "ABC-500");
  assert.deepEqual(created, ["task ABC:Gift receipts"]);
  assert.deepEqual(features.jiraOf(f.value.id), { task: "ABC-500", subtasks: {} });
  assert.equal(features.get(f.value.id)?.repos[0].branch, `superconductor/ABC-500-${f.value.name}`, "not pushed: the branch carries the key");
  await until(settled(store));
});

test("a description that starts with a key links that task, if Jira knows it", async () => {
  const fake = {
    issue: async (key: string) => {
      if (key !== "SHOP-8259") throw new Error(`Jira: HTTP 404 (Issue does not exist)`);
      return { key, summary: "Feature toggle", status: "To Do", type: "Story", url: "" };
    },
    createSubtask: async () => "SHOP-9000",
  } as unknown as Jira;
  const store = new Store(join(tmp, "s14", "state.json"));
  const features = new Features(store, config({ jira: { level: "expected", project: "SHOP" } }), join(tmp, "s14", "logs"), () => fake);
  const a = await features.create({ text: "SHOP-8259 Feature toggle for the orders API", repos: ["web"] });
  assert.ok(a.ok, !a.ok ? a.error : "");
  assert.equal(features.jiraOf(a.value.id).task, "SHOP-8259");
  const b = await features.create({ text: "UTF-8 everywhere" });
  assert.ok(b.ok, !b.ok ? b.error : "");
  assert.equal(features.jiraOf(b.value.id).task, undefined, "not an issue: no task, and no failure");
  await until(settled(store));
});

test("a feature made from a Jira task starts with what the task says as its brief; an encore keeps its own", async () => {
  const issue = { key: "SHOP-1", summary: "Gift receipts", description: "Print them without prices.", status: "To Do", type: "Task", url: "https://j/browse/SHOP-1" };
  const fake = { issue: async (key: string) => ({ ...issue, key, ...(key === "SHOP-2" ? { description: undefined } : {}) }) } as unknown as Jira;
  const store = new Store(join(tmp, "s-brief", "state.json"));
  const features = new Features(store, config({ jira: { level: "optional" } }), join(tmp, "s-brief", "logs"), () => fake, noPrs());
  const make = async (input: Parameters<Features["create"]>[0]) => {
    const r = await features.create(input);
    assert.ok(r.ok, !r.ok ? r.error : "");
    return r.value;
  };
  const f = await make({ repos: [], jira: { key: "SHOP-1" } });
  const brief = readFileSync(join(f.folder, "brief.md"), "utf8");
  assert.match(brief, /^# SHOP-1: Gift receipts\n\nRead from Jira .*\n\n> Print them without prices\.\n$/);
  assert.match(superconductorInstructions(f), /The task's text, as Jira had it when the feature was made, is in brief\.md/);
  assert.ok(existsSync(join((await make({ text: "SHOP-1 with a barcode", repos: [] })).folder, "brief.md")), "a description that starts with the key too");
  const bare = await make({ repos: [], jira: { key: "SHOP-2" } });
  assert.equal(existsSync(join(bare.folder, "brief.md")), false, "no description: no brief");
  assert.doesNotMatch(superconductorInstructions(bare), /The task's text/);

  // Carried on: the brief as it was worked out since, and what the user held.
  writeFileSync(join(f.folder, "brief.md"), "# Our own brief\n");
  const src = { id: f.id, name: f.name, folder: f.folder, archivedAt: "2026-12-01T00:00:00Z", createdAt: f.createdAt, repos: [], chats: [], closedPrs: [], jiraTrack: { "SHOP-1": { held: true as const, stage: "done" as const, status: "In Test" }, "SHOP-7": { stage: "done" as const } } };
  const again = await features.continueFrom(src, { repos: [] });
  assert.ok(again.ok, !again.ok ? again.error : "");
  assert.equal(readFileSync(join(again.value.folder, "brief.md"), "utf8"), "# Our own brief\n");
  assert.deepEqual(again.value.jiraTrack, { "SHOP-1": { held: true, status: "In Test" } });
});

test("manual Jira status: the user moves the feature's task and subtasks; anything else is refused", async () => {
  const moved: string[] = [];
  const jiraOfLine: (string | undefined)[] = [];
  const offered = [{ id: "11", name: "Send to test", status: "In Test", category: "indeterminate" }];
  const fake = {
    issue: async (key: string) => ({ key, summary: "Gift receipts", status: "To Do", type: "Task", url: "" }),
    transitions: async () => offered,
    transition: async (key: string, id: string) => {
      if (id !== "11") throw new Error("Jira no longer offers that status");
      moved.push(key);
      return "In Test";
    },
  } as unknown as Jira;
  let connected = true;
  const store = new Store(join(tmp, "s-manual", "state.json"));
  const cfg = (over: Partial<ResolvedLocalConfig> = {}) => config({ jira: { level: "optional" }, lines: { Hand: { jiraStatus: "manual" }, Auto: {} }, ...over });
  const features = new Features(store, cfg(), join(tmp, "s-manual", "logs"), (line) => (jiraOfLine.push(line), connected ? fake : null), noPrs());
  const make = async (line?: string) => {
    const r = await features.create({ repos: [], ...(line ? { line } : {}), jira: { key: "ABC-1" } });
    assert.ok(r.ok, !r.ok ? r.error : "");
    writeFileSync(join(r.value.folder, "jira.txt"), "ABC-1\nweb: ABC-2\n");
    return r.value;
  };
  const refused = async (id: string, key: string, why: RegExp) => {
    for (const r of [await features.jiraMoves(id, key), await features.setJiraStatus(id, key, "11"), await features.giveBackJira(id, key)]) assert.match(r.ok ? "not refused" : r.error, why);
  };
  const hand = await make("Hand");
  jiraOfLine.length = 0;
  assert.deepEqual(await features.jiraMoves(hand.id, "ABC-1"), { ok: true, value: offered });
  assert.deepEqual(await features.setJiraStatus(hand.id, "ABC-1", "11"), { ok: true, value: "In Test" });
  assert.deepEqual(await features.setJiraStatus(hand.id, "ABC-2", "11"), { ok: true, value: "In Test" });
  assert.deepEqual(moved, ["ABC-1", "ABC-2"]);
  assert.deepEqual(jiraOfLine, ["Hand", "Hand", "Hand"], "the Jira of the feature's orchestra");
  const stale = await features.setJiraStatus(hand.id, "ABC-1", "99");
  assert.match(stale.ok ? "" : stale.error, /no longer offers/);

  moved.length = 0;
  await refused("nope", "ABC-1", /Unknown or archived/);
  await refused(hand.id, "ABC-3", /ABC-3 is not an issue of this feature/);
  await refused((await make("Auto")).id, "ABC-1", /automatic in the Auto orchestra/);
  await refused((await make()).id, "ABC-1", /automatic without an orchestra/);
  connected = false;
  await refused(hand.id, "ABC-1", /Jira is not set up/);
  connected = true;
  features.setConfig(cfg({ jira: { level: "off" } }));
  await refused(hand.id, "ABC-1", /Jira is off/);
  features.setConfig(cfg());
  store.update((s) => ({ ...s, features: s.features.map((f) => (f.id === hand.id ? { ...f, archived: true } : f)) }));
  await refused(hand.id, "ABC-1", /Unknown or archived/);
  assert.deepEqual(moved, []);
});

test("a feature linked to a Jira task is known by it: key and summary kept for the sidebar", async () => {
  const store = new Store(join(tmp, "s-task", "state.json"));
  const jira = { issue: async (key: string) => ({ key, summary: "Retry the cart lock", status: "To Do", type: "Task", url: "" }) } as unknown as Jira;
  const features = new Features(store, { ...config(), jira: { level: "optional", site: "s", email: "e" } }, join(tmp, "s-task", "logs"), () => jira);
  const r = await features.create({ repos: [], jira: { key: "SHOP-8261" } });
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.deepEqual(r.value.jiraTask, { key: "SHOP-8261", summary: "Retry the cart lock" });
  // Unlinked, then linked to another: the summary follows when Jira answers.
  await features.setTask(r.value.id, null);
  assert.equal(features.get(r.value.id)!.jiraTask, undefined);
  await features.setTask(r.value.id, "SHOP-9000");
  await until(() => features.get(r.value.id)!.jiraTask?.summary === "Retry the cart lock");
  assert.equal(features.get(r.value.id)!.jiraTask!.key, "SHOP-9000");
  // An overview without a summary (Jira not reachable) keeps the one known.
  features.noteTask(r.value.id, { key: "SHOP-9000" });
  assert.equal(features.get(r.value.id)!.jiraTask!.summary, "Retry the cart lock");
});

test("taking over a branch checked out in another worktree moves that worktree in, uncommitted work and all", async () => {
  const store = new Store(join(tmp, "s-take", "state.json"));
  const features = new Features(store, config({ jira: { level: "optional", site: "s", email: "e" } }), join(tmp, "s-take", "logs"), () => null);
  // Elsewhere on this machine (another tool's worktree): a branch with a Jira key, work in progress.
  const elsewhere = join(tmp, "elsewhere", "bergen-api");
  sh(api, "worktree", "add", "-q", "-b", "caboose/SHOP-8312-bergen", elsewhere, "origin/main");
  writeFileSync(join(elsewhere, "wip.txt"), "not committed\n");
  writeFileSync(join(elsewhere, ".env.local"), "LOCAL=1\n");
  const r = await features.create({ repos: ["api"], from: { api: { branch: "caboose/SHOP-8312-bergen" } } });
  assert.ok(r.ok, !r.ok ? r.error : "");
  const repo = features.get(r.value.id)!.repos[0];
  assert.equal(repo.branch, "caboose/SHOP-8312-bergen", "never renamed");
  assert.ok(repo.adopted?.movedFrom?.replace(/\\/g, "/").endsWith("elsewhere/bergen-api"), String(repo.adopted?.movedFrom));
  assert.equal(repo.setup, "none", "already set up where it was");
  assert.ok(!existsSync(elsewhere), "moved, not copied");
  assert.equal(readFileSync(join(repo.path, "wip.txt"), "utf8"), "not committed\n");
  assert.equal(readFileSync(join(repo.path, ".env.local"), "utf8"), "LOCAL=1\n");
  assert.equal(sh(repo.path, "branch", "--show-current"), "caboose/SHOP-8312-bergen");
  assert.equal(features.get(r.value.id)!.jiraTask?.key, "SHOP-8312", "the key in its name links the task");
  // Linking another task never renames a taken-over branch.
  await features.setTask(r.value.id, "SHOP-1");
  assert.equal(features.get(r.value.id)!.repos[0].branch, "caboose/SHOP-8312-bergen");
});

test("taking over a branch only on origin checks it out tracking origin; a main checkout's branch is refused", async () => {
  const origin = join(tmp, "origins", "web");
  sh(origin, "switch", "-q", "-c", "theirs/fix");
  writeFileSync(join(origin, "fix.txt"), "their fix\n");
  sh(origin, "add", ".");
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", "their fix");
  sh(origin, "switch", "-q", "main");
  const store = new Store(join(tmp, "s-take2", "state.json"));
  const features = new Features(store, config(), join(tmp, "s-take2", "logs"));
  const pr = { number: 7, title: "Their fix", author: "someone", base: "main", fork: false, url: "u", mine: false };
  const r = await features.create({ repos: ["web"], from: { web: { branch: "theirs/fix", pr } } });
  assert.ok(r.ok, !r.ok ? r.error : "");
  const repo = features.get(r.value.id)!.repos[0];
  assert.equal(readFileSync(join(repo.path, "fix.txt"), "utf8").replace(/\r\n/g, "\n"), "their fix\n");
  assert.equal(sh(repo.path, "rev-parse", "--abbrev-ref", "@{upstream}"), "origin/theirs/fix", "pushes land in their PR");
  assert.deepEqual(repo.adopted, { pr: 7, author: "someone", byOther: true });
  assert.equal(repo.baseRef, "origin/main");
  // The main checkout has main: it is never moved.
  const again = await features.create({ repos: ["web"], from: { web: { branch: "main" } } });
  assert.ok(!again.ok && /main checkout/.test(again.error), again.ok ? "" : again.error);
  // Already in a feature here: said so.
  const twice = await features.create({ repos: ["web"], from: { web: { branch: "theirs/fix" } } });
  assert.ok(!twice.ok && /already in the feature/.test(twice.error));
  await until(settled(store)); // its setup script, before the folder is removed (Windows)
});

test("a repo dropped by archiving keeps its branch and can be revived; dropped by deleting, its branch is gone", async () => {
  const store = new Store(join(tmp, "s-drop", "state.json"));
  const features = new Features(store, config(), join(tmp, "s-drop", "logs"));
  const r = await features.create({ repos: ["web", "api"] });
  assert.ok(r.ok, !r.ok ? r.error : "");
  await until(settled(store));
  const id = r.value.id;
  const api0 = features.get(id)!.repos.find((x) => x.name === "api")!;
  writeFileSync(join(api0.path, "work.txt"), "committed work\n");
  sh(api0.path, "add", ".");
  sh(api0.path, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", "work");

  const dropped = await features.dropRepo(id, "api", "archive", 12);
  assert.ok(dropped.ok, !dropped.ok ? dropped.error : "");
  const f = features.get(id)!;
  assert.deepEqual(f.repos.map((x) => x.name), ["web"]);
  assert.equal(f.dropped?.[0].branch, api0.branch);
  assert.equal(f.dropped?.[0].pr, 12);
  await until(() => !existsSync(api0.path));
  assert.equal(sh(api, "branch", "--list", api0.branch).replace(/^[*+ ]+/, ""), api0.branch, "the branch is kept");

  const back = await features.addRepo(id, "api", { branch: api0.branch, revive: true });
  assert.ok(back.ok, !back.ok ? back.error : "");
  const revived = features.get(id)!;
  assert.equal(revived.dropped, undefined, "no longer an orphan");
  assert.equal(readFileSync(join(api0.path, "work.txt"), "utf8").replace(/\r\n/g, "\n"), "committed work\n", "on its branch, as it was");
  assert.equal(revived.repos.find((x) => x.name === "api")!.baseRef, api0.baseRef);

  const web0 = revived.repos.find((x) => x.name === "web")!;
  await until(settled(store));
  const gone = await features.dropRepo(id, "web", "delete");
  assert.ok(gone.ok);
  assert.equal(features.get(id)!.dropped, undefined, "deleted: not kept as an orphan");
  assert.equal(sh(web, "branch", "--list", web0.branch), "", "its branch is deleted");
});

test("a taken-over branch pushed under another name gets origin's name, the one its PR has", async () => {
  const store = new Store(join(tmp, "s-name", "state.json"));
  const features = new Features(store, config(), join(tmp, "s-name", "logs"));
  const elsewhere = join(tmp, "elsewhere", "renamed-api");
  sh(api, "worktree", "add", "-q", "-b", "caboose/stanghelle", elsewhere, "origin/main");
  writeFileSync(join(elsewhere, "fix.txt"), "fix\n");
  sh(elsewhere, "add", ".");
  sh(elsewhere, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", "fix");
  sh(elsewhere, "push", "-q", "-u", "origin", "caboose/stanghelle:fix/SHOP-7937-refresh");
  const r = await features.create({ repos: ["api"], from: { api: { branch: "caboose/stanghelle" } } });
  assert.ok(r.ok, !r.ok ? r.error : "");
  const repo = features.get(r.value.id)!.repos[0];
  assert.equal(repo.branch, "fix/SHOP-7937-refresh");
  assert.equal(sh(repo.path, "branch", "--show-current"), "fix/SHOP-7937-refresh");
  assert.equal(sh(repo.path, "rev-parse", "--abbrev-ref", "@{upstream}"), "origin/fix/SHOP-7937-refresh");
});

test("custom models: a feature's own models instead of a profile; one replaces the other", async () => {
  const store = new Store(join(tmp, "s-custom", "state.json"));
  const features = new Features(store, config(), join(tmp, "s-custom", "logs"));
  const own = { claude: { feature: { model: "opus", effort: "max" as const }, repo: { model: "sonnet" } } };
  const r = await features.create({ repos: [], profile: "hard", customModels: own });
  assert.ok(r.ok);
  assert.deepEqual(r.value.customModels, own);
  assert.equal(r.value.profile, undefined, "custom wins over a profile");
  assert.ok(features.setDetails(r.value.id, { profile: "easy" }).ok);
  assert.equal(features.get(r.value.id)!.customModels, undefined, "a profile replaces custom");
  assert.ok(features.setDetails(r.value.id, { customModels: own }).ok);
  assert.equal(features.get(r.value.id)!.profile, undefined);
  const empty = await features.create({ repos: [], profile: "hard", customModels: { claude: {} } });
  assert.ok(empty.ok);
  assert.equal(empty.value.profile, "hard", "custom with no model chosen is no choice");
});

test("a standalone chat gets a song and a folder in the chats folder, and is promoted to a feature in place", async () => {
  const store = new Store(join(tmp, "s-chat", "state.json"));
  const features = new Features(store, config({ chatsRoot: join(tmp, "chats"), jira: { level: "required" } }), join(tmp, "s-chat", "logs"));
  // No Jira needed for a chat, even where features require it.
  const r = features.createChat();
  assert.ok(r.ok, !r.ok ? r.error : "");
  const c = r.value;
  assert.equal(c.kind, "chat");
  assert.equal(c.folder, join(tmp, "chats", c.name));
  assert.ok(existsSync(c.folder));
  assert.deepEqual(c.repos, []);
  // Each chat its own song.
  const other = features.createChat();
  assert.ok(other.ok && other.value.name !== c.name);

  const p = features.promote(c.id, { size: "sketch", title: "Try the thing" });
  assert.ok(p.ok, !p.ok ? p.error : "");
  assert.equal(p.value.kind, undefined);
  assert.equal(p.value.folder, c.folder, "the folder stays, so the chat's session carries on");
  assert.equal(p.value.size, "sketch");
  assert.equal(p.value.title, "Try the thing");
  assert.equal(features.promote(c.id).ok, false, "a feature is not promoted twice");
});

test("a feature's concert: its task goes in the concert's project with its labels and fields, and so do its subtasks", async () => {
  const calls: { kind: string; project?: string; parent?: string; extra: unknown }[] = [];
  let n = 700;
  const fake = {
    issue: async (key: string) => ({ key, summary: "Gift receipts", status: "To Do", type: "Story", url: "" }),
    createTask: async (project: string, _s: string, extra: unknown) => (calls.push({ kind: "task", project, extra }), `${project}-${n++}`),
    createSubtask: async (parent: string, _s: string, extra: unknown) => (calls.push({ kind: "sub", parent, extra }), `SHOP-${n++}`),
  } as unknown as Jira;
  const team = "1f560787-ae7e-43d9-8e74-5b6892b32afb";
  const concerts = [
    { name: "Marketing BAU", filterId: "23585", labels: ["marketing-bau"] },
    { name: "SHOP storefront", filterId: "21715", project: "SHOP", fields: { customfield_11801: team } },
  ];
  const store = new Store(join(tmp, "s-concert", "state.json"));
  const features = new Features(
    store,
    config({ repos: [{ name: "web", path: web, line: "Northwind" }, { name: "api", path: api }], lines: { Northwind: { jira: { level: "optional", project: "TPM", concerts } } } }),
    join(tmp, "s-concert", "logs"),
    () => fake,
  );
  const f = await features.create({ repos: ["web"], title: "Gift receipts" });
  assert.ok(f.ok, !f.ok ? f.error : "");
  assert.equal((await features.setConcert(f.value.id, "Nope")).ok, false, "only the orchestra's concerts");
  assert.ok((await features.setConcert(f.value.id, "SHOP storefront")).ok);
  assert.equal(features.get(f.value.id)?.jiraConcert, "SHOP storefront", "the choice is kept");
  const r = await features.createTask(f.value.id, "Gift receipts");
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.value.task, "SHOP-700", "in the concert's project, not the orchestra's TPM");
  // A second repo, and web's PR: its subtask matches the concert too.
  assert.ok((await features.addRepo(f.value.id, "api")).ok);
  assert.ok((await features.subtasksForPrs(f.value.id, ["web"])).ok);
  assert.deepEqual(calls, [
    { kind: "task", project: "SHOP", extra: { labels: undefined, fields: { customfield_11801: team } } },
    { kind: "sub", parent: "SHOP-700", extra: { labels: undefined, fields: { customfield_11801: team } } },
  ]);

  // None: as before, in the orchestra's project with nothing extra.
  calls.length = 0;
  const plain = await features.create({ repos: ["web", "api"], title: "Plain" });
  assert.ok(plain.ok);
  const p = await features.createTask(plain.value.id, "Plain");
  assert.ok(p.ok && p.value.task.startsWith("TPM-"));
  assert.ok((await features.subtasksForPrs(plain.value.id, ["web"])).ok);
  assert.deepEqual(calls.map((c) => [c.kind, c.project ?? c.parent, c.extra]), [["task", "TPM", {}], ["sub", p.value.task, {}]]);

  // Picked when the feature is made, with a task to create: a project-less concert keeps the orchestra's project.
  calls.length = 0;
  const made = await features.create({ repos: ["web", "api"], concert: "Marketing BAU", jira: { create: "Campaign" } });
  assert.ok(made.ok, !made.ok ? made.error : "");
  assert.equal(made.value.jiraConcert, "Marketing BAU");
  assert.ok((await features.subtasksForPrs(made.value.id, ["web"])).ok);
  assert.deepEqual(calls[0], { kind: "task", project: "TPM", extra: { labels: ["marketing-bau"], fields: undefined } });
  assert.deepEqual(calls[1].extra, { labels: ["marketing-bau"], fields: undefined });
  assert.ok((await features.setConcert(made.value.id, null)).ok);
  assert.equal(features.get(made.value.id)?.jiraConcert, undefined);
  await until(settled(store));
});

test("waiting for deploy: the note is trimmed, kept only while waiting, and survives a reload", () => {
  const path = join(tmp, "s-waiting", "state.json");
  const store = new Store(path);
  const features = new Features(store, config({ chatsRoot: join(tmp, "chats-waiting") }), join(tmp, "s-waiting", "logs"));
  const r = features.createChat();
  assert.ok(r.ok, !r.ok ? r.error : "");
  const id = r.value.id;
  // The note needs the waiting status.
  assert.equal(features.setDetails(id, { waitingFor: "api-gateway" }).ok, false);
  assert.equal(features.get(id)!.waitingFor, undefined);
  // Status and note together; the note is trimmed.
  assert.ok(features.setDetails(id, { status: "waiting", waitingFor: "  api-gateway deploy " }).ok);
  assert.equal(features.get(id)!.status, "waiting");
  assert.equal(features.get(id)!.waitingFor, "api-gateway deploy");
  // It is optional, and can be edited alone while waiting.
  assert.ok(features.setDetails(id, { waitingFor: "the billing deploy" }).ok);
  assert.equal(features.get(id)!.waitingFor, "the billing deploy");
  // It survives a reload.
  assert.equal(new Features(new Store(path), config({ chatsRoot: join(tmp, "chats-waiting") }), join(tmp, "s-waiting", "logs")).get(id)!.waitingFor, "the billing deploy");
  // Empty text clears the key.
  assert.ok(features.setDetails(id, { waitingFor: "   " }).ok);
  assert.equal("waitingFor" in features.get(id)!, false);
  // Waiting with no text is fine; changing the status drops the note.
  assert.ok(features.setDetails(id, { waitingFor: "x" }).ok);
  assert.ok(features.setDetails(id, { status: "active" }).ok);
  assert.equal("waitingFor" in features.get(id)!, false);
  assert.ok(features.setDetails(id, { status: "waiting" }).ok);
  assert.equal(features.get(id)!.waitingFor, undefined);
  // Moving to another status together with a note is refused.
  assert.equal(features.setDetails(id, { status: "review", waitingFor: "x" }).ok, false);
});

test("every status change is logged: the user's as you, Superconductor's own as auto; setStatus leaves the same status alone", () => {
  const store = new Store(join(tmp, "s-statuslog", "state.json"));
  const features = new Features(store, config({ chatsRoot: join(tmp, "chats-statuslog") }), join(tmp, "s-statuslog", "logs"));
  const r = features.createChat();
  assert.ok(r.ok, !r.ok ? r.error : "");
  const id = r.value.id;
  assert.ok(features.setDetails(id, { status: "review" }).ok);
  assert.ok(features.setDetails(id, { status: "review", title: "Same status" }).ok, "the same status again is not a change");
  assert.equal(features.setStatus(id, "review"), false);
  assert.ok(features.setDetails(id, { status: "waiting", waitingFor: "deploy" }).ok);
  assert.equal(features.setStatus(id, "done"), true);
  const f = features.get(id)!;
  assert.equal(f.status, "done");
  assert.equal(f.title, "Same status", "a status change keeps the other details");
  assert.equal("waitingFor" in f, false, "leaving waiting drops the note");
  assert.deepEqual(f.statusLog?.map((c) => [c.status, c.by]), [["active", "auto"], ["review", "you"], ["waiting", "you"], ["done", "auto"]], "started with the status it had");
  assert.equal(f.statusLog![0].at, f.createdAt);
  assert.ok(f.statusLog!.every((c) => !Number.isNaN(Date.parse(c.at))));
});

test("a title the user types wins over the agents' until they clear it; promoting keeps it", () => {
  const store = new Store(join(tmp, "s-title", "state.json"));
  const features = new Features(store, config({ chatsRoot: join(tmp, "chats-title") }), join(tmp, "s-title", "logs"));
  const r = features.createChat();
  assert.ok(r.ok, !r.ok ? r.error : "");
  const id = r.value.id;
  // The agent sets and updates it freely while the user has not.
  assert.ok(features.setDetails(id, { title: "Postgres indexes" }, "agent").ok);
  assert.equal(features.get(id)!.title, "Postgres indexes");
  assert.equal(features.get(id)!.titleByUser, undefined);
  // The user's own title is marked, and the agent cannot overwrite it.
  assert.ok(features.setDetails(id, { title: "My notes" }).ok);
  assert.equal(features.get(id)!.titleByUser, true);
  const refused = features.setDetails(id, { title: "Something else" }, "agent");
  assert.equal(refused.ok, false);
  assert.equal(features.get(id)!.title, "My notes");
  // Update blurb (the user asked, an agent wrote it) replaces the user's title and hands it back to the agents.
  assert.ok(features.setDetails(id, { title: "Fresh blurb" }, "refresh").ok);
  assert.equal(features.get(id)!.title, "Fresh blurb");
  assert.equal(features.get(id)!.titleByUser, undefined);
  assert.ok(features.setDetails(id, { title: "My notes" }).ok);
  // Other details from the user leave the flag alone.
  assert.ok(features.setDetails(id, { status: "paused" }).ok);
  assert.equal(features.get(id)!.titleByUser, true);
  // Clearing it by hand hands it back to the agent.
  assert.ok(features.setDetails(id, { title: "  " }).ok);
  assert.equal(features.get(id)!.title, undefined);
  assert.equal(features.get(id)!.titleByUser, undefined);
  assert.ok(features.setDetails(id, { title: "Agent again" }, "agent").ok);
  // Promoting with the title as it stands keeps the flag as it was; a title typed there is the user's.
  assert.ok(features.promote(id, { title: "Agent again" }).ok);
  assert.equal(features.get(id)!.titleByUser, undefined);
  const other = features.createChat();
  assert.ok(other.ok);
  assert.ok(features.setDetails(other.value.id, { title: "Mine" }).ok);
  assert.ok(features.promote(other.value.id).ok);
  assert.equal(features.get(other.value.id)!.titleByUser, true, "promote keeps the flag");
  const third = features.createChat();
  assert.ok(third.ok);
  assert.ok(features.promote(third.value.id, { title: "Typed in the dialog" }).ok);
  assert.equal(features.get(third.value.id)!.titleByUser, true);
});

test("pictures: the title's, then the agent's, then the user's; no two live features share one", () => {
  const store = new Store(join(tmp, "s-picture", "state.json"));
  const features = new Features(store, config({ chatsRoot: join(tmp, "chats-picture") }), join(tmp, "s-picture", "logs"));
  const make = (title?: string) => {
    const r = features.createChat(title ? { title } : {});
    assert.ok(r.ok, !r.ok ? r.error : "");
    return r.value;
  };
  const a = make("Keyboard shortcuts");
  assert.equal(a.picture?.icon, "keyboard");
  const b = make("More keyboard shortcuts");
  assert.notEqual(b.picture?.icon, "keyboard");
  assert.equal(make().picture, undefined);
  // The agent names one in words; the title no longer changes it.
  const set = features.setPicture(a.id, "a rocket");
  assert.ok(set.ok && set.value === "rocket");
  assert.ok(features.setDetails(a.id, { title: "Webhook retries" }, "agent").ok);
  assert.equal(features.get(a.id)!.picture?.icon, "rocket");
  const again = features.setPicture(b.id, "rocket");
  assert.ok(!again.ok || again.value !== "rocket", "it is taken");
  assert.match((features.setPicture(b.id, "qwertyuiop") as { error: string }).error, /No picture of/);
  // The user's stays, whatever the agent asks; handed back, the title chooses again.
  assert.equal(features.setDetails(a.id, { picture: { icon: "nope", hue: "sky" } }).ok, false);
  assert.ok(features.setDetails(a.id, { picture: { icon: "anchor", hue: "mint" } }).ok);
  assert.deepEqual(features.get(a.id)!.picture, { icon: "anchor", hue: "mint", by: "user" });
  assert.equal(features.setPicture(a.id, "rocket").ok, false);
  assert.ok(features.setDetails(a.id, { picture: null }).ok);
  assert.deepEqual(features.get(a.id)!.picture, { icon: "webhook", hue: "mint", by: "title" });
  // Features from before there were pictures get one at the start.
  store.update((s) => ({ ...s, features: s.features.map(({ picture: _p, ...f }) => f) }));
  features.paintAll();
  assert.equal(features.get(a.id)!.picture?.icon, "webhook");
});

test("autopilot steps (✈️/🧞 menu): merged per step, kept across restarts and autopilot off/on; all on again drops the setting", async () => {
  const file = join(tmp, "s-auto", "state.json");
  const store = new Store(file);
  const features = new Features(store, config(), join(tmp, "s-auto", "logs"));
  const r = await features.create({ repos: ["web"] });
  assert.ok(r.ok);
  const id = r.value.id;
  assert.ok(features.setAutoSteps(id, { merge: false }).ok);
  assert.ok(features.setAutoSteps(id, { archive: false }).ok);
  features.setAutopilot(id, { since: "x" });
  features.setAutopilot(id, undefined);
  assert.deepEqual(new Store(file).get().features.find((f) => f.id === id)?.autoSteps, { merge: false, archive: false });
  features.setAutoSteps(id, { merge: true, archive: true });
  assert.equal(store.get().features.find((f) => f.id === id)?.autoSteps, undefined);
  assert.equal(features.setAutoSteps(id, { nope: false } as never).ok, false);
  await until(settled(store));
});

// Changing Jira keys: every repo's local and remote branch names carry its key; PRs move unless a human reviews them.

type FakePr = { number: number; head: string; state?: string; isDraft?: boolean; reviewRequests?: readonly unknown[]; reviews?: readonly unknown[] };
/** A gh that knows these PRs (by head), and records what is asked of it. */
function fakeGh(prs: FakePr[]) {
  const calls: string[][] = [];
  let next = 50;
  const gh = new GitHub(async (_f, args) => {
    calls.push(args);
    const [, verb] = args;
    if (verb === "list") {
      const head = args[args.indexOf("--head") + 1];
      const p = prs.find((x) => x.head === head);
      return JSON.stringify(p ? [{ number: p.number, url: `https://github.com/a/b/pull/${p.number}`, title: `PR ${p.number}`, state: p.state ?? "OPEN", isDraft: Boolean(p.isDraft), mergeable: "MERGEABLE", reviewDecision: "", baseRefName: "main" }] : []);
    }
    if (verb === "view") {
      const p = prs.find((x) => x.number === Number(args[2]))!;
      return JSON.stringify({
        number: p.number, url: `https://github.com/a/b/pull/${p.number}`, title: `PR ${p.number}`, body: "The body", baseRefName: "main", isDraft: Boolean(p.isDraft),
        labels: [{ name: "jira" }], assignees: [{ login: "andreakn" }], reviewRequests: p.reviewRequests ?? [], reviews: p.reviews ?? [],
      });
    }
    if (verb === "create") return `https://github.com/a/b/pull/${next++}\n`;
    return "";
  });
  return { gh, calls, mutations: () => calls.filter((c) => !["list", "view"].includes(c[1])) };
}

const remoteHas = (clone: string, branch: string) => sh(clone, "ls-remote", "--heads", "origin", branch) !== "";

function commitAndPush(path: string, branch: string) {
  writeFileSync(join(path, `${branch.replace(/\W/g, "_")}.txt`), "work\n");
  sh(path, "add", ".");
  sh(path, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", "work");
  sh(path, "push", "-q", "-u", "origin", branch);
}

test("hasKey: a key is in a branch name only as a whole key", () => {
  assert.ok(hasKey("superconductor/ABC-1-song", "ABC-1"));
  assert.ok(!hasKey("superconductor/ABC-12-song", "ABC-1"));
  assert.ok(!hasKey("superconductor/XABC-1-song", "ABC-1"));
});

test("a new key: unpushed renamed; pushed without a PR pushed under the new name, the old remote branch deleted", async () => {
  const { gh, mutations } = fakeGh([]);
  const store = new Store(join(tmp, "rk1", "state.json"));
  const features = new Features(store, config({ jira: { level: "optional" } }), join(tmp, "rk1", "logs"), () => null, gh);
  const r = await features.create({ repos: ["api", "web"] });
  assert.ok(r.ok, !r.ok ? r.error : "");
  const [apiRepo, webRepo] = r.value.repos;
  commitAndPush(webRepo.path, webRepo.branch);

  const a = await features.setSubtask(r.value.id, "api", "RK-1");
  assert.ok(a.ok, !a.ok ? a.error : "");
  assert.deepEqual(a.value.renamed, [{ repo: "api", from: apiRepo.branch, to: `superconductor/RK-1-${r.value.name}` }]);

  const w = await features.setSubtask(r.value.id, "web", "RK-2");
  assert.ok(w.ok, !w.ok ? w.error : "");
  const to = `superconductor/RK-2-${r.value.name}`;
  assert.deepEqual(w.value.repushed, [{ repo: "web", from: webRepo.branch, to }]);
  assert.equal(sh(webRepo.path, "branch", "--show-current"), to);
  assert.equal(sh(webRepo.path, "rev-parse", "--abbrev-ref", "@{upstream}"), `origin/${to}`);
  assert.ok(remoteHas(webRepo.path, to));
  assert.ok(!remoteHas(webRepo.path, webRepo.branch), "the old remote branch is gone");
  assert.deepEqual(mutations(), [], "no PR, so nothing asked of GitHub");
  await until(settled(store));
});

test("an open PR with no human reviewer moves to the new branch after a confirm: same fields, old one closed with a link", async () => {
  const store = new Store(join(tmp, "rk2", "state.json"));
  const features0 = new Features(store, config({ jira: { level: "optional" } }), join(tmp, "rk2", "logs"), () => null, noPrs());
  const r = await features0.create({ repos: ["web"] });
  assert.ok(r.ok, !r.ok ? r.error : "");
  const webRepo = r.value.repos[0];
  commitAndPush(webRepo.path, webRepo.branch);
  // Only Copilot and a bot have looked at it: those are no human reviewers.
  const { gh, calls, mutations } = fakeGh([
    {
      number: 7,
      head: webRepo.branch,
      isDraft: true,
      reviewRequests: [{ __typename: "Bot", login: "copilot-pull-request-reviewer" }],
      reviews: [{ author: { login: "copilot-pull-request-reviewer" }, state: "COMMENTED" }, { author: { login: "github-actions[bot]" }, state: "COMMENTED" }],
    },
  ]);
  const features = new Features(store, config({ jira: { level: "optional" } }), join(tmp, "rk2", "logs"), () => null, gh);

  const preview = await features.previewRekey(r.value.id, "web", "RK-7");
  assert.ok(preview.ok && preview.value.kind === "move" && preview.value.pr.number === 7, JSON.stringify(preview));

  // Without the user's confirmation (an agent's LinkJira) nothing changes.
  const unconfirmed = await features.setSubtask(r.value.id, "web", "RK-7");
  assert.ok(unconfirmed.ok);
  assert.equal(unconfirmed.value.refused[0]?.needsConfirm, true);
  assert.deepEqual(features.jiraOf(r.value.id), { subtasks: {} });
  assert.deepEqual(mutations(), []);

  const moved = await features.setSubtask(r.value.id, "web", "RK-7", { movePr: true });
  assert.ok(moved.ok, !moved.ok ? moved.error : "");
  const to = `superconductor/RK-7-${r.value.name}`;
  assert.deepEqual(moved.value.movedPr, [{ repo: "web", from: 7, to: 50, url: "https://github.com/a/b/pull/50" }]);
  assert.deepEqual(mutations(), [
    ["pr", "create", "--head", to, "--base", "main", "--title", "PR 7", "--body", "The body", "--draft", "--label", "jira", "--assignee", "andreakn"],
    ["pr", "close", "7", "--comment", "Moved to #50 (Jira key changed to RK-7)"],
  ]);
  assert.ok(calls.some((c) => c[1] === "view"));
  assert.equal(sh(webRepo.path, "rev-parse", "--abbrev-ref", "@{upstream}"), `origin/${to}`);
  assert.ok(remoteHas(webRepo.path, to));
  assert.ok(!remoteHas(webRepo.path, webRepo.branch));
  assert.deepEqual(features.jiraOf(r.value.id), { subtasks: { web: "RK-7" } });
  await until(settled(store));
});

for (const [who, pr] of [
  ["a requested person", { reviewRequests: [{ __typename: "User", login: "kari" }] }],
  ["a requested team", { reviewRequests: [{ __typename: "Team", slug: "web-team", name: "Web team" }] }],
  ["a person's review", { reviews: [{ author: { login: "ola" }, state: "APPROVED" }] }],
] as const) {
  test(`a PR with a human reviewer (${who}) is never touched: the key change is refused, jira.txt as it was`, async () => {
    const dir = join(tmp, `rk3-${who.replace(/\W/g, "")}`);
    const store = new Store(join(dir, "state.json"));
    const features0 = new Features(store, config({ jira: { level: "optional" } }), join(dir, "logs"), () => null, noPrs());
    const r = await features0.create({ repos: ["web"] });
    assert.ok(r.ok, !r.ok ? r.error : "");
    assert.ok((await features0.setSubtask(r.value.id, "web", "RK-30")).ok);
    const webRepo = features0.get(r.value.id)!.repos[0];
    commitAndPush(webRepo.path, webRepo.branch);
    const before = readFileSync(join(r.value.folder, "jira.txt"), "utf8");
    const { gh, mutations } = fakeGh([{ number: 9, head: webRepo.branch, ...pr }]);
    const features = new Features(store, config({ jira: { level: "optional" } }), join(dir, "logs"), () => null, gh);

    const preview = await features.previewRekey(r.value.id, "web", "RK-31");
    assert.ok(preview.ok && preview.value.kind === "refused", JSON.stringify(preview));
    const res = await features.setSubtask(r.value.id, "web", "RK-31", { movePr: true });
    assert.ok(res.ok, !res.ok ? res.error : "");
    assert.equal(res.value.refused.length, 1);
    assert.match(res.value.refused[0].why, /reviews its PR #9/);
    assert.deepEqual(mutations(), []);
    assert.equal(readFileSync(join(r.value.folder, "jira.txt"), "utf8"), before);
    assert.equal(features.get(r.value.id)!.repos[0].branch, webRepo.branch);
    assert.equal(sh(webRepo.path, "branch", "--show-current"), webRepo.branch);
    assert.ok(remoteHas(webRepo.path, webRepo.branch));
    await until(settled(store));
  });
}

test("a merged PR's repo keeps its key: its work is done", async () => {
  const store = new Store(join(tmp, "rk4", "state.json"));
  const features0 = new Features(store, config({ jira: { level: "optional" } }), join(tmp, "rk4", "logs"), () => null, noPrs());
  const r = await features0.create({ repos: ["api"] });
  assert.ok(r.ok, !r.ok ? r.error : "");
  const repo = r.value.repos[0];
  commitAndPush(repo.path, repo.branch);
  const { gh, mutations } = fakeGh([{ number: 4, head: repo.branch, state: "MERGED" }]);
  const features = new Features(store, config({ jira: { level: "optional" } }), join(tmp, "rk4", "logs"), () => null, gh);
  const res = await features.setSubtask(r.value.id, "api", "RK-40", { movePr: true });
  assert.ok(res.ok);
  assert.match(res.value.refused[0]?.why ?? "", /merged/);
  assert.deepEqual(features.jiraOf(r.value.id), { subtasks: {} });
  assert.deepEqual(mutations(), []);
  await until(settled(store));
});

test("changing the feature's task: the new task's subtask named for a repo is reused, the others are created; keys may be shared", async () => {
  const created: string[] = [];
  let n = 200;
  const fake = {
    issue: async (key: string) =>
      key === "NEW-1"
        ? { key, summary: "New thing", status: "", type: "", url: "", subtasks: [{ key: "NEW-2", summary: "web: New thing" }, { key: "NEW-3", summary: "Docs" }] }
        : key === "OLD-1"
          ? { key, summary: "Old thing", status: "", type: "", url: "", subtasks: [{ key: "OLD-2", summary: "web: Old thing" }, { key: "OLD-3", summary: "api: Old thing" }] }
          : { key, summary: "", status: "", type: "", url: "", subtasks: [] },
    createSubtask: async (parent: string, s: string) => (created.push(`${parent}>${s}`), `NEW-${n++}`),
  } as unknown as Jira;
  const store = new Store(join(tmp, "rk5", "state.json"));
  const features = new Features(store, config({ jira: { level: "optional" } }), join(tmp, "rk5", "logs"), () => fake, noPrs());
  const r = await features.create({ repos: ["web", "api"], jira: { key: "OLD-1" } });
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.deepEqual(features.jiraOf(r.value.id), { task: "OLD-1", subtasks: {} });
  // A repo without a subtask of its own stays on the new task (no matching subtask there): it gets one with its PR.
  const bare = await features.planTaskChange(r.value.id, "NEW-1");
  assert.ok(bare.ok, !bare.ok ? bare.error : "");
  assert.deepEqual(bare.value.repos.map((x) => [x.repo, x.preselect]), [["web", "NEW-2"], ["api", "task"]]);
  // Linked as the old task's subtasks (as made in Jira).
  writeFileSync(join(r.value.folder, "jira.txt"), "OLD-1\nweb: OLD-2\napi: OLD-3\n");
  created.length = 0;

  const plan = await features.planTaskChange(r.value.id, "NEW-1");
  assert.ok(plan.ok, !plan.ok ? plan.error : "");
  assert.deepEqual(plan.value.repos.map((x) => [x.repo, x.current, x.preselect, x.keep]), [
    ["web", "OLD-2", "NEW-2", undefined],
    ["api", "OLD-3", "create", undefined],
  ]);
  assert.deepEqual(plan.value.subtasks.map((s) => s.key), ["NEW-2", "NEW-3"]);

  const done = await features.applyTaskChange(r.value.id, "NEW-1", Object.fromEntries(plan.value.repos.map((x) => [x.repo, x.preselect])));
  assert.ok(done.ok, !done.ok ? done.error : "");
  assert.deepEqual(created, ["NEW-1>api: New thing"]);
  assert.deepEqual(features.jiraOf(r.value.id), { task: "NEW-1", subtasks: { web: "NEW-2", api: "NEW-200" } });
  const now = features.get(r.value.id)!.repos;
  assert.deepEqual(now.map((x) => x.branch), [`superconductor/NEW-2-${r.value.name}`, `superconductor/NEW-200-${r.value.name}`]);
  for (const x of now) assert.equal(sh(x.path, "branch", "--show-current"), x.branch);

  // Two repos may share a key: api takes web's subtask.
  const shared = await features.setSubtask(r.value.id, "api", "NEW-2");
  assert.ok(shared.ok, !shared.ok ? shared.error : "");
  assert.deepEqual(features.jiraOf(r.value.id).subtasks, { web: "NEW-2", api: "NEW-2" });
  const both = features.get(r.value.id)!.repos;
  assert.ok(both.every((x) => hasKey(x.branch, "NEW-2")), both.map((x) => x.branch).join(", "));

  // A key linked by hand (not a subtask of the old task) may be kept, and is preselected.
  writeFileSync(join(r.value.folder, "jira.txt"), "NEW-1\nweb: NEW-2\napi: HAND-9\n");
  const again = await features.planTaskChange(r.value.id, "OLD-1");
  assert.ok(again.ok, !again.ok ? again.error : "");
  assert.deepEqual(again.value.repos.map((x) => [x.repo, x.preselect, x.keep]), [
    ["web", "OLD-2", undefined],
    ["api", "keep", "HAND-9"],
  ]);
  await until(settled(store));
});

test("from a tag: a new branch at the tag's commit, its PRs into the default branch, a new hotfix branch, or an existing one", async () => {
  const clone = makeRepo("tagged", { "README.md": "v1\n" });
  const origin = join(tmp, "origins", "tagged");
  const commit = (msg: string) => {
    writeFileSync(join(origin, "README.md"), `${msg}\n`);
    sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-am", msg);
  };
  sh(origin, "-c", "user.email=t@e", "-c", "user.name=T", "tag", "-a", "v1.0", "-m", "v1.0");
  const tagCommit = sh(origin, "rev-parse", "v1.0^{commit}");
  commit("v2");
  commit("v3");
  // An existing support branch on origin, ahead of the tag.
  sh(origin, "branch", "release/1.x", "HEAD~1");
  const store = new Store(join(tmp, "s-tag", "state.json"));
  const features = new Features(store, config({ repos: [{ name: "tagged", path: clone }] }), join(tmp, "s-tag", "logs"));
  const start = async (target: string, tag = "v1.0") => {
    const f = await features.create({ repos: [] });
    assert.ok(f.ok);
    const r = await features.addRepo(f.value.id, "tagged", { branch: "", tag: { name: tag, target } });
    return { r, f: features.get(f.value.id)! };
  };

  // (a) PRs straight into main.
  const a = await start("main");
  assert.ok(a.r.ok, !a.r.ok ? a.r.error : "");
  const ra = a.f.repos[0];
  assert.equal(sh(ra.path, "rev-parse", "HEAD"), tagCommit);
  assert.equal(ra.baseRef, "origin/main");
  assert.equal(ra.branch, `superconductor/${a.f.name}-${branchTag(a.f.id)}`);
  assert.throws(() => sh(ra.path, "rev-parse", "--abbrev-ref", "@{upstream}"), "must not track anything");
  assert.deepEqual(ra.fromTag, { tag: "v1.0", commit: tagCommit, target: "main", defaultBase: "origin/main", created: false });

  // (b) A new hotfix branch, made on origin at the tag.
  const b = await start("hotfix/v1.0");
  assert.ok(b.r.ok, !b.r.ok ? b.r.error : "");
  const rb = b.f.repos[0];
  assert.equal(sh(origin, "rev-parse", "refs/heads/hotfix/v1.0"), tagCommit);
  assert.equal(sh(rb.path, "rev-parse", "HEAD"), tagCommit);
  assert.equal(rb.baseRef, "origin/hotfix/v1.0");
  assert.equal(rb.fromTag?.created, true);
  assert.match(readFileSync(join(b.f.folder, "log.md"), "utf8"), /from tag v1\.0; PRs into hotfix\/v1\.0 \(created on origin\)/);

  // (c) An unknown tag: a clear error, nothing made.
  const c = await start("main", "v9.9");
  assert.ok(!c.r.ok);
  assert.match(c.r.error, /no tag v9\.9/);
  assert.ok(!existsSync(join(c.f.folder, "tagged")));
  assert.equal(c.f.repos.length, 0);
  const bad = await start("bad..name");
  assert.ok(!bad.r.ok && /not a valid branch name/.test(bad.r.error));

  // (d) An existing origin branch is used as it is, never pushed over.
  const before = sh(origin, "rev-parse", "refs/heads/release/1.x");
  const d = await start("origin/release/1.x");
  assert.ok(d.r.ok, !d.r.ok ? d.r.error : "");
  const rd = d.f.repos[0];
  assert.equal(sh(origin, "rev-parse", "refs/heads/release/1.x"), before);
  assert.equal(rd.baseRef, "origin/release/1.x");
  assert.equal(rd.fromTag?.created, false);
  assert.equal(sh(rd.path, "rev-parse", "HEAD"), tagCommit);
});

test("a feature from before the status log keeps its earlier time in its own phase when it first changes; a promoted chat starts its log", () => {
  const store = new Store(join(tmp, "s-oldlog", "state.json"));
  const features = new Features(store, config({ chatsRoot: join(tmp, "chats-oldlog") }), join(tmp, "s-oldlog", "logs"));
  const r = features.createChat();
  assert.ok(r.ok, !r.ok ? r.error : "");
  const id = r.value.id;
  // Live when the log shipped: active for nine days, no statusLog.
  const created = new Date(Date.now() - 10 * 86_400_000).toISOString();
  store.update((s) => ({ ...s, features: s.features.map((f) => (f.id === id ? { ...f, kind: undefined, status: "active", statusLog: undefined, createdAt: created } : f)) }));
  const moved = new Date(Date.now() - 86_400_000).toISOString();
  assert.ok(features.setStatus(id, "review"));
  // The move as it would have happened a day ago.
  store.update((s) => ({ ...s, features: s.features.map((f) => (f.id === id ? { ...f, statusLog: f.statusLog!.map((c, i) => (i === 1 ? { ...c, at: moved } : c)) } : f)) }));
  const f = features.get(id)!;
  assert.deepEqual(f.statusLog?.map((c) => [c.at, c.status]), [[created, "active"], [moved, "review"]]);
  const m = featureMetrics({ from: f.createdAt, to: new Date().toISOString(), statusLog: f.statusLog, chats: [], watch: [] });
  assert.equal(m.estimated, false);
  assert.ok(Math.abs(m.phases!.implementing.spentMs - 9 * 86_400_000) < 1000, "nine days implementing");
  assert.ok(Math.abs(m.phases!.verifying.spentMs - 86_400_000) < 5000, "one day verifying");

  const c = features.createChat();
  assert.ok(c.ok, !c.ok ? c.error : "");
  const p = features.promote(c.value.id);
  assert.ok(p.ok, !p.ok ? p.error : "");
  assert.deepEqual(p.value.statusLog, [{ at: p.value.createdAt, status: "active", by: "auto" }]);
});

/** Every hall at once: the Home hall in h-home (its state in h-data), Work in h-work, Work on screen; Features over both. */
function twoHalls() {
  const base = config({ featuresRoot: join(tmp, "h-home", "features"), archiveRoot: join(tmp, "h-home", "archive") });
  const home = { id: DEFAULT_HALL_ID, name: "Home hall", root: join(tmp, "h-home") };
  const work = { id: "work", name: "Work", root: join(tmp, "h-work") };
  const data = join(tmp, "h-data");
  const store = new HallStores(
    [home, work].map((hall) => ({ hall, paths: hallPaths(hall, base, data) })),
    "work",
  );
  const features = new Features(store, applyHall(base, store.paths("work")), store.paths("work").logsDir);
  features.useHalls({
    active: () => store.active,
    config: (h) => applyHall(base, store.paths(h)),
    logDir: (h) => store.paths(h).logsDir,
    hallOf: (id) => store.hallOf(id),
    has: (id) => store.has(id),
    move: (id, h) => store.move(id, h),
  });
  return { store, features };
}

test("with every hall at once, a feature is made in its hall's folders, and ports are free across halls", async () => {
  const { store, features } = twoHalls();

  const atWork = await features.create({ repos: ["web"] });
  assert.ok(atWork.ok, !atWork.ok ? atWork.error : "");
  assert.equal(atWork.value.folder, join(tmp, "h-work", "features", atWork.value.name));
  assert.equal(store.hallOf(atWork.value.id), "work");
  // The wishlists' work goes to the Home hall whichever hall is on screen.
  const atHome = await features.create({ repos: ["api"], hall: DEFAULT_HALL_ID });
  assert.ok(atHome.ok, !atHome.ok ? atHome.error : "");
  assert.equal(atHome.value.folder, join(tmp, "h-home", "features", atHome.value.name));
  assert.equal(store.hallOf(atHome.value.id), DEFAULT_HALL_ID);
  assert.notEqual(atHome.value.port, atWork.value.port, "two halls' features never share a port block");
  // Each in its own hall's state file; the setup log in its hall's logs.
  assert.deepEqual(store.of("work").features.map((f) => f.id), [atWork.value.id]);
  assert.deepEqual(store.of(DEFAULT_HALL_ID).features.map((f) => f.id), [atHome.value.id]);
  await until(() => store.get().features.every((f) => f.repos.every((r) => r.setup !== "running")));
  assert.ok(existsSync(join(tmp, "h-work", ".hall", "logs", `setup-${atWork.value.id}-web.log`)));

  const chat = features.createChat();
  assert.ok(chat.ok);
  assert.equal(dirname(chat.value.folder), join(tmp, "h-work", "features"));
});

test("a feature moves to another hall: folder, worktrees (uncommitted work and all), logs and record; a chat too; the same hall and a taken folder are refused", async () => {
  const { store, features } = twoHalls();
  const made = await features.create({ repos: ["web"] });
  assert.ok(made.ok, !made.ok ? made.error : "");
  const f = made.value;
  await until(() => store.get().features.every((x) => x.repos.every((r) => r.setup !== "running")));
  assert.equal(store.hallOf(f.id), "work");
  const wt = join(f.folder, "web");
  writeFileSync(join(wt, "work.txt"), "not committed\n");
  writeFileSync(join(f.folder, "brief.md"), "# brief\n");

  const same = await features.moveToHall(f.id, "work");
  assert.ok(!same.ok && /in that hall already/.test(same.error), same.ok ? "" : same.error);
  const target = join(tmp, "h-home", "features", f.name);
  mkdirSync(target, { recursive: true });
  const taken = await features.moveToHall(f.id, DEFAULT_HALL_ID);
  assert.ok(!taken.ok && /folder of that name there already/.test(taken.error), taken.ok ? "" : taken.error);
  const gone = await features.moveToHall(f.id, "nowhere");
  assert.ok(!gone.ok && /gone/.test(gone.error));
  assert.ok(existsSync(join(wt, "work.txt")) && store.hallOf(f.id) === "work", "nothing moves on a refusal");
  rmSync(target, { recursive: true });

  const moved = await features.moveToHall(f.id, DEFAULT_HALL_ID);
  assert.ok(moved.ok, !moved.ok ? moved.error : "");
  assert.equal(moved.value.folder, target);
  assert.deepEqual(
    moved.value.repos.map((r) => r.path),
    [join(target, "web")],
  );
  assert.equal(moved.value.hall, DEFAULT_HALL_ID);
  assert.ok(!existsSync(f.folder), "the old folder is gone");
  assert.equal(readFileSync(join(target, "web", "work.txt"), "utf8"), "not committed\n");
  assert.equal(readFileSync(join(target, "brief.md"), "utf8"), "# brief\n");
  // git knows the worktree at its new place and works there. It prints real paths (macOS's /var is /private/var),
  // with forward slashes on Windows: compare canonical forms.
  const real = (p: string) => {
    try {
      return realpathSync.native(p).replace(/\\/g, "/").toLowerCase();
    } catch {
      return p.replace(/\\/g, "/").toLowerCase();
    }
  };
  const listed = sh(web, "worktree", "list", "--porcelain")
    .split("\n")
    .filter((l) => l.startsWith("worktree "))
    .map((l) => real(l.slice(9)));
  assert.ok(listed.includes(real(join(target, "web"))), listed.join());
  assert.ok(!listed.some((p) => p.includes(`h-work/features/${f.name}`)), listed.join());
  assert.equal(sh(join(target, "web"), "status", "--porcelain"), "?? work.txt");
  assert.equal(sh(join(target, "web"), "branch", "--show-current"), f.repos[0].branch);
  // Its record is in the Home hall now (both halls' views agree), and its setup log came along.
  assert.equal(store.hallOf(f.id), DEFAULT_HALL_ID);
  assert.ok(store.of(DEFAULT_HALL_ID).features.some((x) => x.id === f.id));
  assert.ok(!store.of("work").features.some((x) => x.id === f.id));
  assert.equal(JSON.parse(readFileSync(join(tmp, "h-data", "state.json"), "utf8")).features.some((x: { id: string }) => x.id === f.id), true);
  assert.equal(JSON.parse(readFileSync(join(tmp, "h-work", ".hall", "state.json"), "utf8")).features.some((x: { id: string }) => x.id === f.id), false);
  assert.ok(existsSync(join(tmp, "h-data", "logs", `setup-${f.id}-web.log`)));
  assert.ok(!existsSync(join(tmp, "h-work", ".hall", "logs", `setup-${f.id}-web.log`)));

  // A standalone chat lands in the target hall's chats folder.
  const chat = features.createChat({ hall: DEFAULT_HALL_ID });
  assert.ok(chat.ok);
  assert.equal(dirname(chat.value.folder), join(tmp, "h-home", "features"));
  const c = await features.moveToHall(chat.value.id, "work");
  assert.ok(c.ok, !c.ok ? c.error : "");
  assert.equal(c.value.folder, join(tmp, "h-work", "features", chat.value.name));
  assert.ok(existsSync(join(c.value.folder, ".context")));
  assert.ok(!existsSync(chat.value.folder));
  assert.equal(store.hallOf(chat.value.id), "work");
});

test("a song only in the archive (state-archive.json) is not picked again", () => {
  const dir = join(tmp, "archived-names");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "state.json");
  const visit = (station: string, endedAt: string) => ({ station, featureId: `v-${station}`, repos: [], createdAt: endedAt, endedAt, ended: "archived" as const, merged: true });
  const [archived, free, ...rest] = SONGS.map((s) => s.slug);
  const recent = new Date().toISOString();
  writeFileSync(file, JSON.stringify({ features: [], chats: [], comments: [], visits: rest.map((s) => visit(s, recent)) }));
  writeFileSync(archivePath(file), JSON.stringify({ wishRuns: [], visits: [visit(archived, "2025-01-01T00:00:00Z")] }));
  const store = new Store(file);
  const features = new Features(store, config({ featuresRoot: join(dir, "features") }), join(dir, "logs"));
  for (let i = 0; i < 5; i++) {
    const r = features.createChat();
    assert.ok(r.ok);
    assert.equal(r.value.name, free);
    store.update((s) => ({ ...s, features: [] }));
    rmSync(join(dir, "features"), { recursive: true, force: true });
  }
});

test("fork at a turn: a new feature whose worktree matches that turn's checkpoint and whose chat holds only the turns up to it; the source is untouched", async () => {
  const { snapshot } = await import("../src/main/core/checkpoints.ts");
  const { Chats } = await import("../src/main/core/chats.ts");
  const { ClaudeProvider } = await import("../src/main/core/agents/claude.ts");
  const store = new Store(join(tmp, "s-fork", "state.json"));
  const features = new Features(store, config(), join(tmp, "s-fork", "logs"));
  const chats = new Chats(store, join(tmp, "s-fork"), { claude: new ClaudeProvider((() => ({})) as never) }, () => {});
  const r = await features.create({ repos: ["web"], title: "Gift receipts" });
  assert.ok(r.ok, !r.ok ? r.error : "");
  await until(settled(store));
  const src = r.value;
  const wt = src.repos[0].path;
  writeFileSync(join(src.folder, "brief.md"), "# Gift receipts\n");
  const chat = chats.create(src.id);
  assert.ok(chat.ok);
  const chatId = chat.value.id;

  // Turn 1: a commit (not pushed) and uncommitted work; then turn 2 changes more.
  writeFileSync(join(wt, "committed.txt"), "c\n");
  sh(wt, "add", "committed.txt");
  sh(wt, "-c", "user.email=t@e", "-c", "user.name=T", "commit", "-q", "-m", "turn 1's commit");
  writeFileSync(join(wt, "README.md"), "web, turn 1\n");
  writeFileSync(join(wt, "untracked.txt"), "u\n");
  const head1 = sh(wt, "rev-parse", "HEAD");
  const status1 = sh(wt, "status", "--porcelain");
  await snapshot(wt, chatId, 1);
  writeFileSync(join(wt, "README.md"), "web, turn 2\n");
  writeFileSync(join(wt, "turn2.txt"), "2\n");
  await snapshot(wt, chatId, 2);
  mkdirSync(dirname(chats.file(chatId)), { recursive: true });
  const line = (o: object) => `${JSON.stringify({ at: "2026-12-01T10:00:00.000Z", ...o })}\n`;
  writeFileSync(
    chats.file(chatId),
    [
      line({ t: "checkpoint", id: "cp0", n: 0 }),
      line({ t: "user", id: "u1", text: "Add a toggle" }),
      line({ t: "result", id: "r1", ok: true, durationMs: 1, turns: 1 }),
      line({ t: "checkpoint", id: "cp1", n: 1, at: "2026-12-01T10:01:00.000Z" }),
      line({ t: "user", id: "u2", text: "And a receipt", at: "2026-12-01T10:02:00.000Z" }),
      line({ t: "result", id: "r2", ok: true, durationMs: 1, turns: 1, at: "2026-12-01T10:03:00.000Z" }),
      line({ t: "checkpoint", id: "cp2", n: 2, at: "2026-12-01T10:03:00.000Z" }),
    ].join(""),
  );
  const srcStatus = sh(wt, "status", "--porcelain");

  const forked = await features.forkAt(src.id, chatId, 1, { repos: ["web"] });
  assert.ok(forked.ok, !forked.ok ? forked.error : "");
  const f = forked.value;
  const carried = await chats.importFork(src, chatId, 1, f);
  assert.ok(carried.ok, !carried.ok ? carried.error : "");

  assert.notEqual(f.id, src.id);
  assert.equal(f.title, "Gift receipts (fork)");
  const fw = f.repos[0].path;
  assert.notEqual(f.repos[0].branch, src.repos[0].branch, "a branch of its own");
  assert.equal(sh(fw, "rev-parse", "HEAD"), head1, "from where the branch was at that turn");
  assert.equal(readFileSync(join(fw, "README.md"), "utf8"), "web, turn 1\n");
  assert.equal(readFileSync(join(fw, "untracked.txt"), "utf8"), "u\n");
  assert.equal(existsSync(join(fw, "turn2.txt")), false);
  assert.equal(sh(fw, "status", "--porcelain"), status1, "that turn's uncommitted work, uncommitted again");
  assert.equal(readFileSync(join(f.folder, "brief.md"), "utf8"), "# Gift receipts\n");
  assert.match(readFileSync(join(f.folder, "log.md"), "utf8"), /Forked from .* at turn 1/);

  const fc = store.get().chats.filter((c) => c.featureId === f.id);
  assert.equal(fc.length, 1);
  assert.equal(fc[0].id, carried.value);
  const kinds = chats.events(carried.value).map((e) => (e.t === "continued" ? `${e.t}:${e.how}:${e.turn}` : e.t === "checkpoint" ? `cp${e.n}` : e.t));
  assert.deepEqual(kinds, ["cp0", "user", "result", "cp1", "continued:fork:1"], "only the turns up to 1");
  assert.ok(fc[0].history && existsSync(join(f.folder, fc[0].history)));
  assert.deepEqual((await chats.turns(carried.value)).map((t) => [t.n, t.repos]), [[0, []], [1, ["web"]]], "its checkpoints came along (turn 0 was never saved here)");

  // The source is as it was.
  assert.equal(sh(wt, "status", "--porcelain"), srcStatus);
  assert.equal(readFileSync(join(wt, "README.md"), "utf8"), "web, turn 2\n");
  assert.equal(store.get().chats.filter((c) => c.featureId === src.id).length, 1);
  assert.deepEqual((await chats.turns(chatId)).map((t) => t.n), [0, 1, 2]);
  await until(settled(store));
});

test("an automation's run is a sketch that records what it is of; a feature made without one records nothing", async () => {
  const store = new Store(join(tmp, "s-automation", "state.json"));
  const features = new Features(store, config(), join(tmp, "s-automation", "logs"));
  const automation = { id: "a1", name: "Changelog", startedAt: "2026-12-23T07:00:00.000Z" };
  const r = await features.create({ repos: ["api"], title: "Changelog", size: "sketch", profile: "easy", automation });
  assert.ok(r.ok, !r.ok ? r.error : "");
  await until(settled(store));
  assert.deepEqual(r.value.automation, automation);
  assert.equal(r.value.size, "sketch");
  assert.equal(r.value.profile, "easy");
  features.patchAutomation(r.value.id, { report: { outcome: "found", summary: "Three entries", at: "" } });
  assert.deepEqual(features.get(r.value.id)?.automation, { ...automation, report: { outcome: "found", summary: "Three entries", at: "" } });
  const plain = await features.create({ repos: ["api"] });
  assert.ok(plain.ok);
  assert.ok(!("automation" in plain.value));
  features.patchAutomation(plain.value.id, { note: "x" });
  assert.equal(features.get(plain.value.id)?.automation, undefined, "only a run records these");
  await until(settled(store));
});
