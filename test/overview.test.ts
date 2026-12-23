import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { appendLog, writeDoc } from "../src/main/core/docs.ts";
import { featureOverview, jiraMoved } from "../src/main/core/overview.ts";
import type { Feature } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-ov-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

test("the overview joins reports, git, PRs and Jira per repo", async () => {
  const src = join(tmp, "src-web");
  execFileSync("git", ["init", "-q", src]);
  execFileSync("git", ["remote", "add", "origin", "git@github.com:o/web.git"], { cwd: src });
  const plain = join(tmp, "src-api");
  execFileSync("git", ["init", "-q", plain]); // no GitHub remote
  const folder = join(tmp, "finse");
  mkdirSync(folder, { recursive: true });
  writeDoc(folder, "plan", "- [x] a\n- [ ] b\n");
  appendLog(folder, { from: "web", status: "in-review", text: "PR open" });
  const f: Feature = {
    id: "f", name: "finse", folder, createdAt: "", archived: false, port: 41000,
    repos: [
      { name: "web", source: src, path: src, branch: "superconductor/ABC-2-finse", baseRef: "main", setup: "none" },
      { name: "api", source: plain, path: plain, branch: "superconductor/ABC-3-finse", baseRef: "main", setup: "none" },
    ],
  };
  const asked: unknown[] = [];
  const ov = await featureOverview(f, {
    github: { branchStatus: async (p: string) => ({ uncommitted: p === src ? 1 : 0, ahead: 2, behind: 0, behindBase: 3, aheadBase: 4, upstream: p === src ? "origin/ABC-2_GiftReceipts" : "origin/superconductor/ABC-3-finse" }) } as never,
    prs: { get: async (qs: unknown) => (asked.push(qs), { prs: { web: { number: 7 } } }) } as never,
    jira: () => ({ statuses: async (keys: string[]) => ({ "ABC-1": { key: "ABC-1", status: "In Progress", category: "indeterminate" }, ...(keys.includes("ABC-2") ? { "ABC-2": { key: "ABC-2", status: "Done", category: "done" } } : {}) }) }) as never,
    jiraOf: () => ({ task: "ABC-1", subtasks: { web: "ABC-2", api: "ABC-3" } }),
  });
  assert.deepEqual(asked, [[{ repo: "web", slug: "o/web", branch: "ABC-2_GiftReceipts" }]], "only repos on GitHub are asked about, by the name their branch was pushed under");
  assert.equal(ov.repos[0].branch, "superconductor/ABC-2-finse", "the local branch is still the one shown");
  assert.deepEqual(ov.progress, { done: 1, total: 2 });
  assert.equal((ov.task as { status: string }).status, "In Progress");
  const [web, api] = ov.repos;
  assert.equal(web.reported?.status, "in-review");
  assert.deepEqual(web.local, { uncommitted: 1, ahead: 2, aheadBase: 4, behindBase: 3, pushed: true, upstream: "ABC-2_GiftReceipts" });
  assert.equal(web.pr?.number, 7);
  assert.equal(api.pr, undefined, "not on GitHub: unknown, not 'no PR'");
  assert.equal((web.jira as { status: string }).status, "Done");
  assert.deepEqual(api.jira, { key: "ABC-3" }, "unknown to Jira: just the key");
});

test("an issue just moved from here shows its own status, not the one Jira's search still has", async () => {
  const f = { id: "lag", name: "lag", folder: join(tmp, "lag"), createdAt: "", archived: false, port: 41000, repos: [] } as Feature;
  const read: string[] = [];
  let direct = true;
  const at = (key: string, status: string) => ({ key, status, category: "indeterminate" });
  const jira = {
    statuses: async () => (read.push("search"), { "LAG-1": at("LAG-1", "In Review"), "LAG-2": at("LAG-2", "To Do") }),
    statusNow: async (key: string) => {
      read.push(key);
      if (!direct) throw new Error("no access");
      return at(key, "In Test");
    },
  };
  const shown = async () => {
    const ov = await featureOverview(f, { github: {} as never, prs: { get: async () => ({ prs: {} }) } as never, jira: () => jira as never, jiraOf: () => ({ task: "LAG-1", subtasks: { web: "LAG-2" } }) });
    return [(ov.task as { status: string }).status, read.splice(0)];
  };
  assert.deepEqual(await shown(), ["In Review", ["search"]]);
  assert.deepEqual(await shown(), ["In Review", []], "kept for a minute");
  jiraMoved("LAG-1");
  assert.deepEqual(await shown(), ["In Test", ["LAG-1", "search"]], "what was kept is dropped, and only the moved issue is read by itself");
  assert.deepEqual(await shown(), ["In Test", ["LAG-1", "search"]], "nothing is kept while the search can lag");
  direct = false;
  assert.deepEqual(await shown(), ["In Review", ["LAG-1", "search"]]);
  jiraMoved("LAG-1", Date.now() - 60_000);
  assert.deepEqual(await shown(), ["In Review", ["search"]], "the search has caught up after a minute");
});

test("PRs are looked up by the branch the worktree is on now, and the switch is recorded", async () => {
  const src = join(tmp, "src-shop");
  execFileSync("git", ["init", "-q", src]);
  execFileSync("git", ["remote", "add", "origin", "git@github.com:o/shop.git"], { cwd: src });
  const f: Feature = {
    id: "g", name: "tinglev", folder: join(tmp, "tinglev"), createdAt: "", archived: false, port: 41000,
    repos: [{ name: "shop", source: src, path: src, branch: "superconductor/tinglev", baseRef: "main", setup: "none" }],
  };
  const asked: unknown[] = [];
  const switched: string[] = [];
  const ov = await featureOverview(f, {
    github: { branchStatus: async () => ({ head: "ABC-8241_FixStartupMapping", uncommitted: 0, ahead: 0, behind: 0, behindBase: 0 }) } as never,
    prs: { get: async (qs: unknown) => (asked.push(qs), { prs: { shop: { number: 546, state: "MERGED" } } }) } as never,
    jira: () => null,
    jiraOf: () => ({ subtasks: {} }),
    onBranch: (id, repo, branch) => switched.push(`${id}/${repo}:${branch}`),
  });
  assert.deepEqual(asked, [[{ repo: "shop", slug: "o/shop", branch: "ABC-8241_FixStartupMapping" }]]);
  assert.equal(ov.repos[0].branch, "ABC-8241_FixStartupMapping");
  assert.equal(ov.repos[0].pr?.number, 546);
  assert.deepEqual(switched, ["g/shop:ABC-8241_FixStartupMapping"]);
});

test("where every merge is a release, a merged PR counts as released and in test; prod still needs its tag", async () => {
  const src = join(tmp, "src-bff");
  execFileSync("git", ["init", "-q", src]);
  execFileSync("git", ["remote", "add", "origin", "git@github.com:o/bff.git"], { cwd: src });
  const f: Feature = {
    id: "m", name: "moss", folder: join(tmp, "moss"), createdAt: "", archived: false, port: 41000,
    repos: [{ name: "bff", source: src, path: src, branch: "superconductor/moss", baseRef: "main", setup: "none" }],
  };
  const deps = (state: string) => ({
    github: { branchStatus: async () => ({ uncommitted: 0, ahead: 0, behind: 0, behindBase: 0 }) } as never,
    prs: { get: async () => ({ prs: { bff: { number: 12, state } } }) } as never,
    jira: () => null,
    jiraOf: () => ({ subtasks: {} }),
    stagesFor: () => [
      { name: "release", pattern: "*_v*" },
      { name: "test", pattern: "*_TEST_v*" },
      { name: "prod", pattern: "*_PROD_v*" },
    ],
    strategyFor: () => "merge" as const,
  });
  const merged = await featureOverview(f, deps("MERGED"));
  assert.equal(merged.repos[0].strategy, "merge");
  assert.deepEqual(merged.repos[0].release, [
    { stage: "release", tags: ["merged #12"] },
    { stage: "test", tags: ["merged #12"] },
    { stage: "prod", tags: [] },
  ]);
  const open = await featureOverview(f, deps("OPEN"));
  assert.equal(open.repos[0].release, undefined, "not merged: nothing released");
});

test("a repo started from a tag into a support branch: mergedBack says whether its merged work is in the default branch", async () => {
  const src = join(tmp, "src-tagged");
  const g = (...args: string[]) => execFileSync("git", ["-c", "user.email=t@e", "-c", "user.name=T", ...args], { cwd: src, encoding: "utf8" }).trim();
  execFileSync("git", ["init", "-q", "-b", "main", src]);
  g("remote", "add", "origin", "git@github.com:o/tagged.git");
  g("commit", "-q", "--allow-empty", "-m", "v1.0");
  const tagCommit = g("rev-parse", "HEAD");
  g("commit", "-q", "--allow-empty", "-m", "later on main");
  g("update-ref", "refs/remotes/origin/main", "HEAD");
  g("switch", "-q", "-c", "hotfix", tagCommit);
  g("commit", "-q", "--allow-empty", "-m", "the fix, merged into hotfix/v1.0");
  const fix = g("rev-parse", "HEAD");
  g("update-ref", "refs/remotes/origin/hotfix/v1.0", fix);
  const folder = join(tmp, "tagged-feature");
  mkdirSync(folder, { recursive: true });
  const fromTag = { tag: "v1.0", commit: tagCommit, target: "hotfix/v1.0", defaultBase: "origin/main", created: true };
  const f: Feature = { id: "t", name: "tagged", folder, createdAt: "", archived: false, port: 41000, repos: [{ name: "tagged", source: src, path: src, branch: "b", baseRef: "origin/hotfix/v1.0", setup: "none", fromTag }] };
  const deps = (state: string) => ({
    github: { branchStatus: async () => ({ uncommitted: 0, ahead: 0, behind: 0, behindBase: 0, aheadBase: 0 }) } as never,
    prs: { get: async () => ({ prs: { tagged: { number: 1, state, mergeCommit: fix } } }) } as never,
    jira: () => null,
    jiraOf: () => ({ subtasks: {} }),
  });
  assert.equal((await featureOverview(f, deps("MERGED"))).repos[0].mergedBack, false, "merged into hotfix/v1.0 only");
  g("switch", "-q", "main");
  g("merge", "-q", "--no-ff", "-m", "Merge hotfix/v1.0 into main", "hotfix");
  g("update-ref", "refs/remotes/origin/main", "HEAD");
  assert.equal((await featureOverview(f, deps("MERGED"))).repos[0].mergedBack, true, "now in main");
  const direct: Feature = { ...f, repos: [{ ...f.repos[0], baseRef: "origin/main", fromTag: { ...fromTag, target: "main" } }] };
  assert.equal((await featureOverview(direct, deps("MERGED"))).repos[0].mergedBack, undefined, "into the default branch: nothing to merge back");
});
