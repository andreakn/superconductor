import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { archivedFeature, type CleanupFeature, closeSubtasks, findEmptySubtasks, type FindDeps, mentionsKey, prSearchArgs } from "../src/main/core/subtaskcleanup.ts";
import type { JiraStatus } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-cleanup-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

/** A folder with a jira.txt (and an optional feature.json for an archive). */
function folder(name: string, jira: string, featureJson?: unknown): string {
  const dir = join(tmp, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "jira.txt"), jira);
  if (featureJson) writeFileSync(join(dir, "feature.json"), JSON.stringify(featureJson));
  return dir;
}
const checkout = (name: string) => {
  const dir = join(tmp, "checkouts", name);
  mkdirSync(dir, { recursive: true });
  return dir;
};

const status = (key: string, category: JiraStatus["category"] = "new", s = "To Do"): JiraStatus => ({ key, summary: `web: ${key}`, status: s, category, url: `https://j/browse/${key}` });

/** A fake Jira that knows these issues, and records each statuses() call's keys. */
function fakeJira(known: JiraStatus[]) {
  const asked: string[][] = [];
  return {
    asked,
    statuses: async (keys: string[]) => {
      asked.push(keys);
      return Object.fromEntries(known.filter((s) => keys.includes(s.key)).map((s) => [s.key, s]));
    },
  };
}

function deps(features: CleanupFeature[], known: JiraStatus[], prs: (cwd: string, branch: string | undefined, key: string) => boolean | Error): FindDeps & { asked: string[][]; prCalls: string[] } {
  const j = fakeJira(known);
  const prCalls: string[] = [];
  return {
    asked: j.asked,
    prCalls,
    features: () => features,
    checkout: () => undefined,
    jira: () => j,
    hasPr: async (cwd, branch, key) => {
      prCalls.push(`${key}@${branch ?? "-"}`);
      const r = prs(cwd, branch, key);
      if (r instanceof Error) throw r;
      return r;
    },
  };
}

test("a subtask without a PR is listed; one with a PR of any state, or already done, is not", async () => {
  const web = checkout("web");
  const f: CleanupFeature = {
    name: "song",
    title: "A thing",
    folder: folder("live", "SHOP-1\nweb: SHOP-2\napi: SHOP-3\napp: SHOP-4\n"),
    archived: false,
    repos: ["web", "api", "app"].map((name) => ({ name, branch: `feature/${name}`, path: web })),
  };
  const d = deps([f], [status("SHOP-2"), status("SHOP-3"), status("SHOP-4", "done", "Done")], (_c, branch) => branch === "feature/api"); // api's PR: merged or closed, any state
  const rows = await findEmptySubtasks(d);
  assert.deepEqual(rows, [{ key: "SHOP-2", feature: "A thing", archived: false, repo: "web", summary: "web: SHOP-2", status: "To Do", url: "https://j/browse/SHOP-2", reason: "no-pr" }]);
  assert.ok(!d.prCalls.some((c) => c.startsWith("SHOP-4")), "a done subtask is never looked up on GitHub");
  assert.ok(!d.asked.flat().includes("SHOP-1"), "the task itself is no candidate");
});

test("a subtask whose PR cannot be checked is listed as unchecked, with why", async () => {
  const web = checkout("web2");
  const f: CleanupFeature = { name: "song2", folder: folder("unchecked", "web: SHOP-10\ngone: SHOP-11\n"), archived: false, repos: [{ name: "web", branch: "b", path: web }] };
  const rows = await findEmptySubtasks(deps([f], [status("SHOP-10"), status("SHOP-11")], () => new Error("its origin is not on GitHub\nmore")));
  assert.deepEqual(
    rows.map((r) => [r.key, r.reason, r.detail]),
    [
      ["SHOP-10", "unchecked", "its origin is not on GitHub"],
      ["SHOP-11", "unchecked", "no checkout of gone on this machine"],
    ],
  );
});

test("a key Jira cannot find is listed as not found", async () => {
  const f: CleanupFeature = { name: "song3", folder: folder("missing", "web: SHOP-20\n"), archived: false, repos: [{ name: "web", branch: "b", path: checkout("w3") }] };
  const rows = await findEmptySubtasks(deps([f], [], () => false));
  assert.equal(rows[0].reason, "not-found");
  assert.equal(rows[0].key, "SHOP-20");
});

test("archived features and dropped repos are read, with the main checkout as where to ask", async () => {
  const src = checkout("api-main");
  const archive = folder("archive/2026-01-01_song4", "SHOP-30\nweb: SHOP-31\napi: SHOP-32\n", {
    archivedAt: "2026-01-01",
    feature: {
      id: "x",
      name: "song4",
      folder: "/gone",
      createdAt: "2025-12-01",
      archived: false,
      repos: [{ name: "web", branch: "feature/web", path: "/gone/web", source: src }],
      dropped: [{ name: "api", branch: "feature/api", baseRef: "origin/main", source: src, droppedAt: "2025-12-02" }],
    },
  });
  const a = archivedFeature(archive)!;
  assert.equal(a.archived, true);
  assert.equal(a.folder, archive);
  const d = deps([a], [status("SHOP-31"), status("SHOP-32")], (cwd) => (assert.equal(cwd, src), false));
  const rows = await findEmptySubtasks(d);
  assert.deepEqual(
    rows.map((r) => [r.key, r.repo, r.feature, r.archived, r.reason]),
    [
      ["SHOP-31", "web", "song4", true, "no-pr"],
      ["SHOP-32", "api", "song4", true, "no-pr"],
    ],
  );
  assert.deepEqual(d.prCalls.sort(), ["SHOP-31@feature/web", "SHOP-32@feature/api"]);
  assert.equal(archivedFeature(join(tmp, "nothing-here")), null);
});

test("a key named by two features is listed once", async () => {
  const w = checkout("dup");
  const one: CleanupFeature = { name: "one", folder: folder("dup1", "web: SHOP-40\n"), archived: false, repos: [{ name: "web", branch: "a", path: w }] };
  const two: CleanupFeature = { name: "two", folder: folder("dup2", "web: SHOP-40\n"), archived: true, repos: [{ name: "web", branch: "b", source: w }] };
  const d = deps([one, two], [status("SHOP-40")], () => false);
  const rows = await findEmptySubtasks(d);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].feature, "one");
  assert.deepEqual(d.asked, [["SHOP-40"]]);
});

test("Jira is asked in batches of at most 100 keys", async () => {
  const keys = Array.from({ length: 150 }, (_, i) => `BIG-${i + 1}`);
  const f: CleanupFeature = { name: "big", folder: folder("big", keys.map((k, i) => `r${i}: ${k}`).join("\n")), archived: false, repos: [] };
  const d = deps([f], keys.map((k) => status(k, "done")), () => false);
  assert.deepEqual(await findEmptySubtasks(d), []);
  assert.deepEqual(d.asked.map((a) => a.length), [100, 50]);
});

test("closing closes each key on its own and reports each outcome; others' subtasks are refused", async () => {
  const f: CleanupFeature = { name: "c", folder: folder("close", "web: SHOP-50\napi: SHOP-51\napp: SHOP-52\n"), archived: false, repos: [] };
  const closed: string[] = [];
  const out = await closeSubtasks(["SHOP-50", "SHOP-51", "SHOP-52", "SHOP-99"], {
    features: () => [f],
    jira: () => ({
      close: async (key: string) => {
        if (key === "SHOP-51") throw new Error("SHOP-51 (In Review) has no transition to a done status.");
        closed.push(key);
        return "Won't Do";
      },
    }),
  });
  assert.deepEqual(out, [
    { key: "SHOP-50", ok: true, status: "Won't Do" },
    { key: "SHOP-51", ok: false, error: "SHOP-51 (In Review) has no transition to a done status." },
    { key: "SHOP-52", ok: true, status: "Won't Do" },
    { key: "SHOP-99", ok: false, error: "not one of Superconductor's subtasks" },
  ]);
  assert.deepEqual(closed, ["SHOP-50", "SHOP-52"]);
});

test("a PR counts for a key only when it really names it (GitHub's search also finds the words apart)", () => {
  assert.ok(prSearchArgs("SHOP-12").includes('"SHOP-12"'), "the key is searched as a phrase");
  assert.equal(mentionsKey([{ title: "Show and act on auditions", body: "fake 2 things" }], "FAKE-2"), false);
  assert.equal(mentionsKey([{ title: "SHOP-120: other" }], "SHOP-12"), false);
  assert.equal(mentionsKey([{ title: "x", headRefName: "XSHOP-12_y" }], "SHOP-12"), false);
  assert.equal(mentionsKey([{ title: "[SHOP-12] Basket" }], "SHOP-12"), true);
  assert.equal(mentionsKey([{ title: "x", headRefName: "feature/shop-12_basket" }], "SHOP-12"), true);
  assert.equal(mentionsKey([{ title: "x", body: "Jira: https://acme.atlassian.net/browse/SHOP-12" }], "SHOP-12"), true);
});
