import assert from "node:assert/strict";
import { test } from "node:test";
import { highlightLines, languageFor } from "../src/renderer/src/highlight.ts";

test("languageFor: known extensions and names, null for the rest", () => {
  assert.equal(languageFor("src/main/index.ts"), "typescript");
  assert.equal(languageFor("src/renderer/src/App.tsx"), "typescript");
  assert.equal(languageFor("package.json"), "json");
  assert.equal(languageFor("docs/README.MD"), "markdown");
  assert.equal(languageFor("Makefile"), "makefile");
  assert.equal(languageFor("data/blob.xyz"), null);
  assert.equal(languageFor("LICENSE"), null);
  assert.equal(languageFor(".gitignore"), null, "a dot file is a name, not an extension");
});

test("highlightLines: one HTML string per input line, a block comment's span open on each of its lines", () => {
  const text = ["const a = 1;", "/* one", "   two", "   three */", "", "let b = `x", "y`;"].join("\n");
  const lines = highlightLines(text, "typescript");
  assert.ok(lines);
  assert.equal(lines.length, 7);
  for (const i of [1, 2, 3]) {
    assert.match(lines[i], /^<span class="hljs-comment">/, `line ${i + 1} opens the comment`);
    assert.match(lines[i], /<\/span>$/, `line ${i + 1} closes it again`);
  }
  assert.equal(lines[4], "");
  assert.match(lines[0], /<span class="hljs-keyword">const<\/span>/);
  // Each line is balanced HTML, so it can be drawn on its own.
  for (const l of lines) assert.equal((l.match(/<span/g) ?? []).length, (l.match(/<\/span>/g) ?? []).length);
  // Stripped of tags and unescaped, the lines are the text again.
  const plain = lines.map((l) => l.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&"));
  assert.deepEqual(plain, text.split("\n"));
});

test("highlightLines: escapes the text, keeps a trailing empty line, and is null when unknown or too large", () => {
  const lines = highlightLines('<a href="x">&</a>\n', "xml");
  assert.ok(lines);
  assert.equal(lines.length, 2);
  assert.doesNotMatch(lines[0].replace(/<\/?span[^>]*>/g, ""), /[<>]/, "no raw markup from the file");
  assert.equal(highlightLines("plain", null), null);
  assert.equal(highlightLines("x\n".repeat(6000), "typescript"), null);
  assert.equal(highlightLines("x".repeat(250_000), "typescript"), null);
});
