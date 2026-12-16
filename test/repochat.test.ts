// A repo's Chat tab: the central chat beside the repo's own chats.
import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultRepoChat, repoChatTabs } from "../src/shared/repochat.ts";

type C = { id: string; repo?: string };
const central: C = { id: "c" };
const second: C = { id: "c2" };
const a1: C = { id: "a1", repo: "a" };
const a2: C = { id: "a2", repo: "a" };
const b1: C = { id: "b1", repo: "b" };

test("a repo without its own chat opens on the central chat", () => {
  assert.equal(defaultRepoChat([central, b1], "a"), central);
});

test("a repo with its own chat opens on it", () => {
  assert.equal(defaultRepoChat([central, a1, a2], "a"), a1);
});

test("no chats at all gives nothing", () => {
  assert.equal(defaultRepoChat([], "a"), undefined);
});

test("the central chat comes first in the tabs, then the repo's chats", () => {
  assert.deepEqual(repoChatTabs([a1, central, second, a2], "a"), [central, a1, a2]);
});

test("without a central chat the tabs are the repo's chats only", () => {
  assert.deepEqual(repoChatTabs([a1, b1], "a"), [a1]);
});

test("other repos' chats are left out", () => {
  assert.deepEqual(repoChatTabs([central, a1, b1], "b"), [central, b1]);
  assert.deepEqual(repoChatTabs([central, a1], "b"), [central]);
});

test("check again names the repo, the old report and asks for a fresh ReportStatus", async () => {
  const { checkAgainMessage } = await import("../src/shared/repochat.ts");
  const m = checkAgainMessage("cust-customer-loyalty-api", "blocked", "waits for the lib\nsecond line");
  assert.match(m, /cust-customer-loyalty-api/);
  assert.match(m, /"blocked": waits for the lib/);
  assert.doesNotMatch(m, /second line/);
  assert.match(m, /ReportStatus/);
});
