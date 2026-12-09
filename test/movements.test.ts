// The sidebar's release bars: each repo in its last movement only, and only the stages someone has reached.
import assert from "node:assert/strict";
import { test } from "node:test";
import { lastMovementReleases } from "../src/shared/movements.ts";
import { deployProgress, reachedStages } from "../src/shared/stages.ts";

const rel = (repo: string) => ({ repo });
const pf = (n: number, repos: string[], superseded?: boolean) => ({ n, releases: repos.map(rel), ...(superseded ? { superseded } : {}) });
const shown = (rows: ReturnType<typeof lastMovementReleases<ReturnType<typeof pf>>>) => rows.map((r) => [r.platform.n, r.releases.map((x) => x.repo)]);

test("a repo two movements merged is followed in the later one only; one only the first merged stays there", () => {
  assert.deepEqual(shown(lastMovementReleases([pf(1, ["a", "b"]), pf(2, ["a"])], [])), [
    [1, ["b"]],
    [2, ["a"]],
  ]);
});

test("a superseded movement is left out and takes no repo from an earlier one", () => {
  assert.deepEqual(shown(lastMovementReleases([pf(1, ["a"]), pf(2, ["a"], true)], [])), [[1, ["a"]]]);
});

test("the current movement takes a repo with an open, draft or merged PR, not one with a closed PR or none", () => {
  const past = [pf(1, ["a", "b", "c", "d", "e"])];
  const current = [
    { name: "a", pr: { state: "OPEN" } },
    { name: "b", pr: { state: "MERGED" } },
    { name: "c", pr: { state: "CLOSED" } },
    { name: "d" },
    { name: "e", pr: null },
  ];
  assert.deepEqual(shown(lastMovementReleases(past, current)), [[1, ["c", "d", "e"]]]);
  assert.deepEqual(shown(lastMovementReleases(past, [{ name: "e", pr: { state: "DRAFT" } }])), [[1, ["a", "b", "c", "d"]]]);
});

test("a movement every repo moved on from is left with none (its row is not shown)", () => {
  assert.deepEqual(shown(lastMovementReleases([pf(1, ["a"]), pf(2, ["a"])], [{ name: "a", pr: { state: "OPEN" } }])), [
    [1, []],
    [2, []],
  ]);
});

const STAGES = ["release", "test", "prod"];
const repo = (name: string, tagged: string[]) => ({ name, stages: STAGES, release: tagged.map((stage) => ({ stage, tags: [`${name}_${stage}`] })) });

test("a stage shows once one of its repos is tagged for it or there, keeping its place for its colour", () => {
  const r = reachedStages(deployProgress([repo("a", ["release", "test"]), repo("b", ["release"])]));
  assert.deepEqual(r.map((p) => [p.stage, p.index, p.done, p.total]), [
    ["release", 0, 2, 2],
    ["test", 1, 1, 2],
  ]);
  // Tagged for prod but not running there yet: a deploy has started, so prod shows.
  const pending = reachedStages(deployProgress([{ ...repo("a", ["release", "prod"]), running: { versions: [{ component: "", env: "prod", version: "1", contains: false }] } }]));
  assert.deepEqual(pending.map((p) => [p.stage, p.index, p.done, p.pending]), [
    ["release", 0, 1, 0],
    ["prod", 2, 0, 1],
  ]);
});

test("nothing reached: no stage at all", () => {
  assert.deepEqual(reachedStages(deployProgress([repo("a", []), repo("b", [])])), []);
});
