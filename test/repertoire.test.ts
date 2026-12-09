// The repertoire's repo filter: features need every chosen repo, dropped repos any of them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { hasAllRepos, orphanMatchesRepos } from "../src/shared/repertoire.ts";

test("no repo chosen matches every feature", () => {
  assert.equal(hasAllRepos(["a", "b"], []), true);
  assert.equal(hasAllRepos([], []), true);
});

test("one repo chosen matches the features that included it", () => {
  assert.equal(hasAllRepos(["a", "b"], ["a"]), true);
  assert.equal(hasAllRepos(["b"], ["a"]), false);
});

test("two repos chosen match only features that included both", () => {
  assert.equal(hasAllRepos(["a", "b"], ["a", "b"]), true);
  assert.equal(hasAllRepos(["a"], ["a", "b"]), false);
  assert.equal(hasAllRepos(["b", "c"], ["a", "b"]), false);
});

test("extra repos on the feature still match", () => {
  assert.equal(hasAllRepos(["c", "b", "a", "d"], ["a", "b"]), true);
});

test("a dropped repo matches any of the chosen repos", () => {
  assert.equal(orphanMatchesRepos("a", []), true);
  assert.equal(orphanMatchesRepos("a", ["a"]), true);
  assert.equal(orphanMatchesRepos("b", ["a", "b"]), true);
  assert.equal(orphanMatchesRepos("c", ["a", "b"]), false);
});
