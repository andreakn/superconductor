// Jira subtasks are made with PRs, and only where the feature's task is not enough.
import assert from "node:assert/strict";
import { test } from "node:test";
import { prsGetSubtasks, reposNeedingSubtasks } from "../src/shared/subtaskNeed.ts";

const repo = (name: string) => ({ name });

test("reposNeedingSubtasks: a one-repo feature with a task needs no subtask", () => {
  const f = { repos: [repo("api")] };
  assert.deepEqual(reposNeedingSubtasks(f, f.repos, { task: "SHOP-1", subtasks: {} }), []);
});

test("reposNeedingSubtasks: a one-repo feature without a task still needs one", () => {
  const f = { repos: [repo("api")] };
  assert.deepEqual(reposNeedingSubtasks(f, f.repos, { subtasks: {} }), [repo("api")]);
});

test("reposNeedingSubtasks: in a multi-repo feature, repos without their own key need one", () => {
  const f = { repos: [repo("api"), repo("web")] };
  assert.deepEqual(reposNeedingSubtasks(f, f.repos, { task: "SHOP-1", subtasks: { api: "SHOP-2" } }), [repo("web")]);
  // Opening one repo's PR of a multi-repo feature: the task is still not enough.
  assert.deepEqual(reposNeedingSubtasks(f, [repo("web")], { task: "SHOP-1", subtasks: {} }), [repo("web")]);
});

test("prsGetSubtasks: only with a task, Jira on and more than one repo; a sketch only when Jira is required", () => {
  const two = { repos: [repo("api"), repo("web")] };
  const task = { task: "SHOP-1", subtasks: {} };
  assert.equal(prsGetSubtasks(two, task, "optional"), true);
  assert.equal(prsGetSubtasks(two, { subtasks: {} }, "required"), false, "no task to put them under");
  assert.equal(prsGetSubtasks(two, task, "off"), false);
  assert.equal(prsGetSubtasks({ repos: [repo("api")] }, task, "required"), false, "one repo: the task is its issue");
  assert.equal(prsGetSubtasks({ ...two, size: "sketch" }, task, "expected"), false);
  assert.equal(prsGetSubtasks({ ...two, size: "sketch" }, task, "required"), true);
});

test("a movement that asked for subtasks of its own gets them even with one repo", () => {
  const f = { repos: [repo("api")], platform: { ownSubtasks: true as const } };
  const task = { task: "SHOP-1", subtasks: {} };
  assert.equal(prsGetSubtasks(f, task, "optional"), true);
  assert.deepEqual(reposNeedingSubtasks(f, f.repos, task), [repo("api")]);
});
