import assert from "node:assert/strict";
import { test } from "node:test";
import { adfText } from "../src/main/core/adf.ts";
import { jiraBrief } from "../src/main/core/jira.ts";

const text = (t: string, ...marks: object[]) => ({ type: "text", text: t, ...(marks.length ? { marks } : {}) });
const p = (...content: object[]) => ({ type: "paragraph", content });
const doc = (...content: object[]) => ({ type: "doc", version: 1, content });
const li = (...content: object[]) => ({ type: "listItem", content });

test("a Jira description becomes markdown", () => {
  assert.equal(
    adfText(
      doc(
        { type: "heading", attrs: { level: 2 }, content: [text("Goal")] },
        p(text("Print "), text("gift", { type: "strong" }), text(" receipts, see "), text("the page", { type: "link", attrs: { href: "https://x.test/a" } }), { type: "hardBreak" }, { type: "mention", attrs: { text: "@Kari" } }),
        { type: "bulletList", content: [li(p(text("no prices")), { type: "bulletList", content: [li(p(text("nor totals")))] }), li(p(text("a code")))] },
        { type: "orderedList", attrs: { order: 3 }, content: [li(p(text("three")))] },
        { type: "taskList", content: [{ type: "taskItem", attrs: { state: "DONE" }, content: [text("draw it")] }, { type: "taskItem", attrs: { state: "TODO" }, content: [text("build it")] }] },
        { type: "codeBlock", attrs: { language: "ts" }, content: [text("a();\nb();")] },
        { type: "panel", content: [p(text("Mind the till."))] },
        { type: "table", content: [{ type: "tableRow", content: [{ type: "tableHeader", content: [p(text("A"))] }, { type: "tableHeader", content: [p(text("B|C"))] }] }, { type: "tableRow", content: [{ type: "tableCell", content: [p(text("1"))] }, { type: "tableCell", content: [p(text("2"))] }] }] },
        { type: "mediaSingle", content: [{ type: "media", attrs: { alt: "receipt.png" } }] },
        { type: "somethingNew", content: [p(text("kept"))] },
      ),
    ),
    [
      "## Goal",
      "Print **gift** receipts, see [the page](https://x.test/a)\n@Kari",
      "- no prices\n  - nor totals\n- a code",
      "3. three",
      "- [x] draw it\n- [ ] build it",
      "```ts\na();\nb();\n```",
      "Mind the till.",
      "| A | B\\|C |\n| --- | --- |\n| 1 | 2 |",
      "[attachment: receipt.png, only in Jira]",
      "kept",
    ].join("\n\n"),
  );
  for (const none of [null, undefined, {}, doc(), doc(p())]) assert.equal(adfText(none), "");
  assert.equal(adfText(" plain "), "plain");
});

test("the brief quotes the task's text and says it is Jira's, so none of it can pass for the user's", () => {
  const b = jiraBrief({ key: "S-1", summary: "Gift\nreceipts", url: "https://j/browse/S-1", description: "Print them.\n\n# Not a heading of the brief" })!;
  const [head, about, , ...quote] = b.trimEnd().split("\n").filter((l, i) => i !== 1);
  assert.equal(head, "# S-1: Gift receipts");
  assert.match(about, /^Read from Jira .*not a message from the user/);
  assert.deepEqual(quote, ["> Print them.", ">", "> # Not a heading of the brief"]);
  assert.equal(jiraBrief({ key: "S-1", summary: "x", url: "u" }), null);
  assert.match(jiraBrief({ key: "S-1", summary: "x", url: "u", description: "a".repeat(40_000) })!, /the rest is in Jira/);
});
