// The tooltip on a tab's attention dot names the chats that want the user.
import assert from "node:assert/strict";
import { test } from "node:test";
import { attentionTitle } from "../src/shared/attention.ts";

test("nothing wants the user: no title", () => {
  assert.equal(attentionTitle([]), undefined);
  assert.equal(attentionTitle([{ title: "a", state: undefined }]), undefined);
});
test("one chat waiting names it", () => assert.equal(attentionTitle([{ title: "Fix login", state: "needs" }]), "Needs you: Fix login"));
test("several waiting say how many", () =>
  assert.equal(
    attentionTitle([
      { title: "a", state: "needs" },
      { title: "b", state: "needs" },
    ]),
    "2 chats need you: a, b",
  ));
test("finished chats are named", () =>
  assert.equal(
    attentionTitle([
      { title: "a", state: "done" },
      { title: "b", state: "done" },
      { title: "c", state: undefined },
    ]),
    "Finished while you were away: a, b",
  ));
test("waiting comes before finished", () =>
  assert.equal(
    attentionTitle([
      { title: "done one", state: "done" },
      { title: "waiting one", state: "needs" },
    ]),
    "Needs you: waiting one\nFinished while you were away: done one",
  ));
test("a blank title still names something", () => assert.equal(attentionTitle([{ title: " ", state: "needs" }]), "Needs you: Untitled chat"));
