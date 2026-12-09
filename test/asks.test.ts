// What a chat waits for you on, in words: short (pager, autopilot) and in full (a paused wish's issue comment).
import assert from "node:assert/strict";
import { test } from "node:test";
import { ASK_INPUT_MAX, codeBlock, describeAsk, openAsk } from "../src/shared/asks.ts";
import type { ChatItem } from "../src/shared/chat.ts";

const permission = (tool: string, input: unknown, reason?: string) => ({ kind: "permission" as const, id: "p", tool, input, ...(reason ? { reason } : {}) });

test("Bash: the command in a code block, multi-line kept, its description and the reason", () => {
  const a = describeAsk(permission("Bash", { command: "cd x &&\n  ./scripts/x.sh --all", description: "Runs the script" }, "Not allowed by the rules"));
  assert.equal(a.short, "may it use Bash?", "the one-liner is unchanged");
  assert.equal(a.detail, "asks to run Bash:\n\n```sh\ncd x &&\n  ./scripts/x.sh --all\n```\n\nIts description: Runs the script\n\nWhy it asks: Not allowed by the rules");
  assert.equal(a.questions, undefined);
});

test("file tools name the file", () => {
  assert.equal(describeAsk(permission("Write", { file_path: "/repo/src/a.ts", content: "x".repeat(2000) })).detail, "asks to use Write on `/repo/src/a.ts`");
  assert.equal(describeAsk(permission("Edit", { file_path: "C:\\r\\b.ts", old_string: "a", new_string: "b" })).detail, "asks to use Edit on `C:\\r\\b.ts`");
  assert.equal(describeAsk(permission("Read", { file_path: "/etc/hosts" })).detail, "asks to use Read on `/etc/hosts`");
});

test("any other tool: its input as short JSON; none: just the tool", () => {
  assert.equal(describeAsk(permission("WebFetch", { url: "https://x.dev" })).detail, 'asks to use WebFetch:\n\n```json\n{"url":"https://x.dev"}\n```');
  assert.equal(describeAsk(permission("mcp__x__go", {})).detail, "asks to use mcp__x__go");
  assert.equal(describeAsk(permission("Bash", {})).detail, "asks to use Bash", "Bash without a command");
});

test("long input is cut to about 500 characters, and says so", () => {
  const long = `echo ${"a".repeat(1200)}`;
  const d = describeAsk(permission("Bash", { command: long })).detail;
  assert.ok(d.length < ASK_INPUT_MAX + 120, `${d.length}`);
  assert.match(d, /… \(705 more characters\)\n```$/);
  const j = describeAsk(permission("Other", { data: "b".repeat(2000) })).detail;
  assert.ok(j.length < ASK_INPUT_MAX + 120);
  assert.match(j, /more characters\)\n```$/);
});

test("a command with backticks cannot close the code block early", () => {
  assert.equal(codeBlock("echo ```hi```"), "````\necho ```hi```\n````");
  assert.equal(codeBlock("a `b`", "sh"), "```sh\na `b`\n```");
});

test("questions: each with its options, and kept to answer one by one", () => {
  const a = describeAsk({
    kind: "question",
    id: "q",
    answered: false,
    answers: null,
    questions: [
      { question: "Which page?", header: "Page", options: [{ label: "Settings", description: "" }, { label: "Home", description: "" }], multiSelect: false },
      { question: "Why?", header: "Why", options: [], multiSelect: false },
    ],
  });
  assert.equal(a.short, "Which page? / Why?");
  assert.equal(a.detail, "asks:\n\n- Which page? (Settings / Home)\n- Why?");
  assert.deepEqual(a.questions, ["Which page?", "Why?"]);
});

test("the open ask is the newest one not answered", () => {
  const items: ChatItem[] = [
    { kind: "permission", id: "1", tool: "Bash", input: {}, answer: true },
    { kind: "text", id: "t", text: "hi" },
    { kind: "permission", id: "2", tool: "Write", input: {} },
  ];
  assert.equal((openAsk(items) as { id: string }).id, "2");
  assert.equal(openAsk(items.slice(0, 2)), undefined);
});
