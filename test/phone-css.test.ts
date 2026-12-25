// What a finger and iOS need of the phone layout's CSS (renderer/src/phone/phone.css): 44px targets, 16px fields, and
// every rule under html.phone, so the window and the desktop layout never see it. The viewport is desk.test.ts's.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../src/renderer/src/phone/phone.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({ selector: selector.trim(), body }));
const px = (body: string, prop: string) => Number(new RegExp(`(?:^|[;\\s])${prop}:\\s*(\\d+(?:\\.\\d+)?)px`).exec(body)?.[1] ?? NaN);
const rule = (selector: string) => rules.find((r) => r.selector === selector)?.body ?? assert.fail(`no rule ${selector}`);

test("form controls are at least 16px, so iOS never zooms the page in on focus", () => {
  assert.ok(px(rule("html.phone .ph-app :is(input, textarea, select)"), "font-size") >= 16);
  const small = rules.filter((r) => /\b(input|textarea|select)\b/.test(r.selector) && px(r.body, "font-size") < 16).map((r) => r.selector);
  assert.deepEqual(small, [], "no rule sets a field under 16px");
});

test("buttons, fields and rows are at least 44px high", () => {
  assert.match(rule("html.phone"), /--tap:\s*44px/);
  assert.match(rule('html.phone .ph-app :is(button, select, summary, input:not([type="checkbox"]):not([type="radio"]))'), /min-height:\s*var\(--tap\)/);
  assert.match(rule("html.phone .composer textarea"), /min-height:\s*var\(--tap\)/);
  assert.match(rule("html.phone .todolist-row"), /min-height:\s*var\(--tap\)/);
  assert.ok(px(rule("html.phone .ph-row"), "min-height") >= 44);
  const low = rules.filter((r) => /button|select|summary|\.ph-row|\.ph-back|\.ph-icon|\.ph-folder-name|\.update-hint/.test(r.selector) && (px(r.body, "min-height") < 44 || px(r.body, "max-height") < 44 || px(r.body, "(?<!-)height") < 44)).map((r) => r.selector);
  assert.deepEqual(low, [], "no rule makes one lower");
});

test("every rule is the phone's own", () => {
  // Without what is in brackets, whose commas part no rules.
  const flat = (s: string): string => (/\([^()]*\)/.test(s) ? flat(s.replace(/\([^()]*\)/g, "")) : s);
  const loose = rules.filter((r) => !r.selector.startsWith("@") && !flat(r.selector).split(",").every((s) => s.trim().startsWith("html.phone"))).map((r) => r.selector);
  assert.deepEqual(loose, []);
});
