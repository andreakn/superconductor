// Repo tab filter: all, not merged, not in test, not in prod.
import assert from "node:assert/strict";
import { test } from "node:test";
import { filterRepos } from "../src/shared/repofilter.ts";

const tag = (stage: string) => ({ stage, tags: ["v1"] });
const run = (env: string, contains: boolean | undefined) => ({ versions: [{ env, contains }] }) as never;

const repos = [
  { name: "a", pr: { state: "MERGED" }, stages: ["release", "test", "prod"], release: [tag("release"), tag("test"), tag("prod")] },
  { name: "b", pr: { state: "OPEN" }, stages: ["release", "test", "prod"], release: [tag("release"), tag("test")] },
  { name: "c", stages: ["release", "test", "prod"], release: [] },
];

test("all returns everything", () => {
  assert.deepEqual(filterRepos(repos, "all"), ["a", "b", "c"]);
});

test("unmerged hides MERGED PRs but keeps repos with no PR", () => {
  assert.deepEqual(filterRepos(repos, "unmerged"), ["b", "c"]);
});

test("a repo tagged for the test stage is hidden under untest, shown when not tagged", () => {
  assert.deepEqual(filterRepos(repos, "untest"), ["c"]);
  assert.deepEqual(filterRepos(repos, "unprod"), ["b", "c"]);
});

test("an environment running.sh reports counts as reached only when contains is true", () => {
  const r = (contains: boolean | undefined) => [{ name: "x", stages: ["test"], release: [tag("test")], running: run("test", contains) }];
  assert.deepEqual(filterRepos(r(true), "untest"), []);
  assert.deepEqual(filterRepos(r(false), "untest"), ["x"]); // tagged, not running yet
  assert.deepEqual(filterRepos(r(undefined), "untest"), ["x"]); // unknown is not reached, even if tagged
});

test("a repo with no stage of that kind is hidden", () => {
  const r = [{ name: "x", stages: ["release"], release: [] }, { name: "y" }];
  assert.deepEqual(filterRepos(r, "untest"), []);
  assert.deepEqual(filterRepos(r, "unprod"), []);
  assert.deepEqual(filterRepos(r, "unmerged"), ["x", "y"]);
});

test("the kept repo is always included, in order", () => {
  assert.deepEqual(filterRepos(repos, "unmerged", "a"), ["a", "b", "c"]);
  assert.deepEqual(filterRepos(repos, "untest", "a"), ["a", "c"]);
  assert.deepEqual(filterRepos(repos, "untest", "gone"), ["c"]);
});

test("an empty repo list", () => {
  for (const f of ["all", "unmerged", "untest", "unprod"] as const) assert.deepEqual(filterRepos([], f, "x"), []);
});
