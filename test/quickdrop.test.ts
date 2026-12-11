// The × on a repo's tab shows only while the repo has no changes, no PR, and nothing is busy.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FileChange, WorkspaceChanges } from "../src/shared/diff.ts";
import { canQuickDrop } from "../src/renderer/src/quickDrop.ts";

const changes = (files: FileChange[] = []): WorkspaceChanges => ({ base: "abc", baseRef: "origin/main", files });
const file = (status: FileChange["status"]): FileChange => ({ path: "a.txt", status, additions: 1, deletions: 0, binary: false });
const clean = { changes: changes(), busyChat: false, overviewLoaded: true };

test("a loaded, empty diff with no PR, not archived and no busy chat: the × shows", () => {
  assert.equal(canQuickDrop(clean), true);
  assert.equal(canQuickDrop({ ...clean, archived: false, pr: undefined, error: undefined }), true);
});
test("not yet loaded: no ×", () => {
  assert.equal(canQuickDrop({ ...clean, changes: undefined }), false);
});
test("loading the changes failed: no ×", () => {
  assert.equal(canQuickDrop({ ...clean, error: "git failed" }), false);
});
test("any changed file, an untracked one too: no ×", () => {
  assert.equal(canQuickDrop({ ...clean, changes: changes([file("modified")]) }), false);
  assert.equal(canQuickDrop({ ...clean, changes: changes([file("untracked")]) }), false);
  assert.equal(canQuickDrop({ ...clean, changes: changes([file("added"), file("deleted")]) }), false);
});
test("the overview (and so the PR state) not loaded yet: no ×", () => {
  assert.equal(canQuickDrop({ ...clean, overviewLoaded: false }), false);
});
test("a PR: no ×", () => {
  assert.equal(canQuickDrop({ ...clean, pr: { number: 1, state: "OPEN" } }), false);
});
test("an archived feature: no ×", () => {
  assert.equal(canQuickDrop({ ...clean, archived: true }), false);
});
test("a chat working or waiting: no ×", () => {
  assert.equal(canQuickDrop({ ...clean, busyChat: true }), false);
});
