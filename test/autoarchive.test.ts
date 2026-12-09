// Features that archive themselves: a sketch once merged, a piece once in prod, a symphony never.
import assert from "node:assert/strict";
import { test } from "node:test";
import { autoArchiveReason } from "../src/main/core/autoarchive.ts";
import type { PrDetails } from "../src/shared/github.ts";
import type { Feature, FeatureOverview, RepoOverview } from "../src/shared/types.ts";

const feature = (over: Partial<Feature> = {}) => ({ id: "f", name: "autumn-leaves", folder: "/x", createdAt: "", archived: false, port: 45000, repos: [], ...over }) as Feature;
const pr = (state: PrDetails["state"]) => ({ number: 1, state, mergeCommit: "abc" }) as PrDetails;
const clean = { uncommitted: 0, ahead: 0, aheadBase: 0, behindBase: 0, pushed: true };
const repo = (name: string, over: Partial<RepoOverview> = {}): RepoOverview => ({ name, branch: "b", local: clean, pr: pr("MERGED"), ...over });
const ov = (repos: RepoOverview[]) => ({ id: "f", progress: { done: 0, total: 0 }, todosOpen: 0, errors: [], repos }) as FeatureOverview;
const inProd = (name: string, prod: boolean) => repo(name, { stages: ["release", "test", "prod"], release: [{ stage: "release", tags: ["v1"] }, { stage: "test", tags: ["t1"] }, { stage: "prod", tags: prod ? ["p1"] : [] }] });

test("a sketch archives itself once merged, and not before", () => {
  const sketch = feature({ size: "sketch" });
  assert.equal(autoArchiveReason(sketch, ov([repo("web")]), false), "merged");
  assert.equal(autoArchiveReason(sketch, ov([repo("web"), repo("api", { pr: null })]), false), "merged", "a repo never worked on does not hold it back");
  assert.equal(autoArchiveReason(sketch, ov([repo("web", { pr: pr("OPEN") })]), false), null, "a PR still open");
  assert.equal(autoArchiveReason(sketch, ov([repo("web"), repo("api", { pr: null, local: { ...clean, aheadBase: 2 } })]), false), null, "commits without a PR");
  assert.equal(autoArchiveReason(sketch, ov([repo("web", { local: { ...clean, uncommitted: 1 } })]), false), null, "uncommitted changes");
  assert.equal(autoArchiveReason(sketch, ov([repo("web", { pr: pr("CLOSED") })]), false), null, "nothing merged");
  assert.equal(autoArchiveReason(sketch, ov([repo("web")]), true), null, "a chat or program is busy");
});

test("a piece archives itself once every merged repo tracked for prod is there; a symphony never does", () => {
  const piece = feature();
  assert.equal(autoArchiveReason(piece, ov([inProd("web", true), inProd("api", true)]), false), "premiered in prod");
  assert.equal(autoArchiveReason(piece, ov([inProd("web", true), inProd("api", false)]), false), null, "one repo not in prod yet");
  assert.equal(autoArchiveReason(piece, ov([repo("web")]), false), null, "nothing tracked for prod: it cannot be verified, so it stays");
  const running = repo("bff", {
    stages: [],
    running: { versions: [{ component: "north", env: "prod", version: "x", contains: true }, { component: "south", env: "prod", version: "y", contains: false }] },
  });
  assert.equal(autoArchiveReason(piece, ov([running]), false), null, "verified by what runs: one brand does not have it yet");
  assert.equal(autoArchiveReason(feature({ size: "symphony" }), ov([inProd("web", true)]), false), null);
  assert.equal(autoArchiveReason(feature({ platforms: [{ n: 1, startedAt: "", endedAt: "", repos: [] }] }), ov([inProd("web", true)]), false), null, "with movements it is a symphony");
});

test("Archive turned off in the feature's ✈️/🧞 menu: it stays until archived by hand", () => {
  assert.equal(autoArchiveReason(feature({ size: "sketch", autoSteps: { archive: false } }), ov([repo("web")]), false), null);
  assert.equal(autoArchiveReason(feature({ size: "sketch", autoSteps: { archive: true } }), ov([repo("web")]), false), "merged");
  assert.equal(autoArchiveReason(feature({ size: "sketch", autoSteps: { merge: false } }), ov([repo("web")]), false), "merged", "other steps off do not hold it");
});

test("started from a tag into a support branch: not archived until that branch is merged into the default one", () => {
  const fromTag = { tag: "v1.0", commit: "abc", target: "hotfix/v1.0", defaultBase: "origin/main", created: true };
  const sketch = feature({ size: "sketch", repos: [{ name: "web", source: "/s", path: "/x/web", branch: "b", baseRef: "origin/hotfix/v1.0", setup: "ok", fromTag }] });
  assert.equal(autoArchiveReason(sketch, ov([repo("web", { mergedBack: false })]), false), null, "merged into hotfix/v1.0, not into main yet");
  assert.equal(autoArchiveReason(sketch, ov([repo("web", { mergedBack: true })]), false), "merged");
  // Into the default branch itself: the overview has no merge-back to wait for.
  const direct = feature({ size: "sketch", repos: [{ ...sketch.repos[0], baseRef: "origin/main", fromTag: { ...fromTag, target: "main", created: false } }] });
  assert.equal(autoArchiveReason(direct, ov([repo("web")]), false), "merged");
});
