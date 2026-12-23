import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkChannel, checkRemoteCall, dispatchGuarded, handlerEntry } from "../src/main/core/remote-guard.ts";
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

test("Fix this on a failing check works from Offstage's desktop layout, with its arguments checked", () => {
  assert.equal(remoteAllowed("checks:fix"), true);
  assert.ok(REMOTE_SCHEMAS["checks:fix"]);
  assert.equal(checkRemoteCall("checks:fix", ["f", "app", "c1", "build"], "test"), null);
  assert.match(String(checkRemoteCall("checks:fix", ["f", "app", "c1"], "test")), /bad arguments/);
  assert.match(String(checkRemoteCall("checks:fix", ["f", "app", "c1", 3], "test")), /bad arguments/);
});

test("Automations works from Offstage's desktop layout, with its arguments checked", () => {
  const automation = { name: "Changelog", prompt: "Update it", repo: "web", schedule: { every: "week", day: 1, at: "07:00" }, enabled: true };
  assert.equal(checkRemoteCall("automations:overview", [], "test"), null);
  assert.equal(checkRemoteCall("automations:save", [automation], "test"), null);
  assert.equal(checkRemoteCall("automations:save", [{ ...automation, id: "a", profile: "easy", maxUsd: 2, schedule: { every: "hour", minute: 5 } }], "test"), null);
  assert.match(String(checkRemoteCall("automations:save", [{ ...automation, schedule: { every: "cron", at: "* * * * *" } }], "test")), /bad arguments/);
  assert.equal(checkRemoteCall("automations:revise", ["f", "Shorter"], "test"), null);
  assert.match(String(checkRemoteCall("automations:revise", ["f"], "test")), /bad arguments/);
  for (const c of ["run", "approve", "discard", "archive", "remove", "dismissError"]) assert.equal(checkRemoteCall(`automations:${c}`, ["x"], "test"), null, c);
});

test("setting a Jira status works from Offstage's desktop layout, with its arguments checked", () => {
  assert.equal(checkRemoteCall("jira:transitions", ["f", "ABC-1"], "test"), null);
  assert.equal(checkRemoteCall("jira:setStatus", ["f", "ABC-1", "11"], "test"), null);
  assert.equal(checkRemoteCall("jira:giveBack", ["f", "ABC-1"], "test"), null);
  assert.match(String(checkRemoteCall("jira:setStatus", ["f", "ABC-1"], "test")), /bad arguments/);
});

test("a wrong argument shape is refused before the handler", () => {
  assert.match(String(checkRemoteCall("chat:send", [42, "hi"], "test")), /bad arguments/);
  assert.match(String(checkRemoteCall("chat:send", [], "test")), /bad arguments/);
  assert.match(String(checkRemoteCall("chat:send", ["a", "b", "c"], "test")), /bad arguments/);
  assert.match(String(checkRemoteCall("github:merge", ["f", "r", "force"], "test")), /bad arguments/);
  assert.match(String(checkRemoteCall("todolist:save", ["nope"], "test")), /bad arguments/);
  assert.equal(checkRemoteCall("todolist:save", [{ items: [], extra: 1 }], "test"), null);
});

test("dispatchGuarded: a good call reaches the handler; a refused one never does", async () => {
  const calls: unknown[][] = [];
  const fn = (...a: unknown[]) => {
    calls.push(a);
    return "ok";
  };
  const handlers = new Map([
    ["chat:send", handlerEntry("chat:send", fn)],
    ["config:save", handlerEntry("config:save", fn)],
    ["term:list", handlerEntry("term:list", fn)],
  ]);
  assert.equal(handlers.get("chat:send")?.schema, REMOTE_SCHEMAS["chat:send"]);
  assert.equal(handlers.get("config:save")?.schema, undefined);

  assert.equal(await dispatchGuarded(handlers, "chat:send", ["chat-1", "hello"]), "ok");
  assert.deepEqual(calls, [[undefined, "chat-1", "hello"]]);

  await assert.rejects(dispatchGuarded(handlers, "chat:send", [42, "hello"]), /Refused: bad arguments \(argument 0\)/);
  await assert.rejects(dispatchGuarded(handlers, "chat:send", ["chat-1"]), /Refused: bad arguments/);
  await assert.rejects(dispatchGuarded(handlers, "config:save", [{ bash: "/tmp/evil" }]), /Refused: .*allow-list/);
  await assert.rejects(dispatchGuarded(handlers, "term:list", []), /Refused: .*allow-list/);
  await assert.rejects(dispatchGuarded(handlers, "foo:bar", []), /Unknown request/);
  assert.equal(calls.length, 1);
});

test("the Changes view's edits are remote-callable with their shapes checked", () => {
  assert.equal(checkRemoteCall("files:write", ["f", "r", "a.ts", "new", "old"], "test"), null);
  assert.match(String(checkRemoteCall("files:write", ["f", "r", "a.ts", "new"], "test")), /bad arguments/);
  assert.equal(checkRemoteCall("diff:discardHunk", ["f", "r", "a.ts", 0, "@@ -1 +1 @@"], "test"), null);
  assert.match(String(checkRemoteCall("diff:discardHunk", ["f", "r", "a.ts", -1, "@@"], "test")), /bad arguments/);
});

test("a refusal is logged with the channel, the entry point and the reason", async (t) => {
  const warned: string[] = [];
  t.mock.method(console, "warn", (m: unknown) => void warned.push(String(m)));
  assert.ok(checkRemoteCall("config:save", [{}], "offstage"));
  assert.ok(checkRemoteCall("chat:send", [1, 2], "radio"));
  assert.match(warned[0] ?? "", /\[remote\] refused offstage call to "config:save": .*allow-list/);
  assert.match(warned[1] ?? "", /\[remote\] refused radio call to "chat:send": bad arguments/);
});
