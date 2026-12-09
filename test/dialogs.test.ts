import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

// The renderer shows its own dialogs: the browser's confirm and alert would open the OS's sheet, out of the window's look.
const dir = new URL("../src/renderer/src/", import.meta.url);
const sources = readdirSync(dir)
  .filter((f) => /\.tsx?$/.test(f))
  .map((f) => ({ file: f, text: readFileSync(new URL(f, dir), "utf8") }));
const css = readFileSync(new URL("styles.css", dir), "utf8");

test("the renderer never calls the browser's confirm or alert", () => {
  const calls = sources.flatMap(({ file, text }) =>
    text.split("\n").flatMap((line, i) => (/(?<![\w$])(?:window\.)?(?:confirm|alert)\s*\(/.test(line) ? [`${file}:${i + 1}: ${line.trim()}`] : [])),
  );
  assert.deepEqual(calls, []);
});

test("every dialog with a backdrop has the close X", () => {
  const lacking = sources
    .filter(({ text }) => text.includes('className="dialog-backdrop'))
    .filter(({ file, text }) => file !== "Dialog.tsx" && !/<(?:DialogTitle|CloseX)\b/.test(text))
    .map(({ file }) => file);
  assert.deepEqual(lacking, []);
  // and in each file, as many Xs as dialogs
  for (const { file, text } of sources.filter((s) => s.file !== "Dialog.tsx")) {
    const dialogs = text.match(/className="dialog-backdrop/g)?.length ?? 0;
    const xs = text.match(/<(?:DialogTitle|CloseX)\b/g)?.length ?? 0;
    assert.equal(xs, dialogs, `${file}: ${dialogs} dialog(s), ${xs} close X(s)`);
  }
});

test("Dialog.tsx's own dialogs (text, choice, message) all use DialogTitle", () => {
  const text = sources.find((s) => s.file === "Dialog.tsx")!.text;
  const dialogs = text.match(/className="dialog-backdrop/g)?.length ?? 0;
  assert.equal(dialogs, 3);
  assert.equal(text.match(/<DialogTitle\b/g)?.length, dialogs);
});

test("the close X is hidden by default and drawn only under the Windows 3.11 scheme", () => {
  assert.match(css, /(?:^|\n)\.dialog-close \{ display: none; \}/);
  const win = /\[data-scheme="win311"\] \.dialog button\.dialog-close \{([^}]*)\}/.exec(css);
  assert.ok(win, "no win311 rule for the X");
  assert.match(win[1], /display: inline-flex/);
  assert.match(win[1], /background: #c00000/);
  // no other rule shows it
  const shown = [...css.matchAll(/([^{}]*\.dialog-close[^{}]*)\{([^}]*)\}/g)].filter(([, , body]) => /display:\s*([\w-]+)/.exec(body)?.[1] !== "none" && /display:/.test(body));
  for (const [, selector] of shown) assert.match(selector, /\[data-scheme="win311"\]/, `shown outside win311: ${selector.trim()}`);
});
