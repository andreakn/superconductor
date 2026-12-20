import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkChannel, checkRemoteCall } from "../src/main/core/remote-guard.ts";
import { REMOTE_ALLOWED, remoteAllowed, remoteDenied } from "../src/shared/remote-api.ts";
import { REMOTE_SCHEMAS } from "../src/shared/remote-schemas.ts";

test("the allow-list and the schemas list the same channels", () => {
  assert.deepEqual([...REMOTE_ALLOWED].sort(), Object.keys(REMOTE_SCHEMAS).sort());
});

test("every allowed channel has a handler registered in index.ts", () => {
  const src = readFileSync(new URL("../src/main/index.ts", import.meta.url), "utf8");
  for (const c of REMOTE_ALLOWED) assert.ok(src.includes(`"${c}"`), `${c} has no handler`);
});

test("channels not on the list are refused with a reason", () => {
  for (const c of ["config:save", "config:setJiraToken", "term:list", "shell:openPath", "radio:setStation", "app:update", "foo:bar", ""]) {
    assert.equal(remoteDenied(c), true, c);
    assert.match(String(checkChannel(c, "test")), /allow-list/);
    assert.match(String(checkRemoteCall(c, [], "test")), /allow-list/);
  }
});

test("an allowed channel keeps working; the update trio stays allowed", () => {
  assert.equal(remoteAllowed("chat:send"), true);
  assert.equal(checkRemoteCall("chat:send", ["chat-1", "hello"], "test"), null);
  assert.equal(checkRemoteCall("state:get", [], "test"), null);
  assert.equal(checkRemoteCall("jira:issue", ["ABC-1", null], "test"), null);
  for (const c of ["app:updateStart", "app:updateStatus", "app:checkForUpdate"]) assert.equal(remoteAllowed(c), true);
});

test("a wrong argument shape is refused before the handler", () => {
  assert.match(String(checkRemoteCall("chat:send", [42, "hi"], "test")), /bad arguments/);
  assert.match(String(checkRemoteCall("chat:send", [], "test")), /bad arguments/);
  assert.match(String(checkRemoteCall("chat:send", ["a", "b", "c"], "test")), /bad arguments/);
  assert.match(String(checkRemoteCall("github:merge", ["f", "r", "force"], "test")), /bad arguments/);
  assert.match(String(checkRemoteCall("todolist:save", ["nope"], "test")), /bad arguments/);
  assert.equal(checkRemoteCall("todolist:save", [{ items: [], extra: 1 }], "test"), null);
});
