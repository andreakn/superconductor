// The Playbill: each stage's version per repo, and the merged changes not there yet.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Playbill } from "../src/main/core/playbill.ts";
import {
  canTagGap,
  environmentStages,
  gapKey,
  gapLabel,
  githubRepoUrl,
  hasWaiting,
  isGapIgnored,
  newestTags,
  parseChange,
  parseIgnores,
  parseLog,
  pickTagRun,
  type PlaybillGap,
  pointTag,
  runState,
  siblingTags,
  tagActionsUrl,
  tagStage,
} from "../src/shared/playbill.ts";
import { git } from "../src/main/core/run.ts";
import { isIgnoredTag, parseStages } from "../src/shared/stages.ts";
import { iconsShown } from "../src/renderer/src/iconsFit.ts";

const STAGES = parseStages("release = *_v*\ntest = *_TEST_v*\nprod = *_PROD_v*");

test("a tag's stage and component: what the pattern's first * matched", () => {
  assert.deepEqual(tagStage("cda_TEST_v1.457", STAGES), { stage: "test", component: "cda" });
  assert.deepEqual(tagStage("cda_v1.457", STAGES), { stage: "release", component: "cda" });
  assert.deepEqual(tagStage("301-1_PROD_v1.148", STAGES), { stage: "prod", component: "301-1" });
  assert.equal(tagStage("bff@1.0.23", STAGES), undefined);
  assert.deepEqual(tagStage("v2", parseStages("prod = v*")), { stage: "prod", component: "" });
});

test("environments are the stages that are not mere releases; all of them when none is", () => {
  assert.deepEqual(environmentStages(STAGES), ["test", "prod"]);
  assert.deepEqual(environmentStages(parseStages("release = *_v*")), ["release"]);
});

test("the newest tag per component and stage, ignored tags left out", () => {
  const tags = ["cda_v1.458", "cda_TEST_v1.458", "cda_v1.457", "cda_PROD_v1.457", "cda_PROD_v9.000", "csa_TEST_v1.2"];
  const m = newestTags(tags, STAGES, ["cda_PROD_v9.000"]);
  assert.deepEqual(Object.fromEntries(m.get("cda")!), { release: "cda_v1.458", test: "cda_TEST_v1.458", prod: "cda_PROD_v1.457" });
  assert.deepEqual(Object.fromEntries(m.get("csa")!), { test: "csa_TEST_v1.2" });
});

test("ignoring a root tag also ignores its TEST and PROD derivatives", () => {
  const tags = ["cla_TEST_v49.4", "cla_v49.4", "cla_PROD_v49.4", "cla_TEST_v1.472", "cla_v1.472"];
  const m = newestTags(tags, STAGES, ["cla_v49.4"]);
  assert.deepEqual(Object.fromEntries(m.get("cla")!), { release: "cla_v1.472", test: "cla_TEST_v1.472" });
  assert.equal(isIgnoredTag("cla_TEST_v49.4", ["cla_v49.4"]), true);
  assert.equal(isIgnoredTag("cla_TEST_v49.5", ["cla_v49.4"]), false);
  assert.equal(isIgnoredTag("cla_v49.4", ["cla_TEST_v49.4"]), false, "a derivative does not ignore its root");
});

test("a stage marker after an existing root is a variant of it: cma_PROD,_v1.132 is no second root, and a variant no stage matches is left out", () => {
  const tags = ["cma_PROD,_v1.132", "cma_v1.132", "cma_TEST_v1.132", "cma_prod,_v1.131", "cma_PROD_v1.131", "cma_Staging_v1.130", "cma_v1.0", "cmb_v1.0"];
  const m = newestTags(tags, STAGES);
  assert.deepEqual([...m.keys()].sort(), ["cma", "cmb"], "one root per repo prefix, no cma_PROD, or cma_Staging");
  assert.deepEqual(Object.fromEntries(m.get("cma")!), { release: "cma_v1.132", test: "cma_TEST_v1.132", prod: "cma_PROD_v1.131" }, "the malformed ones are not the release, nor a stage");
  // Without a root to belong to, a prefix stays what it is (legacy prefixes).
  assert.deepEqual([...newestTags(["cma_PROD,_v1.1"], STAGES).keys()], ["cma_PROD,"]);
  // A variant a stage pattern does match is that stage of the root.
  assert.deepEqual(Object.fromEntries(newestTags(["cma_v1.2", "cma_STAGING_v1.2"], parseStages("release = *_v*\ntest = *_STAGING_v*")).get("cma")!), { release: "cma_v1.2", test: "cma_STAGING_v1.2" });
});

test("main-line commits as changes: merged PRs (merge, squash, Azure DevOps), branches, plain commits", () => {
  assert.deepEqual(parseChange("a", "Ann", "d", "Merge pull request #12 from me/feature/x-1", "\nAdd the thing\n\nmore"), { sha: "a", author: "Ann", date: "d", title: "Add the thing", pr: 12, branch: "feature/x-1" });
  assert.deepEqual(parseChange("b", "Bo", "d", "Fix it (#13)", ""), { sha: "b", author: "Bo", date: "d", title: "Fix it", pr: 13 });
  assert.equal(parseChange("c", "C", "d", "Merged PR 77: Do it", "").pr, 77);
  assert.equal(parseChange("e", "E", "d", "Merge branch 'origin/hotfix' into master", "").branch, "hotfix");
  assert.deepEqual(parseChange("f", "F", "d", "Bump version", ""), { sha: "f", author: "F", date: "d", title: "Bump version" });
  assert.equal(parseLog("a\x1fAnn\x1fd\x1fOne\x1f\x1e\nb\x1fBo\x1fd\x1fTwo (#2)\x1f\x1e\n").length, 2);
});

test("a tagging repo can tag the next release for what is merged but not in the first stage, nowhere else", () => {
  const change = { sha: "abc", title: "x", author: "a", date: "2026-01-01T00:00:00Z" };
  const toTest: PlaybillGap = { from: "", to: "test", changes: [change], total: 1 };
  assert.equal(canTagGap({ tagging: true }, toTest), true);
  assert.equal(canTagGap({}, toTest), false);
  assert.equal(canTagGap({ tagging: true }, { from: "test", to: "prod", changes: [change], total: 1 }), false);
  assert.equal(canTagGap({ tagging: true }, { from: "", to: "test", changes: [], total: 0 }), false);
});

test("gap labels say where a change is and where it is not yet", () => {
  assert.equal(gapLabel({ from: "", to: "test", changes: [], total: 0 }, "origin/master"), "Merged to master, not in test");
  assert.equal(gapLabel({ from: "test", to: "prod", changes: [], total: 0 }), "In test, not in prod");
});

test("the sidebar shows the icons that fit, the rest behind …", () => {
  assert.equal(iconsShown(8, 210), 8, "8 × 26 = 208 fits");
  assert.equal(iconsShown(9, 210), 7, "one short: 7 and the … button");
  assert.equal(iconsShown(7, 210, true), 7, "Board always behind …: 7 icons and the button fill the 8 places");
  assert.equal(iconsShown(8, 210, true), 7, "the button takes a place even when the row alone would fit");
  assert.equal(iconsShown(9, 186, true), 6, "the default window: Playbill to Automations, and the … button");
  assert.equal(iconsShown(3, 0), 0);
});

const tmp = mkdtempSync(join(tmpdir(), "superconductor-playbill-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const sh = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.email=t@e", "-c", "user.name=T", ...a], { cwd, encoding: "utf8" }).trim();

test("from a real repo: the versions in test and prod, and what is merged but not there", async () => {
  const origin = join(tmp, "origin");
  sh(tmp, "init", "-q", "-b", "main", origin);
  sh(origin, "commit", "-q", "--allow-empty", "-m", "start");
  for (const t of ["shop_v1.001", "shop_TEST_v1.001", "shop_PROD_v1.001"]) sh(origin, "tag", t);
  sh(origin, "checkout", "-q", "-b", "feat-a");
  sh(origin, "commit", "-q", "--allow-empty", "-m", "work on A");
  sh(origin, "checkout", "-q", "main");
  sh(origin, "merge", "-q", "--no-ff", "feat-a", "-m", "Merge pull request #1 from me/feat-a", "-m", "Add A");
  for (const t of ["shop_v1.002", "shop_TEST_v1.002"]) sh(origin, "tag", t);
  sh(origin, "commit", "-q", "--allow-empty", "-m", "Fix B (#2)");
  sh(origin, "commit", "-q", "--allow-empty", "-m", "pushed straight to main");
  const clone = join(tmp, "clone");
  sh(tmp, "clone", "-q", origin, clone);

  const pb = new Playbill({
    stagesFor: () => STAGES,
    featureOf: (repo, c) => (repo === "shop" && c.branch === "feat-a" ? { id: "f1", name: "fly-me-to-the-moon" } : undefined),
  });
  const bill = await pb.repo({ name: "shop", path: clone });
  assert.equal(bill.error, undefined);
  assert.equal(bill.mainLine, "origin/main");
  assert.equal(bill.components.length, 1);
  const [c] = bill.components;
  assert.equal(c.name, "shop");
  assert.deepEqual(
    c.points.map((p) => [p.stage, p.kind === "main" ? p.ref : p.version]),
    [
      ["", "origin/main"],
      ["test", "shop_TEST_v1.002"],
      ["prod", "shop_PROD_v1.001"],
    ],
  );
  assert.equal(c.release?.tag, "shop_v1.002");
  assert.equal(c.release?.deployed, true, "shop_TEST_v1.002 is on its commit: in test, not 'not deployed yet'");
  const [toTest, toProd] = c.gaps;
  assert.deepEqual(
    toTest.changes.map((x) => [x.title, x.pr]),
    [
      ["pushed straight to main", undefined],
      ["Fix B", 2],
    ],
  );
  assert.equal(toTest.total, 2);
  assert.deepEqual(
    toProd.changes.map((x) => [x.title, x.pr, x.branch, x.feature?.id]),
    [["Add A", 1, "feat-a", "f1"]],
    "one change per merged PR (first parent): the branch's own commit is not listed",
  );

  // What runs wins over the tags: prod runs 1.002, so nothing waits for prod.
  const running = new Playbill({ stagesFor: () => STAGES, running: async () => ({ versions: [{ component: "", env: "prod", version: "shop_v1.002+build.7" }] }) });
  const live = (await running.repo({ name: "shop", path: clone })).components[0];
  const prod = live.points.find((p) => p.stage === "prod")!;
  assert.equal(prod.from, "running");
  assert.equal(prod.ref, "shop_v1.002");
  assert.equal(live.gaps[1].total, 0);

  // On GitHub, each shown tag links to the Actions run it started, or its release tag's (a workflow pushed the stage
  // tag); a finished run is asked for once.
  const gh = join(tmp, "gh-clone");
  sh(tmp, "clone", "-q", origin, gh);
  sh(gh, "remote", "set-url", "origin", "https://github.com/o/shop.git");
  const asked: string[] = [];
  const withRuns = new Playbill({
    stagesFor: () => STAGES,
    git: (cwd, ...a) => (a[0] === "fetch" ? Promise.resolve("") : git(cwd, ...a)),
    tagRun: async (slug, tag) => {
      asked.push(tag);
      if (tag === "shop_v1.002") return { url: `https://github.com/${slug}/actions/runs/2`, name: "Release", status: "waiting" };
      if (tag === "shop_PROD_v1.001") return { url: `https://github.com/${slug}/actions/runs/1`, name: "Deploy", status: "completed", conclusion: "success" };
      return undefined;
    },
  });
  const ran = await withRuns.repo({ name: "shop", path: gh });
  assert.equal(ran.slug, "o/shop");
  const [rc] = ran.components;
  assert.equal(rc.points[0].run, undefined, "the main line has no tag");
  assert.equal(rc.points.find((p) => p.stage === "test")?.run?.url, "https://github.com/o/shop/actions/runs/2", "shop_TEST_v1.002 has no run: its release tag's");
  assert.equal(rc.points.find((p) => p.stage === "prod")?.run?.url, "https://github.com/o/shop/actions/runs/1", "its own run first");
  assert.equal(rc.release?.run?.url, "https://github.com/o/shop/actions/runs/2");
  assert.deepEqual(asked.sort(), ["shop_PROD_v1.001", "shop_TEST_v1.002", "shop_v1.002"], "each tag asked once");
  asked.length = 0;
  await withRuns.repo({ name: "shop", path: gh }, true);
  assert.deepEqual(asked.sort(), ["shop_TEST_v1.002", "shop_v1.002"], "the finished run is kept, the waiting one asked again");

  // A release tag no stage has yet is not deployed.
  sh(origin, "tag", "shop_v1.003");
  sh(clone, "fetch", "-q", "--tags", "origin");
  const ahead = (await new Playbill({ stagesFor: () => STAGES }).repo({ name: "shop", path: clone })).components[0];
  assert.equal(ahead.release?.tag, "shop_v1.003");
  assert.equal(ahead.release?.deployed, undefined);

  // A stray stage tag (shop_PROD,_v1.9, a comma from an old workflow) is no second row, nor is a deployment of it.
  sh(origin, "tag", "shop_PROD,_v1.9");
  sh(clone, "fetch", "-q", "--tags", "origin");
  const stray = await new Playbill({
    stagesFor: () => STAGES,
    running: async () => ({ versions: [{ component: "", env: "prod", tag: "shop_PROD,_v1.9", version: "shop_PROD,_v1.9" }] }),
  }).repo({ name: "shop", path: clone }, true);
  assert.deepEqual(stray.components.map((x) => x.name), ["shop"]);
  assert.equal(stray.components[0].release?.tag, "shop_v1.003", "the stray tag is not the release");

  // No stages, no tags of them: a note, not an error.
  const none = await new Playbill({ stagesFor: () => [] }).repo({ name: "shop", path: clone });
  assert.equal(none.components.length, 0);
  assert.match(none.note ?? "", /No release stages/);
  const missing = await new Playbill({ stagesFor: () => STAGES }).repo({ name: "gone", path: join(tmp, "nowhere") });
  assert.match(missing.error ?? "", /not there/);
});

test("GitHub links: the repo, and a tag's Actions runs (its deploy); none without a slug", () => {
  assert.equal(githubRepoUrl("o/r"), "https://github.com/o/r");
  assert.equal(tagActionsUrl("o/r", "cda_TEST_v1.457"), "https://github.com/o/r/actions?query=branch%3Acda_TEST_v1.457");
  assert.equal(githubRepoUrl(undefined), undefined);
  assert.equal(tagActionsUrl(undefined, "cda_TEST_v1.457"), undefined);
  assert.equal(tagActionsUrl("o/r", undefined), undefined);
});

test("a tag's siblings: the same version in the other stages", () => {
  assert.deepEqual(siblingTags("idp_TEST_v1.217", STAGES, ["release"]), ["idp_v1.217"]);
  assert.deepEqual(siblingTags("idp_TEST_v1.217", STAGES), ["idp_v1.217", "idp_PROD_v1.217"]);
  assert.deepEqual(siblingTags("idp_v1.217", STAGES, ["release"]), []);
  assert.deepEqual(siblingTags("v2", parseStages("test = test-v*\nprod = v*")), ["test-v2"]);
  assert.deepEqual(siblingTags("bff@1.0.23", STAGES), []);
});

test("a tag's run: the release or deploy workflow, else the newest; how it is doing", () => {
  const ci = { html_url: "https://g/runs/3", name: "CI", path: ".github/workflows/ci.yml", status: "completed", conclusion: "success" };
  const rel = { html_url: "https://g/runs/2", name: "Build", path: ".github/workflows/release-sweden-central.yaml", status: "waiting", conclusion: null };
  assert.deepEqual(pickTagRun([ci, rel]), { url: "https://g/runs/2", name: "Build", status: "waiting" });
  assert.equal(pickTagRun([ci])?.url, "https://g/runs/3");
  assert.equal(pickTagRun([]), undefined);
  assert.equal(runState({ url: "u", name: "Release (Sweden Central)", status: "waiting" }), "Release (Sweden Central), waiting");
  assert.equal(runState({ url: "u", name: "Deploy", status: "completed", conclusion: "failure" }), "Deploy, failure");
  assert.equal(runState({ url: "u", name: "Deploy", status: "in_progress" }), "Deploy, in progress");
});

test("a chip's tag: tags and running tags, never the main line or a bare commit", () => {
  assert.equal(pointTag({ stage: "test", kind: "test", version: "cda_TEST_v1.457", ref: "cda_TEST_v1.457", from: "tag" }), "cda_TEST_v1.457");
  assert.equal(pointTag({ stage: "prod", kind: "prod", version: "1.148", ref: "cda_PROD_v1.148", from: "running" }), "cda_PROD_v1.148");
  assert.equal(pointTag({ stage: "prod", kind: "prod", version: "1.148", ref: "0123456789abcdef0123456789abcdef01234567", from: "running" }), undefined);
  assert.equal(pointTag({ stage: "", kind: "main", version: "abc1234", ref: "origin/main", from: "main" }), undefined);
  assert.equal(pointTag({ stage: "test", kind: "test" }), undefined);
});

test("an ignored gap stays ignored until a newer change comes, per component", () => {
  const change = (sha: string) => ({ sha, title: sha, author: "a", date: "2026-12-01T00:00:00Z" });
  const gap: PlaybillGap = { from: "", to: "test", changes: [change("bbb"), change("aaa")], total: 2 };
  const ignores = { [gapKey("mi", "301-5", gap)]: "bbb" };
  assert.equal(isGapIgnored(ignores, "mi", "301-5", gap), true);
  assert.equal(isGapIgnored(ignores, "mi", "301-1", gap), false, "another component of the repo still counts");
  assert.equal(isGapIgnored(ignores, "mi", "301-5", { ...gap, to: "prod" }), false, "another gap still counts");
  const newer = { ...gap, changes: [change("ccc"), ...gap.changes], total: 3 };
  assert.equal(isGapIgnored(ignores, "mi", "301-5", newer), false, "a newer change shows it again");
  const deployed = { ...gap, changes: [change("bbb")], total: 1 };
  assert.equal(isGapIgnored(ignores, "mi", "301-5", deployed), true, "older ones reaching the stage leave it ignored");
  assert.equal(isGapIgnored(ignores, "mi", "301-5", { ...gap, changes: [], total: 0 }), false);

  const c = { name: "301-5", points: [], gaps: [gap] };
  assert.equal(hasWaiting(c), true);
  assert.equal(hasWaiting(c, (g) => isGapIgnored(ignores, "mi", "301-5", g)), false);
});

test("kept ignores: anything unreadable is none", () => {
  assert.deepEqual(parseIgnores(null), {});
  assert.deepEqual(parseIgnores("not json"), {});
  assert.deepEqual(parseIgnores("[1]"), {});
  assert.deepEqual(parseIgnores(JSON.stringify({ a: "x", b: 2 })), { a: "x" });
});
