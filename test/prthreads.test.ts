import assert from "node:assert/strict";
import { test } from "node:test";
import { awaitingBless, blessableThread, type PrThread } from "../src/shared/github.ts";
import { sendableThread, threadsForFile, threadsToSend } from "../src/shared/prthreads.ts";

const t = (over: Partial<PrThread> = {}): PrThread => ({ path: "src/a.ts", line: 3, outdated: false, author: "copilot-pull-request-reviewer", body: "Hm", url: "u", replies: 0, trust: "copilot", ...over });

test("threads anchor at their side and line; outdated ones and those without a line are listed under the file", () => {
  const threads = [
    t({ url: "new", side: "new", line: 4 }),
    t({ url: "old", side: "old", line: 7 }),
    t({ url: "noside", line: 9 }),
    t({ url: "outdated", outdated: true, line: 5, originalLine: 2 }),
    t({ url: "noline", line: null, originalLine: 8 }),
    t({ url: "elsewhere", path: "src/b.ts" }),
  ];
  const r = threadsForFile(threads, "src/a.ts");
  assert.deepEqual(r.anchored.map((a) => [a.key, a.thread.url]), [["new:4", "new"], ["old:7", "old"], ["new:9", "noside"]]);
  assert.deepEqual(r.loose.map((x) => x.url), ["outdated", "noline"]);
});

test("only Copilot's, the user's own and blessed threads may be sent", () => {
  assert.deepEqual(
    (["copilot", "me", "blessed", "other", "dismissed"] as const).map((trust) => sendableThread(t({ trust }))),
    [true, true, true, false, false],
  );
  assert.equal(sendableThread(t({ trust: undefined, author: "alice" })), false, "an unmarked thread of a person is someone else's");
});

test("sending: the asked-for threads as read now, all sendable ones without a list; others', dismissed and unknown ones refused", () => {
  const pr = { threads: [t({ url: "c" }), t({ url: "m", trust: "me" }), t({ url: "o", author: "alice", trust: "other" }), t({ url: "d", trust: "dismissed" })] };
  const all = threadsToSend(pr);
  assert.ok(all.ok);
  assert.deepEqual(all.value.map((x) => x.url), ["c", "m"]);
  const one = threadsToSend(pr, ["m", "m"]);
  assert.ok(one.ok);
  assert.deepEqual(one.value.map((x) => x.url), ["m"]);
  const other = threadsToSend(pr, ["c", "o"]);
  assert.ok(!other.ok);
  assert.match(other.error, /alice's comment is not yours: bless it first/);
  assert.ok(!threadsToSend(pr, ["d"]).ok);
  const gone = threadsToSend(pr, ["resolved-meanwhile"]);
  assert.ok(!gone.ok);
  assert.match(gone.error, /not open/);
  assert.ok(!threadsToSend(pr, []).ok);
  assert.ok(!threadsToSend({ threads: [t({ trust: "other" })] }).ok, "nothing sendable");
});

test("only someone else's unanswered thread still at a line can be blessed, as awaitingBless offers (and main accepts)", () => {
  const threads = [
    t({ url: "open", author: "alice", trust: "other", hash: "h1" }),
    t({ url: "answered", author: "alice", trust: "other", hash: "h2", replies: 1 }),
    t({ url: "outdated", author: "alice", trust: "other", hash: "h3", outdated: true }),
    t({ url: "copilot" }),
    t({ url: "blessed", author: "alice", trust: "blessed", hash: "h4" }),
  ];
  assert.deepEqual(threads.filter(blessableThread).map((x) => x.url), ["open"]);
  assert.deepEqual(awaitingBless({ threads }).map((b) => b.url), ["open"], "the Changes view offers Bless on exactly what can be blessed");
  assert.equal(sendableThread(threads[1]!) || blessableThread(threads[1]!), false, "an answered thread of someone else's: neither sent nor blessed");
});

test("Fix this on one thread: someone else's is refused until blessed, then it goes alone", () => {
  const before = { threads: [t({ url: "x", author: "alice", trust: "other" }), t({ url: "c" })] };
  const refused = threadsToSend(before, ["x"]);
  assert.ok(!refused.ok);
  assert.match(refused.error, /bless it first/);
  const after = threadsToSend({ threads: [t({ url: "x", author: "alice", trust: "blessed" }), t({ url: "c" })] }, ["x"]);
  assert.ok(after.ok);
  assert.deepEqual(after.value.map((x) => x.url), ["x"]);
});
