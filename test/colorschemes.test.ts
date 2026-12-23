import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { COLOR_SCHEMES } from "../src/shared/types.ts";
import { pairPage } from "../src/main/core/remote-pair.ts";

const css = readFileSync(new URL("../src/renderer/src/styles.css", import.meta.url), "utf8");
const VARS = ["--bg", "--sidebar", "--card", "--text", "--muted", "--border", "--accent", "--accent-soft"];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The declarations of the first rule whose selector is exactly `selector` (optionally inside a prefers-color-scheme: dark media query). */
function block(selector: string, inDarkMedia = false, text = css): Record<string, string> | null {
  const head = inDarkMedia ? `@media \\(prefers-color-scheme: dark\\) \\{\\s*${esc(selector)}` : `(?:^|\\n)${esc(selector)}`;
  const m = new RegExp(`${head}\\s*\\{([^}]*)\\}`).exec(text);
  if (!m) return null;
  const vars: Record<string, string> = {};
  for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) vars[d[1]] = d[2].trim();
  return vars;
}

/** WCAG 2 contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("contrast: the WCAG ratio, symmetric", () => {
  assert.equal(contrast("#000000", "#ffffff"), 21);
  assert.equal(contrast("#777777", "#777777"), 1);
  assert.equal(contrast("#ffffff", "#b5452f").toFixed(2), contrast("#b5452f", "#ffffff").toFixed(2));
  assert.ok(Math.abs(contrast("#767676", "#ffffff") - 4.54) < 0.01);
});

test("seven schemes, ember (the original look) first and the default", () => {
  assert.deepEqual(
    COLOR_SCHEMES.map((s) => s.id),
    ["ember", "ocean", "forest", "amber", "rose", "slate", "win311"],
  );
});

test("every other scheme has a light block and both dark blocks, each setting the eight surface and accent variables", () => {
  for (const { id } of COLOR_SCHEMES.slice(1)) {
    const light = block(`:root[data-scheme="${id}"]`);
    const dark = block(`:root[data-scheme="${id}"][data-theme="dark"]`);
    const system = block(`:root[data-scheme="${id}"]:not([data-theme="light"])`, true);
    // light-only win311 also sets the wish purple (dark mode's would put black text on dark purple)
    const vars = id === "win311" ? [...VARS, "--wish", "--wish-soft"] : VARS;
    for (const [name, b] of Object.entries({ light, dark, system })) {
      assert.ok(b, `${id}: no ${name} block`);
      assert.deepEqual(Object.keys(b).sort(), [...vars].sort(), `${id} ${name}: sets exactly the surface and accent variables`);
    }
    assert.deepEqual(system, dark, `${id}: system dark is the same palette as explicit dark`);
  }
});

test("the picker's swatches are the schemes' own sidebar and accent", () => {
  for (const s of COLOR_SCHEMES) {
    const light = s.id === "ember" ? block(":root") : block(`:root[data-scheme="${s.id}"]`);
    const dark = s.id === "ember" ? block(':root[data-theme="dark"]') : block(`:root[data-scheme="${s.id}"][data-theme="dark"]`);
    assert.deepEqual(s.light, { surface: light!["--sidebar"], accent: light!["--accent"] }, `${s.id} light`);
    assert.deepEqual(s.dark, { surface: dark!["--sidebar"], accent: dark!["--accent"] }, `${s.id} dark`);
  }
});

test("new schemes keep text readable: text on bg and card, white on accent buttons, at least 4.5:1", () => {
  for (const { id } of COLOR_SCHEMES.slice(1)) {
    for (const sel of [`:root[data-scheme="${id}"]`, `:root[data-scheme="${id}"][data-theme="dark"]`]) {
      const b = block(sel)!;
      for (const [fg, bg] of [
        [b["--text"], b["--bg"]],
        [b["--text"], b["--card"]],
        [b["--text"], b["--sidebar"]],
        ["#ffffff", b["--accent"]],
      ]) {
        assert.ok(contrast(fg, bg) >= 4.5, `${sel}: ${fg} on ${bg} is ${contrast(fg, bg).toFixed(2)}:1`);
      }
    }
  }
});

test("no scheme block touches the semantic colours, and the ember accent is not hard-coded elsewhere", () => {
  // The palette blocks only (light-only win311 also sets its wish purple there); win311's darker semantic colours live in
  // its separate html:root rule, tested below.
  const schemeRules = [...css.matchAll(/(?:^|\n)\s*:root\[data-scheme="([a-z0-9]+)"\][^{]*\{([^}]*)\}/g)].map((m) => m[2].replace(m[1] === "win311" ? /--wish(-soft)?:[^;]*;/g : /^$/, "")).join("\n");
  for (const v of ["--wish", "--danger", "--ok", "--warn", "--info", "--merged"]) assert.ok(!schemeRules.includes(`${v}:`), v);
  // The ember accents appear only in their own declarations (and as the activity feed's per-person colour .who.c1).
  for (const hex of ["#b5452f", "#f3dcd5"]) assert.equal(css.split(hex).length - 1, 1, hex);
  assert.equal(css.split("#4a2a22").length - 1, 2, "#4a2a22: :root dark and system dark");
  assert.equal(css.split("#e0674d").length - 1, 3, "#e0674d: :root dark, system dark and .who.c1");
});

/** The declarations of the first rule whose selector list includes `selector` exactly. */
function rule(selector: string): string | null {
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(?<=^|\})\s*([^{}@]+)\{([^}]*)\}/g)) if (m[1].split(",").some((s) => s.trim() === selector)) return m[2];
  return null;
}

test("win311: the active repo and view tabs open onto their page, over its black and white top edge", () => {
  // a strip in the tab's own colour runs on below the tab, inside its edges…
  for (const tab of [".scope-tabs button.active", ".scope-panel .view-tabs > button.active"]) {
    const strip = rule(`[data-scheme="win311"] ${tab}::after`);
    assert.ok(strip, tab);
    assert.match(strip, /background:\s*inherit/, tab);
    assert.match(strip, /left:\s*0;\s*right:\s*0/, tab);
    assert.match(strip, /bottom:\s*-[2-9]px/, tab);
  }
  // …and the tabs' clip-path lets it show (and keeps a fractional bottom edge from blending into the line under the tab)
  assert.match(css, /--tab-cut: polygon\([^;]*100% calc\(100% \+ 3px\), 0 calc\(100% \+ 3px\)/);
});

test("win311: a picked Runs on logo is pressed in, not only a navy border on a black one", () => {
  const picked = rule('[data-scheme="win311"] button.os-logo.active');
  assert.ok(picked);
  assert.match(picked, /background:\s*#fff/);
  assert.match(picked, /box-shadow:\s*var\(--sunken\)/);
  assert.match(rule('[data-scheme="win311"] button.os-logo') ?? "", /box-shadow:\s*none/);
});

test("win311: with one chat (no chat-tab row) the active view tab is the chat's darker silver, so its strip hangs no lighter silver into the chat", () => {
  const chatBg = rule('[data-scheme="win311"] .chat')?.match(/background:\s*(#[0-9a-f]+)/)?.[1];
  assert.equal(chatBg, "#a0a0a0");
  const single = rule('[data-scheme="win311"] .scope-panel:has(> .view-panel > .chat-area.single:not([hidden])) .view-tabs > button.active');
  assert.ok(single, "a rule for the active view tab over a single, shown chat");
  assert.match(single, new RegExp(`background:\\s*${chatBg}`));
});

test("win311: the semantic colours are dark enough for silver: text 4.5:1 on silver, the chat's silver and white; dots and section borders 3:1", () => {
  const b = block('html:root[data-scheme="win311"]');
  assert.ok(b, "the win311 html:root rule");
  const chatBg = rule('[data-scheme="win311"] .chat')?.match(/background:\s*(#[0-9a-f]+)/)?.[1];
  assert.equal(chatBg, "#a0a0a0");
  const backgrounds: string[] = ["#c0c0c0", chatBg, "#ffffff"];
  for (const v of ["--warn", "--ok", "--danger", "--info", "--merged"])
    for (const bg of backgrounds) assert.ok(contrast(b[v], bg) >= 4.5, `${v} ${b[v]} on ${bg}: ${contrast(b[v], bg).toFixed(2)}:1`);
  for (const v of ["--brown", "--warn-dot", "--sec-planning", "--sec-active", "--sec-review", "--sec-waiting", "--sec-done", "--sec-paused"])
    assert.ok(contrast(b[v], "#c0c0c0") >= 3, `${v} ${b[v]} on #c0c0c0: ${contrast(b[v], "#c0c0c0").toFixed(2)}:1`);
  // planning stays ochre and waiting pink: a red-and-green-heavy hue and a red-and-blue-heavy one, not black or grey
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [pr, pg, pb] = rgb(b["--sec-planning"]);
  assert.ok(pr > pb + 64 && pg > pb + 64, `--sec-planning ${b["--sec-planning"]} is ochre`);
  const [wr, wg, wb] = rgb(b["--sec-waiting"]);
  assert.ok(wr > wg + 64 && wb > wg + 32, `--sec-waiting ${b["--sec-waiting"]} is pink`);
  const [r, g, bl] = rgb(b["--warn"]);
  assert.ok(r > bl + 32 && g > bl + 32, `--warn ${b["--warn"]} keeps a yellow hue`);
});

test("win311: the activity and status dots get a black ring and no halo, and the working dot pulses no fainter than half", () => {
  for (const dot of [".dot", ".radio-dot", ".az-dot", ".wants-dot", ".sev-dot", ".pane-tabs .working-dot", ".folder-row .working-dot"]) {
    const r = rule(`[data-scheme="win311"] ${dot}`);
    assert.ok(r, dot);
    assert.match(r, /border:\s*1px solid #000/, dot);
    assert.match(r, /box-sizing:\s*border-box/, dot);
    assert.match(r, /box-shadow:\s*none/, dot);
    assert.match(r, /width:\s*9px/, dot);
  }
  assert.match(rule('[data-scheme="win311"] .map-legend .map-dot') ?? "", /border:\s*1px solid #000/);
  const low = css.match(/@keyframes win311-pulse \{ 50% \{ opacity: ([\d.]+); \} \}/);
  assert.ok(low && Number(low[1]) >= 0.5, "win311-pulse fades no lower than 0.5");
  assert.match(css, /\[data-scheme="win311"\] \.folder-row \.working-dot,[^{]*\{ animation-name: win311-pulse; \}/);
});

test("win311: a wish keeps its purple but stays light in every theme, black text readable on its soft surfaces", () => {
  const blocks = {
    light: block(':root[data-scheme="win311"]')!,
    dark: block(':root[data-scheme="win311"][data-theme="dark"]')!,
    system: block(':root[data-scheme="win311"]:not([data-theme="light"])', true)!,
  };
  assert.deepEqual(blocks.dark, blocks.light, "dark repeats the light palette");
  assert.deepEqual(blocks.system, blocks.light, "system dark repeats the light palette");
  const b = blocks.light;
  assert.notEqual(b["--wish"], b["--accent"], "a wish is not the navy of other features");
  assert.notEqual(b["--wish-soft"], b["--accent-soft"]);
  for (const [fg, bg] of [
    [b["--text"], b["--wish-soft"]],
    ["#ffffff", b["--wish"]],
    [b["--wish"], b["--card"]],
    [b["--wish"], b["--bg"]],
  ]) {
    assert.ok(contrast(fg, bg) >= 4.5, `${fg} on ${bg} is ${contrast(fg, bg).toFixed(2)}:1`);
  }
});

test("win311: the toolbar counters (chats bell, Agents, Tuning and their variants) show light digits on a dark fill, at least 4.5:1", () => {
  const b = block('html:root[data-scheme="win311"]')!;
  const vars: Record<string, string> = { ...block(':root[data-scheme="win311"]')!, ...b };
  const long = (hex: string) => hex.replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, "#$1$1$2$2$3$3").toLowerCase();
  const resolve = (v: string) => long(v.trim().replace(/^var\((--[\w-]+)\)$/, (_, name: string) => vars[name] ?? name));
  const colours = (selector: string) => {
    const r = rule(selector);
    assert.ok(r, `no rule ${selector}`);
    const bg = r.match(/background:\s*([^;]+);/)?.[1];
    const fg = r.match(/(?:^|[;\s])color:\s*([^;]+);/)?.[1];
    assert.ok(bg && fg, `${selector}: sets both background and color`);
    return [resolve(fg), resolve(bg)];
  };
  for (const selector of [
    '[data-scheme="win311"] .bell-count', // the chats bell and the Agents counter (and planning/coda: same navy)
    '[data-scheme="win311"] .bell-count.tuning-count', // the Tuning security alerts
    ".brand-icon.bell.needs .bell-count", // the bell when a chat needs you: (0,4,0) beats the win311 rule
    ".bell-count.agents-count.heavy", // (0,3,0) beats the win311 rule
    ".brand-icon .planning-count",
  ]) {
    const [fg, bg] = colours(selector);
    assert.match(fg, /^#[0-9a-f]{6}$/, `${selector}: color ${fg}`);
    assert.match(bg, /^#[0-9a-f]{6}$/, `${selector}: background ${bg}`);
    assert.ok(contrast(fg, bg) >= 4.5, `${selector}: ${fg} on ${bg} is ${contrast(fg, bg).toFixed(2)}:1`);
  }
});

test("Offstage's pairing page wears the same palettes: its surfaces and accent equal styles.css's, light and dark, every scheme", () => {
  const page = /<style>([\s\S]*?)<\/style>/.exec(pairPage({ host: "test", lookAttrs: "", colorScheme: "light dark" }))![1];
  const pageBlock = (selector: string, inDarkMedia = false) => block(selector, inDarkMedia, page);
  const PAGE_VARS: [string, string][] = [["--bg", "--bg"], ["--card", "--card"], ["--text", "--text"], ["--muted", "--muted"], ["--border", "--border"], ["--accent", "--accent"]];
  for (const { id } of COLOR_SCHEMES) {
    const sel = id === "ember" ? ":root" : `:root[data-scheme="${id}"]`;
    const darkSel = id === "ember" ? ':root[data-theme="dark"]' : `:root[data-scheme="${id}"][data-theme="dark"]`;
    const systemSel = id === "ember" ? ':root:not([data-theme="light"])' : `:root[data-scheme="${id}"]:not([data-theme="light"])`;
    for (const [mode, desktop, offstage] of [
      ["light", block(sel), pageBlock(sel)],
      ["dark", block(darkSel), pageBlock(darkSel)],
      ["system dark", block(systemSel, true), pageBlock(systemSel, true)],
    ] as const) {
      assert.ok(desktop && offstage, `${id} ${mode}: a block on both`);
      for (const [mine, theirs] of PAGE_VARS) assert.equal(offstage[mine], desktop[theirs], `${id} ${mode}: Offstage's ${mine} is the desktop's ${theirs}`);
    }
  }
});
