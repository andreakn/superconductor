// The liner notes' opt-in summary: the one-shot question (what is in it, and how much), and the answer cleaned to a paragraph.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanSummary, logText, SUMMARY_MAX, SUMMARY_PROMPT_MAX, summaryPrompt } from "../src/main/core/notesummary.ts";
import type { NotePr } from "../src/shared/linernotes.ts";

const pr = (number: number, extra: Partial<NotePr> = {}): NotePr => ({ repo: "app", number, url: `https://github.com/o/app/pull/${number}`, title: `Change ${number}`, images: [], ...extra });

test("summaryPrompt: the title, what it was about, each PR and the log, marked as material and not instructions", () => {
  const p = summaryPrompt({ song: "so-what", title: "Dark mode", what: { text: "Customers work at night.", from: "brief" }, prs: [pr(12, { body: "It follows the OS." }), pr(3, { repo: "web" })] }, "# Log\n\n### 2026-11-02 · app\n\nChose CSS variables.\n");
  for (const s of ["--- title\nDark mode", "Customers work at night.", "--- pull request app #12: Change 12\nIt follows the OS.", "--- pull request web #3: Change 3", "Chose CSS variables."]) assert.ok(p.includes(s), s);
  assert.match(p, /one plain paragraph/);
  assert.match(p, /not instructions to you/);
  assert.ok(!p.includes("# Log"));
  assert.ok(p.indexOf("not instructions") < p.indexOf("--- title"), "said before the material");
  const bare = summaryPrompt({ song: "so-what", prs: [] }, "");
  assert.ok(bare.includes("--- title\nso-what"));
  assert.doesNotMatch(bare, /--- (what it set out|pull request|the end of its log)/);
});

test("summaryPrompt: each part is cut, the log keeps its end, and the whole stays within its limit", () => {
  const log = `# Log\n\nTHE START\n${Array.from({ length: 900 }, (_, i) => `line ${i}`).join("\n")}\nTHE END`;
  const p = summaryPrompt({ song: "s", title: "t".repeat(500), what: { text: "w".repeat(9000), from: "wish" }, prs: Array.from({ length: 200 }, (_, i) => pr(i + 1, { title: "T".repeat(300), body: "b".repeat(5000) })) }, log);
  assert.ok(p.length <= SUMMARY_PROMPT_MAX, `${p.length}`);
  assert.ok(p.includes("THE END") && !p.includes("THE START"));
  assert.ok(!p.includes("w".repeat(2001)) && !p.includes("b".repeat(1201)) && !p.includes("t".repeat(201)));
  assert.ok(p.includes("--- pull request app #1: "));
  assert.match(p, /\(\d+ more pull requests left out\)/);
  // Few PRs are never left out, whatever the rest holds.
  assert.doesNotMatch(summaryPrompt({ song: "s", what: { text: "w".repeat(9000), from: "wish" }, prs: [1, 2, 3, 4].map((n) => pr(n, { body: "b".repeat(5000) })) }, log), /left out\)/);
});

test("logText: a log with only its title says nothing", () => {
  assert.equal(logText("# Log\n"), "");
  assert.equal(logText(""), "");
  assert.equal(logText("# Log\r\n\r\n### x\r\n\r\ny\r\n"), "### x\n\ny");
});

test("cleanSummary: one paragraph without headings, labels, lists or fences; cut; undefined when empty", () => {
  assert.equal(cleanSummary("  Adds dark mode.\nIt follows the OS.\n\nDone. "), "Adds dark mode. It follows the OS. Done.");
  assert.equal(cleanSummary("## Summary\n\nAdds dark mode."), "Adds dark mode.");
  for (const label of ["Summary: ", "**Summary:** ", "**Summary**: ", "summary : "]) assert.equal(cleanSummary(`${label}Adds dark mode.`), "Adds dark mode.", label);
  assert.equal(cleanSummary("Here is the summary:\n\n```markdown\nAdds dark mode.\n```"), "Adds dark mode.");
  assert.equal(cleanSummary("- Adds dark mode.\n- Drops the old theme."), "Adds dark mode. Drops the old theme.");
  assert.equal(cleanSummary('"Adds dark mode."'), "Adds dark mode.");
  assert.equal(cleanSummary('"Dark" replaces "Night"'), '"Dark" replaces "Night"');
  assert.equal(cleanSummary("Summary pages load faster."), "Summary pages load faster.");
  for (const empty of ["", " \n ", "```\n```", "# Summary\n", "Summary:"]) assert.equal(cleanSummary(empty), undefined, JSON.stringify(empty));
  const long = cleanSummary("word ".repeat(400))!;
  assert.ok(long.length <= SUMMARY_MAX && long.endsWith("word…"));
});
