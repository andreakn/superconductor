// The remote page (see remote.ts): one self-contained HTML file, for a phone first. It builds every
// element with textContent (never innerHTML), so nothing a chat says can become markup.
// It calls itself Offstage (the host under it); the desktop app and the radio keep their names.
import { COLOR_SCHEMES, type ColorScheme } from "../../shared/types.ts";

/** One look's surfaces and accent: --soft is the desktop's --accent-soft. */
type Palette = { bg: string; card: string; text: string; muted: string; border: string; accent: string; soft: string };

/**
 * The desktop's colour schemes (styles.css), light and dark: Offstage wears the one the desktop has (<html data-scheme>,
 * data-theme), and changes with it. Copies of styles.css's values: test/colorschemes.test.ts keeps them equal.
 */
const PALETTES: Record<ColorScheme, { light: Palette; dark: Palette }> = {
  ember: { light: { bg: "#f7f5f2", card: "#ffffff", text: "#22201d", muted: "#7a746c", border: "#ddd6cd", accent: "#b5452f", soft: "#f3dcd5" }, dark: { bg: "#1c1b1a", card: "#2b2926", text: "#ece8e2", muted: "#9b948a", border: "#3a3733", accent: "#e0674d", soft: "#4a2a22" } },
  ocean: { light: { bg: "#f2f5f8", card: "#ffffff", text: "#1b2530", muted: "#5f6d7c", border: "#d0d9e2", accent: "#2b62b8", soft: "#dae5f5" }, dark: { bg: "#161b21", card: "#222a33", text: "#e3e9ef", muted: "#8d9aa8", border: "#333e4a", accent: "#3c73cc", soft: "#1f3350" } },
  forest: { light: { bg: "#f3f6f2", card: "#ffffff", text: "#1d261f", muted: "#63705f", border: "#d3ddd0", accent: "#4a7020", soft: "#e0ebd3" }, dark: { bg: "#171c18", card: "#252c26", text: "#e4ebe4", muted: "#91a092", border: "#364036", accent: "#558125", soft: "#2b3a1e" } },
  amber: { light: { bg: "#f8f4ec", card: "#fffdf8", text: "#2a2216", muted: "#766953", border: "#e0d4bd", accent: "#a35a00", soft: "#f5e3c4" }, dark: { bg: "#1d1a14", card: "#2c2720", text: "#efe8da", muted: "#a09580", border: "#3e372b", accent: "#ad620d", soft: "#4a3618" } },
  rose: { light: { bg: "#faf4f5", card: "#ffffff", text: "#2a1f22", muted: "#7a666b", border: "#e6d3d8", accent: "#b0365f", soft: "#f6dbe4" }, dark: { bg: "#1e191b", card: "#2e2629", text: "#f0e6e9", muted: "#a3929a", border: "#40353a", accent: "#cb4171", soft: "#4a2633" } },
  slate: { light: { bg: "#f4f5f6", card: "#ffffff", text: "#1f2326", muted: "#676d73", border: "#d6dade", accent: "#0f7474", soft: "#d3ecea" }, dark: { bg: "#18191b", card: "#26282b", text: "#e6e8ea", muted: "#969ba1", border: "#383b3f", accent: "#148282", soft: "#1d3b3b" } },
  // light only: its dark palette is the light one
  win311: { light: { bg: "#c0c0c0", card: "#ffffff", text: "#000000", muted: "#404040", border: "#808080", accent: "#000080", soft: "#b8b8f0" }, dark: { bg: "#c0c0c0", card: "#ffffff", text: "#000000", muted: "#404040", border: "#808080", accent: "#000080", soft: "#b8b8f0" } },
};

const vars = (p: Palette) => Object.entries(p).map(([k, v]) => `--${k}:${v};`).join(" ");
// Offstage's own state colours, per light / dark (Windows 3.11 sets darker ones below).
const STATE_LIGHT = "--ok:#2e8b57; --warn:#c08a1a; --danger:#c0392b;";
const STATE_DARK = "--ok:#5cbf86; --warn:#e2b350; --danger:#e06c5d;";

/**
 * As styles.css: Ember is :root; data-theme="dark" / "light" force a mode, none follows the phone. A scheme's dark
 * selectors carry one attribute more than its light one, so they beat it in forced and system dark.
 */
const PALETTE_CSS = [
  `:root { ${vars(PALETTES.ember.light)} ${STATE_LIGHT} color-scheme: light dark; }`,
  `:root[data-theme="dark"] { ${vars(PALETTES.ember.dark)} ${STATE_DARK} color-scheme: dark; }`,
  `:root[data-theme="light"] { color-scheme: light; }`,
  `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${vars(PALETTES.ember.dark)} ${STATE_DARK} } }`,
  ...(Object.keys(PALETTES) as ColorScheme[])
    .filter((id) => id !== "ember")
    .flatMap((id) => [
      `:root[data-scheme="${id}"] { ${vars(PALETTES[id].light)} }`,
      `:root[data-scheme="${id}"][data-theme="dark"] { ${vars(PALETTES[id].dark)} }`,
      `@media (prefers-color-scheme: dark) { :root[data-scheme="${id}"]:not([data-theme="light"]) { ${vars(PALETTES[id].dark)} } }`,
    ]),
].join("\n");

/**
 * Windows 3.11, as the desktop's but not its whole retro restyle: light only, its darker state colours, square
 * corners, and the raised bevel on buttons (zero specificity, so the page's own button rules keep their colours).
 */
const WIN311_CSS = `html:root[data-scheme="win311"] { color-scheme: light; --ok:#004200; --warn:#463500; --danger:#700000; --raised: inset -1px -1px #000, inset 1px 1px #fff, inset -2px -2px #808080; }
[data-scheme="win311"] *, [data-scheme="win311"] *::before, [data-scheme="win311"] *::after { border-radius:0 !important; }
:where([data-scheme="win311"]) button { background:#c0c0c0; color:#000; border-color:#000; box-shadow:var(--raised); }
:where([data-scheme="win311"]) button:active:not(:disabled) { box-shadow:inset 1px 1px #808080; }
[data-scheme="win311"] :is(.tabs button, .folder-h, .feat, .del) { box-shadow:none; }`;

export const REMOTE_PAGE = `<!doctype html>
<html lang="en"{{LOOK}}><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1">
<meta name="color-scheme" content="{{COLOR_SCHEME}}"><title>Offstage · {{HOST}}</title>
<meta name="apple-mobile-web-app-title" content="Offstage"><meta name="application-name" content="Offstage">
<style>
${PALETTE_CSS}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
code { font: 13px ui-monospace, Menlo, monospace; background: var(--soft); border-radius: 4px; padding: 0 3px; }
body { margin:0; font:15px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background:var(--bg); color:var(--text); padding-bottom: env(safe-area-inset-bottom); }
.top { position:sticky; top:0; z-index:2; }
header { display:flex; align-items:center; gap:10px; padding:12px 14px; background:var(--card); border-bottom:1px solid var(--border); }
header .hd { flex:1; min-width:0; display:flex; flex-direction:column; }
header h1 { font-size:16px; margin:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
header .sub { font-size:12px; color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
header select { flex:0 1 40%; }
header .hd { position:relative; }
header .hd select { position:absolute; inset:0; width:100%; opacity:0; font-size:16px; }
button { font:inherit; border:1px solid var(--border); background:var(--card); color:var(--text); border-radius:10px; padding:8px 12px; min-height:44px; }
header button { min-width:44px; }
header #desk { flex:none; white-space:nowrap; }
.tabs { display:flex; background:var(--card); border-bottom:1px solid var(--border); }
.tabs button { flex:1; min-width:0; display:flex; align-items:center; justify-content:center; gap:6px; border:none; border-bottom:3px solid transparent; border-radius:0; background:none; padding:6px 4px; color:var(--muted); }
.tabs button.on { border-bottom-color:var(--accent); color:var(--text); font-weight:600; }
.tabs .n { font-size:13px; font-weight:400; color:var(--muted); }
.tabs .wants { min-width:20px; padding:0 6px; border-radius:10px; background:var(--accent); color:#fff; font-size:12px; line-height:20px; text-align:center; }
.bar { display:flex; gap:8px; margin:0 0 10px; } .bar .row { flex:1; margin:0; min-width:0; }
.newbtn { width:100%; margin:0 0 10px; }
.row.sub { border-style:dashed; }
button.primary { background:var(--accent); border-color:var(--accent); color:#fff; }
button.danger { color:var(--danger); }
main { padding:10px 12px 120px; }
.muted { color:var(--muted); } .small { font-size:13px; }
.section { margin:14px 2px 6px; font-size:12px; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); }
.row { display:flex; align-items:center; gap:10px; min-height:44px; padding:11px 12px; background:var(--card); border:1px solid var(--border); border-radius:12px; margin-bottom:8px; }
.row .t { flex:1; min-width:0; } .row .t b, .row .t span { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dot { width:10px; height:10px; border-radius:50%; background:var(--muted); flex:none; }
.dot.run { background:var(--warn); } .dot.wait { background:var(--accent); box-shadow:0 0 0 3px var(--soft); }
.item { margin:8px 0; white-space:pre-wrap; word-wrap:break-word; }
.user { background:var(--soft); border-radius:12px; padding:9px 12px; }
.tool { font:12px ui-monospace, Menlo, monospace; color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.tool.err { color:var(--danger); }
.ask { border:1px solid var(--accent); border-radius:12px; padding:10px 12px; background:var(--card); }
.ask .opts { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
.thinking { color:var(--muted); font-style:italic; }
.showbar { display:flex; justify-content:flex-end; margin:0 0 6px; }
.showbar button { font-size:13px; padding:5px 10px; color:var(--muted); }
.showpanel { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:8px 12px; margin:0 0 10px; display:flex; flex-direction:column; gap:6px; }
.showpanel label { display:flex; align-items:center; gap:10px; min-height:44px; }
.showpanel label input { flex:none; width:20px; height:20px; margin:0; accent-color:var(--accent); }
.showpanel .opts { display:flex; gap:8px; }
.hidden-steps { width:100%; text-align:left; border-style:dashed; color:var(--muted); font-size:13px; padding:6px 10px; white-space:normal; }
.composer { position:fixed; left:0; right:0; bottom:0; display:flex; gap:8px; padding:10px 12px calc(10px + env(safe-area-inset-bottom)); background:var(--card); border-top:1px solid var(--border); }
textarea, input, select { font:inherit; font-size:16px; flex:1; min-width:0; min-height:44px; border:1px solid var(--border); border-radius:10px; padding:9px 10px; background:var(--bg); color:var(--text); }
textarea { resize:none; max-height:40vh; }
input[type=checkbox] { min-height:0; }
.pair { max-width:380px; margin:40px auto; display:flex; flex-direction:column; gap:12px; }
.err { color:var(--danger); }
.folder-h { display:flex; align-items:center; gap:6px; width:100%; min-height:44px; margin:12px 0 6px; padding:6px 4px; border:none; background:none; color:var(--text); font-weight:600; text-align:left; border-radius:8px; }
.folder-h .n { color:var(--muted); font-weight:400; font-size:13px; }
.folder-in { padding-left:12px; border-left:2px solid var(--border); margin-left:8px; }
.feat { display:flex; flex-wrap:wrap; align-items:center; gap:6px; width:100%; min-height:44px; margin:12px 0 6px; padding:4px 2px; border:none; background:none; border-radius:8px; font-size:13px; font-weight:600; color:var(--muted); text-align:left; }
.feat .nm { min-width:0; flex:0 1 auto; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.feat .go { margin-left:auto; }
.featgroup { border:1px solid var(--border); border-radius:14px; background:var(--card); padding:6px 10px 4px; margin:0 0 14px; }
.featgroup .feat { margin:0 0 6px; padding:4px 2px 8px; font-size:15px; font-weight:700; color:var(--text); border-bottom:1px solid var(--border); border-radius:0; }
.featgroup .next { margin:0 0 8px; }
.featgroup .next:empty { display:none; }
.featgroup .row { margin-left:10px; border-radius:10px; border-left:3px solid var(--border); }
.featgroup .row.wishrow { border-left-color:var(--accent); }
.featgroup > .muted { margin:4px 0 8px 10px; }
.feat .pchips { flex-basis:100%; display:flex; flex-wrap:wrap; gap:4px 6px; padding-left:2px; }
.pchip { display:inline-block; font-size:12px; font-weight:400; color:var(--text); border:1px solid var(--border); border-radius:8px; padding:1px 7px; background:var(--card); white-space:nowrap; }
.pchip .ok, .pchip .bad, .pchip .wip { margin-left:3px; }
.pchip .ok { color:var(--ok); } .pchip .bad { color:var(--danger); } .pchip .wip { color:var(--warn); }
.next { display:flex; flex-wrap:wrap; gap:8px; margin:-2px 0 8px; }
.next:empty { display:none; }
.next button { padding:6px 12px; font-size:14px; }
.legend { margin:0 2px 8px; font-size:13px; color:var(--muted); }
.legend summary { min-height:32px; }
.legend div { padding:2px 0 2px 18px; }
.prs .pr { display:inline-flex; align-items:center; gap:6px; }
.prs .pr button { min-height:36px; padding:4px 10px; font-size:13px; }
.fbar { display:flex; flex-direction:column; gap:8px; margin:0 0 10px; }
.fbar .opts { display:flex; flex-wrap:wrap; gap:8px; }
.pilot { display:flex; align-items:center; gap:10px; padding:8px 12px; border:1px solid var(--accent); border-radius:12px; background:var(--soft); }
.pilot span { flex:1; }
.prs { display:flex; flex-wrap:wrap; gap:4px 12px; font-size:13px; }
.fixes { display:flex; flex-direction:column; gap:4px; font-size:13px; }
.fix-item { display:flex; align-items:center; gap:8px; }
.fix-what { flex:1; min-width:0; overflow-wrap:anywhere; }
.fix-item button { min-height:36px; padding:4px 10px; font-size:13px; }
.bless { display:flex; flex-direction:column; gap:8px; padding:10px 12px; border:1px solid var(--accent); border-radius:12px; background:var(--card); }
.bless-item { display:flex; flex-direction:column; gap:6px; padding-top:8px; border-top:1px solid var(--border); }
.bless-body { margin:0; padding:8px; max-height:220px; overflow:auto; white-space:pre-wrap; overflow-wrap:anywhere; font:inherit; font-size:13px; border-radius:8px; background:var(--soft); }
.bless-item .opts { display:flex; gap:8px; }
.retire { display:flex; flex-direction:column; gap:6px; padding:10px 12px; border:1px solid var(--danger); border-radius:12px; background:var(--card); }
.wish { max-width:560px; margin:16px auto; display:flex; flex-direction:column; gap:10px; }
.wish textarea { resize:vertical; }
.wish .opts { display:flex; gap:8px; flex-wrap:wrap; }
summary { display:flex; align-items:center; min-height:44px; cursor:pointer; }
summary::before { content:"▸"; margin-right:8px; color:var(--muted); }
details[open] > summary::before { content:"▾"; }
.wish details summary { color:var(--muted); font-size:14px; }
.wish .group { display:flex; flex-direction:column; gap:6px; margin-top:6px; }
.wish .pick { display:flex; flex-direction:column; gap:6px; margin-top:8px; }
.chips { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.chip { padding:4px 14px; border-radius:22px; font-size:14px; color:var(--muted); min-height:44px; }
.chip.on { background:var(--soft); border-color:var(--accent); color:var(--text); }
.chips input { flex:0 1 7em; padding:3px 8px; font-size:16px; }
.chips { overflow-wrap:anywhere; }
.wrow { display:block; }
.wrow .meta { display:flex; flex-wrap:wrap; gap:4px 10px; margin-top:4px; }
.wrow .opts { display:flex; flex-direction:column; gap:8px; margin-top:8px; }
.wrow .opts button { width:100%; }
.wrow a { display:block; padding:11px 0; min-height:44px; overflow-wrap:anywhere; }
.wish > span a { display:inline-block; padding:14px 4px; }
.wl > summary { padding:0 2px; margin:6px 0 4px; font-size:12px; text-transform:uppercase; letter-spacing:.05em; color:var(--muted); }
.wl > summary .n { margin-left:6px; }
.stage { font-size:12px; border-radius:6px; padding:1px 6px; background:var(--soft); }
.wish .q { display:flex; flex-direction:column; gap:6px; }
.wish .q .item { margin:0; font-weight:600; }
.wish label.full { display:flex; align-items:center; gap:10px; padding:4px 0; }
.wish label.full input { flex:none; width:20px; height:20px; margin:0; accent-color:var(--accent); }
.row.wishrow { border-color:var(--accent); }
a { color:var(--accent); }
.aud-bar { display:flex; align-items:center; gap:8px; margin:0 0 6px; } .aud-bar .muted { flex:1; }
.aud { display:block; }
.aud .head { display:flex; align-items:flex-start; gap:8px; }
.aud .head a, .aud .head b { flex:1; min-width:0; display:block; padding:10px 0; overflow-wrap:anywhere; font-weight:600; }
.aud .meta { display:flex; flex-wrap:wrap; gap:4px 10px; }
.aud .opts { display:flex; flex-wrap:wrap; gap:8px; margin-top:8px; }
.aud .opts select { flex:1 1 9em; }
.aud .opts button { flex:1 1 7em; }
.aud-detail { display:flex; flex-direction:column; gap:10px; }
.aud-detail h2 { font-size:17px; margin:0; overflow-wrap:anywhere; }
.aud-detail h2 a { display:inline-block; padding:8px 0; }
.seg { display:flex; } .seg button { flex:1; border-radius:0; } .seg button:first-child { border-radius:10px 0 0 10px; } .seg button:last-child { border-radius:0 10px 10px 0; border-left:none; }
.seg button.on { background:var(--accent); border-color:var(--accent); color:#fff; font-weight:600; }
.aud-detail textarea { resize:vertical; max-height:none; }
.aud-c { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:6px 6px 10px 12px; }
.aud-c .where { display:flex; align-items:center; gap:8px; } .aud-c .where code { flex:1; min-width:0; overflow-wrap:anywhere; background:none; padding:0; }
.aud-c pre { margin:4px 6px 6px 0; padding:6px 8px; overflow-x:auto; font:12px ui-monospace, Menlo, monospace; background:var(--soft); border-radius:6px; }
.aud-c .body { white-space:pre-wrap; overflow-wrap:anywhere; padding-right:6px; }
.aud-actions { display:flex; flex-wrap:wrap; gap:8px; } .aud-actions button { flex:1 1 8em; }
.update button { align-self:stretch; }
.update { display:flex; flex-direction:column; gap:6px; align-items:flex-start; padding:11px 12px; margin:4px 0 10px; background:var(--card); border:1px solid var(--accent); border-radius:12px; }
.todo-add { display:flex; gap:8px; margin:0 0 10px; }
.todo-row { display:flex; align-items:center; gap:6px; min-height:44px; padding:0 4px; background:var(--card); border:1px solid var(--border); border-radius:12px; margin-bottom:6px; }
.todo-row label { flex:none; display:flex; align-items:center; justify-content:center; width:44px; height:44px; }
.todo-row label input { width:22px; height:22px; margin:0; accent-color:var(--accent); }
.todo-row .t { flex:1; min-width:0; padding:11px 0; overflow-wrap:anywhere; }
.todo-row.done .t { text-decoration:line-through; color:var(--muted); }
.todo-row .del, .row > .del { flex:none; border:none; background:none; color:var(--muted); min-width:44px; }
.todo-row .edit { flex:1; }
.todo-in { padding-left:12px; border-left:2px solid var(--border); margin-left:8px; }
.lookbtn { margin:4px 0 0; }
.look { display:flex; flex-direction:column; gap:10px; padding:11px 12px; margin:6px 0 10px; background:var(--card); border:1px solid var(--border); border-radius:12px; }
.look .schemes { display:grid; grid-template-columns:repeat(auto-fill, minmax(9.5em, 1fr)); gap:8px; }
.look .schemes button { display:flex; align-items:center; gap:8px; text-align:left; }
.look .schemes button.on { border-color:var(--accent); box-shadow:inset 0 0 0 1px var(--accent); font-weight:600; }
.look .sw { flex:none; width:22px; height:22px; border-radius:6px; border:1px solid var(--border); }
.update .log { white-space:pre-wrap; word-break:break-word; font:12px ui-monospace, Menlo, monospace; }
${WIN311_CSS}
</style></head>
<body>
<div class="top"><header><button id="back" hidden>‹</button><div class="hd"><h1 id="title">Offstage</h1><span id="sub" class="sub">{{HOST}}</span><select id="inst" aria-label="Instance: this one, or another on your radio station" hidden></select></div><select id="hall" aria-label="Concert hall" hidden></select><button id="desk" hidden title="The desktop's own layout, for a tablet: every view of the desktop">🖥 Desktop layout</button><button id="stop" class="danger" hidden>Stop</button></header>
<nav id="tabs" class="tabs" role="tablist" hidden></nav></div>
<main id="main"></main>
<div class="composer" id="composer" hidden><textarea id="text" rows="1" placeholder="Message…"></textarea><button class="primary" id="sendBtn">Send</button></div>
<script>
const $ = (id) => document.getElementById(id);
// Another instance on the radio station, shown through this one (peer/<id>/), or "" for the instance itself.
const PEER = (location.pathname.split("/peer/")[1] || "").slice(0, 12);
const HOST = $("sub").textContent;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const api = async (path, body) => {
  const r = await fetch("api/" + path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json", "x-superconductor": "1" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== "pair") { showPair(); throw new Error("not paired"); }
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
};
// The desktop's colour scheme and Light / Dark choice (ids the server checked): ember and system are the defaults.
let look = null;
function applyLook(l) {
  if (!l) return;
  const changed = !look || look.scheme !== l.scheme || look.theme !== l.theme;
  look = l;
  const root = document.documentElement;
  if (l.scheme && l.scheme !== "ember") root.dataset.scheme = l.scheme; else delete root.dataset.scheme;
  if (l.theme === "light" || l.theme === "dark") root.dataset.theme = l.theme; else delete root.dataset.theme;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) meta.content = l.scheme === "win311" ? "light" : l.theme === "light" || l.theme === "dark" ? l.theme : "light dark";
  // The Look panel marks the one worn now.
  if (changed && lookOpen && onHome()) showHome();
}
// Changing the look from here (🎨 Look on home): the desktop's own (its window and every open Offstage page wear it).
// Shown at once here; the server's answer (and the stream's) is the look from then on. A peer's look is that
// machine's own: not changed from here.
const SCHEMES = ${JSON.stringify(COLOR_SCHEMES.map((x) => ({ id: x.id, label: x.label, light: x.light, dark: x.dark })))};
const THEMES = [["system", "System"], ["light", "Light"], ["dark", "Dark"]];
let lookOpen = false, lookError = "";
const darkNow = () => (look && look.theme === "dark") || (!(look && look.theme === "light") && matchMedia("(prefers-color-scheme: dark)").matches);
async function pickLook(next) {
  const was = look;
  lookError = "";
  applyLook(next);
  try { const r = await api("look", next); applyLook(r.look); }
  catch (e) {
    if (e.message === "not paired") return;
    lookError = e.message;
    try { const o = await api("overview"); applyLook(o.look); } catch (x) { applyLook(was); }
    if (onHome()) showHome();
  }
}
function lookBox(m) {
  if (PEER) { m.append(el("p", "muted small", "🎨 Look: set on that instance itself.")); return; }
  const b = el("button", "lookbtn", lookOpen ? "🎨 Look ▾" : "🎨 Look ▸");
  b.setAttribute("aria-expanded", String(lookOpen));
  b.onclick = () => { lookOpen = !lookOpen; lookError = ""; showHome(); };
  m.append(b);
  if (!lookOpen || !look) return;
  const box = el("div", "look");
  box.append(el("span", "muted small", "The desktop's look: its window and every Offstage page change with it."));
  const grid = el("div", "schemes"), dark = darkNow();
  for (const s of SCHEMES) {
    const c = el("button", s.id === look.scheme ? "on" : "");
    c.setAttribute("aria-pressed", String(s.id === look.scheme));
    const sw = el("span", "sw"), p = dark ? s.dark : s.light;
    sw.style.background = "linear-gradient(135deg, " + p.surface + " 50%, " + p.accent + " 50%)";
    c.append(sw, el("span", "", s.label));
    c.onclick = () => { if (s.id !== look.scheme) pickLook({ scheme: s.id, theme: look.theme }); };
    grid.append(c);
  }
  const seg = el("div", "seg");
  for (const [id, label] of THEMES) {
    const t = el("button", id === look.theme ? "on" : "", label);
    t.setAttribute("aria-pressed", String(id === look.theme));
    t.onclick = () => { if (id !== look.theme) pickLook({ scheme: look.scheme, theme: id }); };
    seg.append(t);
  }
  box.append(grid, seg);
  if (lookError) box.append(el("span", "err small", lookError));
  m.append(box);
}
let chatId = null, overview = null, stream = null, refreshing = false, again = false, wishing = false, answering = null, featureView = null;

function showPair(msg) {
  chatId = null; featureView = null; audView = null; wishing = false; answering = null; $("tabs").hidden = true; $("desk").hidden = true; $("hall").hidden = true; $("back").hidden = true; $("stop").hidden = true; $("composer").hidden = true;
  const m = $("main"); m.replaceChildren();
  const box = el("div", "pair");
  box.append(el("b", "", "Pair this device"), el("span", "muted small", "In Superconductor: Configure → System → Remote access → Pair a device. Type the code it shows."));
  const code = el("input"); code.inputMode = "numeric"; code.placeholder = "6-digit code"; code.autocomplete = "one-time-code";
  const name = el("input"); name.placeholder = "Name of this device (e.g. My phone)";
  const go = el("button", "primary", "Pair");
  const err = el("span", "err small", msg || "");
  go.onclick = async () => { try { await api("pair", { code: code.value, name: name.value }); start(); } catch (e) { err.textContent = e.message; } };
  box.append(code, name, go, err); m.append(box);
}

// Opened from the QR code made by "Pair a device": the code is in the #fragment (never sent to a server).
// Pair at once, then drop it from the address.
const fromQr = (/[#&]pair=([0-9]{6})/.exec(location.hash) || [])[1];
if (fromQr) history.replaceState(null, "", location.pathname);
// A link to one chat (a pager notification's): #chat=<id> opens it, and back goes home.
const fromLink = (/[#&]chat=([A-Za-z0-9_-]{1,100})/.exec(location.hash) || [])[1];
if (fromLink) { history.replaceState(null, "", location.pathname); chatId = fromLink; history.pushState({ chatId }, ""); }
const deviceName = () => /iPhone/.test(navigator.userAgent) ? "iPhone" : /iPad/.test(navigator.userAgent) ? "iPad" : /Android/.test(navigator.userAgent) ? "Android phone" : "Browser";
async function pairFromQr() {
  try { await api("pair", { code: fromQr, name: deviceName() }); } catch (e) { return showPair(e.message); }
  start();
}
async function start() {
  if (!instTimer) { loadInstances(); instTimer = setInterval(loadInstances, 30000); }
  if (!stream) { stream = new EventSource("api/stream"); stream.onmessage = (e) => { const d = JSON.parse(e.data); if (d.lost) return instanceLost(d.lost); if (d.look) return applyLook(d.look); if (d.auditions) audsStale = true; if (!chatId || !d.chatId || d.chatId === chatId) refresh(); }; }
  // As the desktop: the review requests are read again every 5 minutes.
  if (!audsTimer) audsTimer = setInterval(() => { audsStale = true; refresh(); }, 5 * 60000);
  refresh();
  if (!updateTimer) {
    loadUpdate(true);
    updateTimer = setInterval(() => loadUpdate(true), 10 * 60000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") loadUpdate(false); });
  }
}

// Superconductor's own update: "New version (n)" as the desktop shows it, and updating it from here. The app
// restarts when it is done: the page follows the update, waits for the app to come back, then reloads.
let update = null, updateTimer = null, followingUpdate = false;
const onHome = () => overview && !chatId && !featureView && !audView && !wishing && !answering;
async function loadUpdate(askGitHub) {
  try { update = await api("update" + (askGitHub ? "?fetch=1" : "")); } catch (e) { return; }
  if (update.run && (update.run.state === "running" || update.run.state === "restarting")) followUpdate();
  if (onHome()) showHome();
}
function updateBox() {
  const u = update;
  if (!u) return null;
  const run = u.run;
  if (!run && !u.count && !u.blocked) return null;
  const box = el("div", "update");
  if (run && run.state === "running") {
    box.append(el("b", "", "Updating…"), el("div", "muted small log", run.log.length ? run.log[run.log.length - 1] : "Pulling and building"));
    return box;
  }
  if (run && run.state === "waiting") box.append(el("div", "muted small", "Restarts when no agent is working" + (run.working ? " (" + run.working + " working now)" : "") + ", or update now:"));
  if (run && run.state === "restarting") { box.append(el("b", "", "Restarting into the new version…"), el("div", "muted small", "This page reloads when it is back.")); return box; }
  if (run && run.state === "failed") box.append(el("b", "err", "The update failed"), el("div", "muted small log", run.error || ""));
  if (u.count) {
    box.append(el("b", "", "⬆ New version (" + u.count + ")"));
    if (u.commits.length) box.append(el("div", "muted small log", u.commits.slice(0, 5).join("\\n")));
    const go = el("button", "primary", "Update & restart");
    go.onclick = async () => {
      if (!confirm("Update " + overview.label + " and restart it into the new version? Its running chats and programs are stopped.")) return;
      try { const r = await api("update", {}); update.run = r.run; showHome(); followUpdate(); } catch (e) { alert(e.message); }
    };
    box.append(go);
  } else if (u.blocked) box.append(el("div", "muted small", u.blocked));
  return box;
}
async function followUpdate() {
  if (followingUpdate) return;
  followingUpdate = true;
  let gone = false;
  for (;;) {
    await new Promise((r) => setTimeout(r, 2000));
    let j = null;
    try { const r = await fetch("api/update"); if (r.ok) j = await r.json(); } catch (e) {}
    if (!j) {
      // Not answering: the app is restarting.
      gone = true;
      if (update && update.run) update.run.state = "restarting";
      if (onHome()) showHome();
      continue;
    }
    // Back, as a new process (it has no update under way): the new version.
    if (gone || !j.run) { location.reload(); return; }
    update = j;
    if (onHome()) showHome();
    if (j.run.state === "failed") { followingUpdate = false; return; }
  }
}
async function refresh() {
  if (refreshing) { again = true; return; }
  refreshing = true;
  // The wish forms are left alone while open (a refresh would wipe what is being typed).
  try {
    overview = await api("overview" + (hall ? "?hall=" + encodeURIComponent(hall) : ""));
    applyLook(overview.look);
    // A hall that is gone: back to following the desktop's.
    if (hall && overview.hall && overview.hall !== hall) setHall(null);
    // While a todo is being typed (added or renamed), the Todo tab is not drawn again: that would wipe it. So with
    // an audition's general comment being typed, or a Postpone picker open.
    const active = document.activeElement, inMain = active && $("main").contains(active) && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName);
    const typing = Boolean(inMain && ((tab === "todo" && onHome()) || (tab === "auditions" && onHome()) || (audView && !chatId)));
    // The Auditions list: once for the tab's count, then again when it changed (the stream says so).
    if (!auds || audsStale) await loadAuditions(false);
    // The Todo tab's count needs the list once; after that it is fetched again only while the tab is shown.
    if (((tab === "todo" && !chatId && !featureView) || !todos) && !typing) await loadTodos();
    if (!wishing && !answering && !typing) chatId ? await showChat(chatId) : featureView ? showFeature(featureView) : audView ? showAudition(audView) : showHome();
  } catch (e) { if (e.message !== "not paired") console.warn(e); }
  refreshing = false;
  if (again) { again = false; refresh(); }
}

// The concert hall the page follows: its own pick (kept on this device), else the one the desktop shows. Picking
// one here never changes the desktop's. Every hall runs at once: this only filters what is listed.
// Per instance: a hall of this one means nothing on another instance on the radio (peer/<id>/).
const HALL = "sc-remote-hall" + (PEER ? "-" + PEER : "");
let hall = (() => { try { return localStorage.getItem(HALL); } catch (e) { return null; } })();
function setHall(id) { hall = id; try { id ? localStorage.setItem(HALL, id) : localStorage.removeItem(HALL); } catch (e) {} }
function drawHalls() {
  const sel = $("hall"), hs = overview.halls || [];
  sel.hidden = hs.length < 2;
  if (sel.hidden) return;
  sel.replaceChildren(...hs.map((h) => { const o = el("option", "", h.name); o.value = h.id; return o; }));
  sel.value = overview.hall;
}
$("hall").onchange = () => { setHall($("hall").value); featureView = null; chatId = null; closingChat = null; refresh(); };

// The other instances on your radio station: Offstage drives them from here, each through the instance this device
// is paired with (peer/<id>/ is that instance's own page, forwarded over the radio). A tap on the title and host
// (▾) picks one: this one, then the peers; one not on the station now is listed but cannot be picked. The picker
// lies invisible over them, at 16px so that iOS does not zoom in.
let insts = null, instTimer = null;
const INST_STATE = { "other-station": "not on your station", offline: "offline", blocked: "waits after failed tries", "update-needed": "update needed" };
async function loadInstances() {
  try { const r = await fetch("api/peers"); if (r.ok) insts = await r.json(); } catch (e) {}
  drawInstances();
}
function drawInstances() {
  const sel = $("inst"), ps = insts ? insts.peers : [];
  sel.hidden = !ps.length;
  $("sub").textContent = HOST + (ps.length ? " ▾" : "");
  if (sel.hidden) return;
  const opt = (value, text, disabled) => { const o = el("option", "", text); o.value = value; o.disabled = disabled; return o; };
  sel.replaceChildren(
    opt("", insts.host + " · paired here", false),
    ...ps.map((p) => opt(p.id, p.host + (p.state === "live" ? "" : " · " + (INST_STATE[p.state] || p.state)), p.state !== "live" && p.id !== insts.current)),
  );
  sel.value = insts.current || "";
}
$("inst").onchange = () => { const v = $("inst").value; location.href = insts.base + (v ? "peer/" + v + "/" : ""); };
// The instance shown went off the station (or away): back to the one this device is paired with.
function instanceLost(why) { if (stream) stream.close(); alert(why); location.href = insts ? insts.base : "../../"; }

// A chat: under its feature (in the tree) its title and repo; on its own ("Needs you") its feature too.
function chatRow(c, inTree) {
  const f = overview.features.find((x) => x.id === c.featureId);
  const r = el("div", "row");
  r.append(el("span", "dot" + (c.waiting ? " wait" : c.running ? " run" : "")));
  const t = el("div", "t");
  const status = c.waiting ? "needs you · " : c.running ? "working · " : "";
  // What it waits for (the desktop's one-liner, worked out by the server): "waiting for: your answer: …".
  if (c.waitingFor) t.title = "waiting for: " + c.waitingFor;
  if (inTree) t.append(el("b", "", c.title + (c.repo ? " · " + c.repo : "")), el("span", "muted small", status + c.agent));
  else t.append(el("b", "", (f ? (f.task ? f.task + " " : "") + (f.title || f.name) : "") + (c.repo ? " · " + c.repo : "")), el("span", "muted small", status + c.title + " · " + c.agent));
  if (c.waitingFor) t.append(el("span", "muted small", "waiting for: " + c.waitingFor));
  r.append(t); r.onclick = () => { chatId = c.id; history.pushState({ chatId }, ""); refresh(); };
  return r;
}

// A wish worked unsupervised that waits for you (triage's questions, or something else it needs): opens its answer form.
const waitingWishes = () => (overview && overview.wishes) || [];
function wishRow(w, inTree) {
  const r = el("div", "row wishrow");
  r.append(el("span", "dot wait"));
  const t = el("div", "t");
  const n = (w.questions || []).length;
  const what = w.holds ? "waits for you to merge: " + w.holds : n ? n + (n === 1 ? " question" : " questions") + " for you" : w.note || "needs you";
  t.append(el("b", "", inTree ? "Wish #" + w.number + (w.holds ? " waits for your merge" : " needs your answers") : "#" + w.number + " " + w.title + " · " + w.repo), el("span", "muted small", "wish · " + what));
  const facts = [w.risk, w.cost].filter(Boolean).join(" · ");
  if (facts) t.append(el("span", "muted small", facts));
  if (w.holds && w.riskReason) t.append(el("span", "muted small", "Verifier: " + w.riskReason));
  r.append(t);
  // Held for 🟠 Medium risk: after reading the verifier's warning above, mark it OK, so only 🔴 High pauses it from now on.
  if (w.canAcceptRisk) {
    const ok = el("button", "", "OK at medium risk");
    ok.onclick = async (ev) => {
      ev.stopPropagation();
      if (!confirm("Mark #" + w.number + " OK at medium risk?\\n\\nThe verifier's warning: " + (w.riskReason || "(no reason given)") + "\\n\\nIts PR merges by itself now, and in later rounds too unless one comes back high risk.")) return;
      ok.disabled = true;
      try { await api("wish/accept-risk", { key: w.key }); ok.textContent = "Marked OK"; refresh(); } catch (e) { ok.disabled = false; alert(e.message); }
    };
    r.append(ok);
  }
  // A PR waiting to be merged has no form: the issue (and its PR) open in the browser.
  r.onclick = w.holds ? () => { if (/^https:[/][/]/.test(w.url)) window.open(w.url, "_blank", "noopener"); } : () => { history.pushState({ answer: w.key }, ""); showAnswer(w.key); };
  return r;
}

// Folders open or closed: as on the desktop, until toggled here (kept on this device only, never sent back).
const FOLDERS = "sc-remote-folders";
const folderState = () => { try { return JSON.parse(localStorage.getItem(FOLDERS) || "{}"); } catch (e) { return {}; } };
const isClosed = (id) => { const st = folderState(); return id in st ? !st[id] : overview.tree.collapsed.includes(id); };
const toggleFolder = (id) => { const st = folderState(); st[id] = isClosed(id); localStorage.setItem(FOLDERS, JSON.stringify(st)); showHome(); };
const featureLabel = (f) => (f.task ? f.task + " · " : "") + (f.title || f.name);
// How many features a folder holds, at any depth.
function featuresIn(id) {
  let n = 0;
  for (const k of overview.tree.children[id] || []) n += k.startsWith("f:") ? (overview.features.some((f) => "f:" + f.id === k) ? 1 : 0) : featuresIn(k.slice(2));
  return n;
}
// The sidebar's tree, in its order: folders (collapsible), then features with their chats under them.
function walk(parent, into) {
  const kids = overview.tree.children[parent] || [];
  for (const k of kids) {
    if (k.startsWith("d:")) {
      const id = k.slice(2);
      const d = overview.tree.folders.find((x) => x.id === id);
      if (!d) continue;
      const closed = isClosed(id);
      const h = el("button", "folder-h");
      h.append(el("span", "", closed ? "▸" : "▾"), el("span", "", d.name), el("span", "n", String(featuresIn(id))));
      h.onclick = () => toggleFolder(id);
      into.append(h);
      if (!closed) {
        const inner = el("div", "folder-in");
        walk(id, inner);
        if (!inner.childNodes.length) inner.append(el("p", "muted small", "empty"));
        into.append(inner);
      }
    } else {
      const f = overview.features.find((x) => "f:" + x.id === k);
      if (!f) continue;
      const g = el("div", "featgroup");
      const h = featureHeading(f);
      g.append(h, homeNext(f, h));
      waitingWishes().filter((w) => w.featureId === f.id).forEach((w) => g.append(wishRow(w, true)));
      const cs = overview.chats.filter((c) => c.featureId === f.id);
      if (cs.length) cs.forEach((c) => g.append(chatRow(c, true)));
      else g.append(el("p", "muted small", "no chats"));
      into.append(g);
    }
  }
}
// A feature's heading (on home, and atop its chats): opens its page, with its PRs and what can be done with them.
// Its status, whether a chat works or needs you, and each repo's PR (state and CI) as its last overview saw them:
// drawn from what the server already knows, never asking GitHub (the home list's next actions do that, lazily).
const n_ = (k, one, many) => (k === 1 ? one : k + " " + many);
const STATUS_ICON = { planning: ["💡", "planning"], active: ["🔨", "active"], review: ["👀", "in review"], waiting: ["⏳", "waiting"], done: ["✅", "done"], paused: ["⏸", "paused"] };
const PR_ICON = { DRAFT: ["✎", "draft"], OPEN: ["○", "open"], MERGED: ["✓", "merged"], CLOSED: ["✕", "closed"] };
const CI_ICON = { passing: ["✓", "ok", "CI passing"], failing: ["✗", "bad", "CI failing"], pending: ["…", "wip", "CI running"] };
// A PR's state and CI as icons (CI only while it is open), with the words for its tooltip.
function prIcons(p, into) {
  const st = PR_ICON[p.state] || ["?", String(p.state).toLowerCase()];
  const ci = (p.state === "OPEN" || p.state === "DRAFT") && CI_ICON[p.checks];
  into.append(el("span", "", st[0]));
  if (ci) into.append(el("span", ci[1], ci[0]));
  return "PR " + st[1] + (ci ? ", " + ci[2] : "");
}
function prChip(p) {
  const c = el("span", "pchip", p.repo + " ");
  c.title = p.repo + ": " + prIcons(p, c);
  return c;
}
// The freshest PRs known here: the feature's state when it was looked at, else the overview's summary.
const prsOf = (f) => { const c = featureCache[f.id]; return c && c.state ? c.state.prs : f.prs || []; };
function featureHeading(f, label) {
  const h = el("button", "feat");
  const st = STATUS_ICON[f.status];
  if (st) { const s = el("span", "", st[0]); s.title = "Status: " + st[1]; h.append(s); }
  const cs = overview.chats.filter((c) => c.featureId === f.id);
  const waiting = cs.some((c) => c.waiting), running = cs.some((c) => c.running);
  if (waiting || running) { const d = el("span", "dot" + (waiting ? " wait" : " run")); d.title = waiting ? "A chat needs you" : "A chat is working"; h.append(d); }
  h.append(el("span", "nm", label || featureLabel(f)));
  // Its state and what it waits for, as the desktop's sidebar says it (the server decides: shared/attention.ts).
  if (f.waitingFor && f.attention !== "working" && f.attention !== "done") { const w = el("span", "muted small", "waiting for: " + f.waitingFor); w.title = w.textContent; h.append(w); }
  if (f.autopilot) { const a = el("span", "", "✈"); a.title = "Autopilot is on"; h.append(a); }
  if (f.cost) h.append(el("span", "muted small", f.cost));
  if (f.blessing) { const w = el("span", "wants", "✋ " + f.blessing); w.title = n_(f.blessing, "a comment", "comments") + " to bless"; h.append(w); }
  h.append(el("span", "go", "›"));
  const prs = prsOf(f);
  if (prs.length) { const line = el("span", "pchips"); prs.forEach((p) => line.append(prChip(p))); h.append(line); }
  h.onclick = () => openFeature(f.id);
  return h;
}
// What the icons mean, folded away under the New feature button.
function legend() {
  const d = el("details", "legend");
  d.append(el("summary", "", "What the icons mean"));
  d.append(el("div", "", Object.values(STATUS_ICON).map((x) => x[0] + " " + x[1]).join(" · ")));
  const dots = el("div"); const w = el("span", "dot wait"), r = el("span", "dot run"); w.style.display = r.style.display = "inline-block";
  dots.append(w, " a chat needs you · ", r, " a chat is working · ✈ autopilot · ✋ comments to bless");
  d.append(dots);
  d.append(el("div", "", "PR: " + Object.values(PR_ICON).map((x) => x[0] + " " + x[1]).join(" · ") + " · CI: ✓ passing · ✗ failing · … running"));
  return d;
}
// On home, under a feature's heading: its one next step (Merge, Create PR, ✈ Autopilot, Archive), with the feature
// page's confirm prompts. Its state is asked for only once the heading (watch) scrolls into view (as opening it
// would), and at most every 15 s.
let homeSeen = null;
function homeNext(f, watch) {
  const box = el("div", "next");
  const draw = (s) => { const b = nextAction(f, s); box.replaceChildren(...(b ? [b] : [])); };
  const c = featureCache[f.id];
  if (c) draw(c.state);
  const stale = !c || Date.now() - c.at > 15000 || Boolean(c.state && c.state.autopilot) !== Boolean(f.autopilot);
  if (!stale) return box;
  const load = () => loadFeature(f.id).then((s) => { if (box.isConnected) draw(s); }, () => {});
  if (typeof IntersectionObserver === "undefined") { load(); return box; }
  if (!homeSeen) homeSeen = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { homeSeen.unobserve(e.target); e.target._load(); } });
  watch._load = load;
  setTimeout(() => { if (watch.isConnected) homeSeen.observe(watch); }, 0);
  return box;
}
function nextAction(f, s) {
  if (!s) return null;
  if (s.merge) return mergeButton(f, s);
  if (s.create) return createButton(f, s, false);
  if (!s.autopilot && s.takeOff && s.canAutopilot) return autopilotButton(f, s);
  if (s.merged) {
    const b = el("button", "primary", "Archive");
    b.onclick = () => archiveNow(f, b);
    return b;
  }
  return null;
}
// Archive from home: what it would close and lose first (as the feature page's panel says), then one confirm.
async function archiveNow(f, b) {
  b.disabled = true;
  let plan;
  try { plan = await api("features/" + f.id + "/retire"); } catch (e) { alert(e.message); b.disabled = false; return; }
  const lines = ["Archive " + featureLabel(f) + "? Its branches are deleted, here and on GitHub; its folder and chat logs move to " + plan.archiveTo + "."];
  if (plan.closing.length) lines.push("Closes " + plan.closing.map((p) => p.repo + " #" + p.pr).join(", ") + ".");
  for (const l of plan.losing) lines.push("⚠ " + l.repo + " loses " + [l.uncommitted && l.uncommitted + " uncommitted change(s)", l.unpushed && l.unpushed + " unpushed commit(s)"].filter(Boolean).join(", ") + ".");
  b.disabled = false;
  featureAct(f.id, b, "retire", { mode: "archive" }, lines.join("\\n"));
}
function openFeature(id) { chatId = null; featureView = id; retireFor = null; closingChat = null; history.pushState({ feature: id }, ""); refresh(); }

// The feature header's buttons, as on the desktop: autopilot on and off, Create PRs, Merge PRs, Archive or
// delete. The server decides which apply (as the desktop does); looked at again every 15 s at most, and at once
// after a button or when autopilot changed by itself.
const featureCache = {}, featureLoading = {};
let retireFor = null;
function loadFeature(fid) {
  if (!featureLoading[fid]) featureLoading[fid] = api("features/" + fid).then((s) => { featureCache[fid] = { at: Date.now(), state: s }; return s; }).finally(() => { delete featureLoading[fid]; });
  return featureLoading[fid];
}
async function featureAct(fid, b, path, body, ask) {
  if (ask && !confirm(ask)) return;
  b.disabled = true;
  try { const r = await api("features/" + fid + "/" + path, body); if (r.message) alert(r.message); } catch (e) { alert(e.message); }
  delete featureCache[fid]; refresh();
}
function featureBar(f, full) {
  const box = el("div", "fbar");
  const draw = (s) => box.replaceChildren(...featureItems(f, s, full));
  const c = featureCache[f.id];
  if (c) draw(c.state); else if (full) box.append(el("p", "muted small", "Looking at its PRs…"));
  if (!c || Date.now() - c.at > 15000 || Boolean(c.state && c.state.autopilot) !== Boolean(f.autopilot))
    loadFeature(f.id).then((s) => { if (box.isConnected) draw(s); }, (e) => { if (full && box.isConnected) box.replaceChildren(el("p", "err small", e.message)); });
  return box;
}
// The header's buttons, each with its confirm prompt: on the feature's page, and one of them on home.
const nOf = (k, one, many) => (k === 1 ? one : many + " (" + k + ")");
function autopilotButton(f, s) {
  const b = el("button", "primary", "✈ Autopilot");
  const what = s.create
    ? "create " + nOf(s.create.length, "the PR", "the PRs") + " for " + s.create.join(", ") + ", then take them all the way (conflicts, review comments, CI) and merge once cleared?"
    : s.takeOff === "prs"
      ? "take the open PRs from here (conflicts, review comments, CI) and merge once cleared?"
      : "once every chat is done with the work, have the PRs opened, then take them all the way and merge once cleared?";
  b.onclick = () => featureAct(f.id, b, "autopilot", { on: true }, "Autopilot: " + what + " It hands control back only if it gets stuck.");
  return b;
}
function createButton(f, s, draft) {
  const b = el("button", draft ? "" : "primary", draft ? nOf(s.create.length, "Draft PR", "Draft PRs") : nOf(s.create.length, "Create PR", "Create PRs"));
  b.onclick = () => featureAct(f.id, b, "prs", { draft }, "Ask the feature's chat to open a " + (draft ? "draft " : "") + "PR for " + s.create.join(", ") + "?");
  return b;
}
function mergeButton(f, s) {
  const b = el("button", "primary", "✓ " + nOf(s.merge.length, "Merge PR", "Merge PRs"));
  b.onclick = () => featureAct(f.id, b, "merge", {}, "Merge " + s.merge.map((p) => p.repo + " #" + p.pr + " (" + p.method + ")").join(", ") + "?");
  return b;
}
function featureItems(f, s, full) {
  if (!s) return [];
  const out = [];
  if (s.autopilot) {
    const p = el("div", "pilot");
    p.append(el("span", "", "✈ Autopilot" + (s.autopilot.waitingFor ? ": waiting for " + s.autopilot.waitingFor : "")));
    const b = el("button", "", "Manual control"); b.onclick = () => featureAct(f.id, b, "autopilot", { on: false });
    p.append(b); out.push(p);
  }
  if (s.bless && s.bless.length) out.push(blessPanel(f, s));
  const o = el("div", "opts");
  if ((s.create || s.takeOff) && s.canAutopilot) o.append(autopilotButton(f, s));
  if (s.create) o.append(createButton(f, s, false), createButton(f, s, true));
  if (s.merge) o.append(mergeButton(f, s));
  if (s.fight && !s.autopilot) {
    const b = el("button", "", "🥊 Fight");
    b.title = "Fight Copilot and CI until a human can review: conflicts, failing CI and Copilot's comments are handled; the PR is marked ready, never merged";
    b.onclick = () => featureAct(f.id, b, "fight", {}, "Fight: keep the PRs free of conflicts, fix CI and answer Copilot's comments until a human can review them? Drafts are then marked ready, never merged.");
    o.append(b);
  }
  if (full) o.append(muteButton(f));
  if ((full || s.merged) && !(retireFor && retireFor.id === f.id)) {
    const b = el("button", s.merged ? "primary" : "danger", s.merged ? "Archive…" : "Archive or delete…");
    b.onclick = () => openRetire(f.id);
    o.append(b);
  }
  if (s.merged) out.push(el("div", "muted small", "Every PR is merged: it can be archived."));
  if (o.childNodes.length) out.push(o);
  if (retireFor && retireFor.id === f.id) out.push(retirePanel(f));
  if (s.prs.length) {
    const prs = el("div", "prs");
    for (const p of s.prs) {
      const row = el("span", "pr");
      const a = el("a", "", p.repo + " #" + p.number + " ");
      const chip = el("span", "pchip"); chip.title = prIcons(p, chip); a.append(chip);
      if (/^https:[/][/]/.test(p.url)) { a.href = p.url; a.target = "_blank"; a.rel = "noopener noreferrer"; }
      row.append(a);
      if (p.copilot === "pending") { const c = el("span", "muted", "🤖…"); c.title = "Copilot is reviewing"; row.append(c); }
      else if (p.copilot === "wanted") {
        const b = el("button", "", "🤖 Ask Copilot");
        b.title = "Ask GitHub Copilot to review PR #" + p.number;
        b.onclick = () => featureAct(f.id, b, "copilot", { repo: p.repo }, "Ask GitHub Copilot to review " + p.repo + " #" + p.number + "?");
        row.append(b);
      }
      prs.append(row);
    }
    out.push(prs);
    const fixes = fixPanel(f, s);
    if (fixes) out.push(fixes);
  } else if (full) out.push(el("div", "muted small", "No PRs yet."));
  return out;
}
// Fix this, as on the desktop's PR details: each failing check (with the end of its log) and each open review thread
// of an open PR, one at a time, to the repo's chat. Others' threads go only once blessed.
function fixPanel(f, s) {
  const prs = s.prs.filter((p) => (p.failed && p.failed.length) || (p.threads && p.threads.length));
  if (!prs.length) return null;
  const box = el("div", "fixes");
  for (const p of prs) {
    if (prs.length > 1) box.append(el("div", "muted small", p.repo + " #" + p.number));
    for (const c of p.failed || []) {
      const row = el("div", "fix-item");
      const b = el("button", "", "Fix this");
      b.title = "Send this check and the end of its failed log to " + p.repo + "'s chat";
      b.onclick = () => featureAct(f.id, b, "fix-check", { repo: p.repo, name: c.name }, "Ask " + p.repo + "'s chat to fix the failing check " + c.name + "?");
      row.append(el("span", "fix-what", "✗ " + c.name), b);
      box.append(row);
    }
    for (const t of p.threads || []) {
      const row = el("div", "fix-item");
      row.append(el("span", "fix-what", "💬 " + t.path + (t.line ? ":" + t.line : "") + " · " + t.author));
      if (t.sendable) {
        const b = el("button", "", "Fix this");
        b.title = "Send this review thread to " + p.repo + "'s chat";
        b.onclick = () => featureAct(f.id, b, "fix-thread", { repo: p.repo, url: t.url }, "Ask " + p.repo + "'s chat to answer " + t.author + "'s comment on " + t.path + "?");
        row.append(b);
      } else {
        // Someone else's: no agent reads it until it is blessed (the ✋ panel above).
        const w = el("span", "muted small", "✋ bless first");
        w.title = t.author + "'s comment is not yours: bless it first to send it to an agent";
        row.append(w);
      }
      box.append(row);
    }
  }
  return box;
}
// Comments by others on its PRs: no agent reads them until they are blessed here (or on the desktop); dismissed, never.
function blessPanel(f, s) {
  const box = el("div", "bless");
  box.append(el("b", "", "✋ " + n_(s.bless.length, "Comment", "Comments") + " to bless"), el("div", "muted small", "Written by others, so no agent reads them unless you bless them."));
  for (const c of s.bless) {
    const row = el("div", "bless-item");
    const where = c.kind === "thread" ? c.path + (c.line ? ":" + c.line : "") : c.kind === "review" ? "review" + (c.state === "CHANGES_REQUESTED" ? " asking for changes" : "") : "comment on the PR";
    const head = el("div", "muted small", c.author + (c.bot ? " (bot)" : "") + " · " + c.repo + " #" + c.pr + " · " + where + (c.editedBy ? " · edited by " + c.editedBy : "") + " ");
    if (/^https:[/][/]/.test(c.url)) { const a = el("a", "", "open"); a.href = c.url; a.target = "_blank"; a.rel = "noopener noreferrer"; head.append(a); }
    const body = el("pre", "bless-body", c.body);
    const opts = el("div", "opts"), yes = el("button", "primary", "Bless"), no = el("button", "", "Dismiss");
    yes.onclick = () => featureAct(f.id, yes, "bless", { url: c.url, hash: c.hash, decision: "bless" });
    no.onclick = () => featureAct(f.id, no, "bless", { url: c.url, hash: c.hash, decision: "dismiss" });
    opts.append(yes, no);
    row.append(head, body, opts); box.append(row);
  }
  return box;
}
// Archive or delete: first what it would close and lose (as the desktop's dialog shows), then either.
function openRetire(fid) {
  retireFor = { id: fid, plan: null, error: "", busy: "" };
  refresh();
  api("features/" + fid + "/retire").then((p) => { if (retireFor && retireFor.id === fid) { retireFor.plan = p; refresh(); } }, (e) => { if (retireFor && retireFor.id === fid) { retireFor.error = e.message; refresh(); } });
}
function retirePanel(f) {
  const r = retireFor, box = el("div", "retire");
  box.append(el("b", "", "Archive or delete " + featureLabel(f)));
  if (r.error) box.append(el("div", "err small", r.error));
  else if (!r.plan) box.append(el("div", "muted small", "Looking at its repos, branches and PRs…"));
  else {
    box.append(el("div", "muted small", "Either way, its open PRs are closed and its branches deleted, here and on GitHub. Archive moves its folder and chat logs to " + r.plan.archiveTo + "; delete deletes them."));
    if (r.plan.closing.length) box.append(el("div", "err small", "Closes " + r.plan.closing.map((p) => p.repo + " #" + p.pr).join(", ") + "."));
    for (const l of r.plan.losing) box.append(el("div", "err small", "⚠ " + l.repo + " loses " + [l.uncommitted && l.uncommitted + " uncommitted change(s)", l.unpushed && l.unpushed + " unpushed commit(s)"].filter(Boolean).join(", ") + "."));
  }
  const o = el("div", "opts");
  const go = (mode) => async () => {
    if (mode === "delete" && !confirm("Delete " + featureLabel(f) + " for good? Its folder and chat logs are not kept anywhere.")) return;
    r.busy = mode; refresh();
    try { const res = await api("features/" + f.id + "/retire", { mode }); retireFor = null; featureView = null; chatId = null; alert(res.message); } catch (e) { r.busy = ""; r.error = e.message; }
    refresh();
  };
  const cancel = el("button", "", "Cancel"); cancel.onclick = () => { retireFor = null; refresh(); };
  const del = el("button", "danger", r.busy === "delete" ? "Deleting…" : "Delete"); del.onclick = go("delete");
  const arc = el("button", "primary", r.busy === "archive" ? "Archiving…" : "Archive"); arc.onclick = go("archive");
  del.disabled = arc.disabled = !r.plan || Boolean(r.busy); cancel.disabled = Boolean(r.busy);
  o.append(cancel, del, arc); box.append(o);
  return box;
}
// A feature's page: its PRs and buttons, then the wishes and chats in it.
function showFeature(fid) {
  const f = overview.features.find((x) => x.id === fid);
  if (!f) { featureView = null; retireFor = null; return showHome(); }
  document.title = featureLabel(f); $("title").textContent = featureLabel(f);
  $("back").hidden = false; $("stop").hidden = true; $("composer").hidden = true; $("tabs").hidden = true; $("desk").hidden = true; $("hall").hidden = true;
  const m = $("main"); m.replaceChildren();
  m.append(featureBar(f, true));
  if (f.muted) { m.append(el("p", "muted small", "Muted in Offstage: its chats and wishes are not shown here. Unmute to see them again.")); return; }
  waitingWishes().filter((w) => w.featureId === f.id).forEach((w) => m.append(wishRow(w, true)));
  m.append(el("div", "section", "Chats"));
  const cs = overview.chats.filter((c) => c.featureId === f.id);
  if (cs.length) cs.forEach((c) => m.append(chatRow(c, true)));
  else m.append(el("p", "muted small", "no chats"));
}

// The home screen's tabs, as the desktop's left pane: Music (the folder tree), Chats (standalone chats) and, when
// some orchestra works its wishlist unsupervised, Wishes. The server decides each feature's tab (pane). The
// choice is kept on this device only, like the folders.
const TAB = "sc-remote-tab", PANES = ["features", "chats", "wishes", "todo", "auditions"], TAB_LABEL = { features: "Music", chats: "Chats", wishes: "Wishes", todo: "Todo", auditions: "Auditions" };
let tab = (() => { try { const t = localStorage.getItem(TAB); return PANES.includes(t) ? t : "features"; } catch (e) { return "features"; } })();
// A remembered Wishes tab falls back to Music while it is hidden.
const shownTab = () => (tab === "wishes" && !overview.wishesTab ? "features" : tab);
function setTab(t) {
  tab = t; try { localStorage.setItem(TAB, t); } catch (e) {} history.replaceState({ tab: t }, "");
  if (t === "todo") loadTodos().then(() => { if (onHome()) showHome(); }, () => {});
  if (t === "auditions") loadAuditions(false).then(() => { if (onHome()) showHome(); }, () => {});
  showHome();
}
// Muted in Offstage: in no list, count or badge here, only under Muted (the server already leaves out their chats and wishes).
const unmuted = () => overview.features.filter((f) => !f.muted);
const inPane = (p) => unmuted().filter((f) => f.pane === p);
const chatsOf = (f) => overview.chats.filter((c) => c.featureId === f.id);
function paneStats(p) {
  if (p === "todo") return { n: todos && todos.nodes ? countOpen(todos.nodes) : 0, working: 0, wants: 0 };
  // The desktop sidebar's microphone count: requests waiting for an audition, and reviews to post.
  if (p === "auditions") return { n: auds && auds.count ? auds.count : 0, working: auds && auds.runs ? auds.runs.filter((r) => r.stage === "auditioning").length : 0, wants: 0 };
  const fs = inPane(p), ids = new Set(fs.map((f) => f.id));
  const cs = overview.chats.filter((c) => ids.has(c.featureId));
  return { n: fs.length, working: fs.filter((f) => cs.some((c) => c.featureId === f.id && c.running)).length, wants: cs.filter((c) => c.waiting).length + waitingWishes().filter((w) => ids.has(w.featureId)).length + fs.filter((f) => f.blessing).length };
}
function drawTabs() {
  const bar = $("tabs"); bar.replaceChildren(); bar.hidden = false;
  const shown = shownTab();
  for (const p of PANES) {
    if (p === "wishes" && !overview.wishesTab) continue;
    const s = paneStats(p);
    const b = el("button", p === shown ? "on" : "");
    b.setAttribute("role", "tab"); b.setAttribute("aria-selected", p === shown ? "true" : "false");
    b.setAttribute("aria-label", TAB_LABEL[p] + ", " + s.n + (s.working ? ", " + s.working + " working" : "") + (s.wants ? ", " + s.wants + " need you" : ""));
    b.append(el("span", "", TAB_LABEL[p]));
    if (s.n) b.append(el("span", "n", String(s.n)));
    if (s.working) { const d = el("span", "dot run"); d.title = s.working + " working"; b.append(d); }
    if (s.wants) { const w = el("span", "wants", String(s.wants)); w.title = s.wants + " need you"; b.append(w); }
    b.onclick = () => setTab(p);
    bar.append(b);
  }
}
// Features (and chats) muted in Offstage, folded away at the bottom of home: each opens its page, and Unmute brings it back.
// Open or closed as it was left, while this page is open.
let mutedOpen = false;
function mutedBox() {
  const fs = overview.features.filter((f) => f.muted);
  if (!fs.length) return null;
  const d = el("details", "wl"); d.open = mutedOpen;
  d.ontoggle = () => { mutedOpen = d.open; };
  const sum = el("summary", "", "Muted"); sum.append(el("span", "n", "(" + fs.length + ")"));
  d.append(sum);
  for (const f of fs) {
    const r = el("div", "row");
    const t = el("div", "t"); t.append(el("b", "", featureLabel(f)), el("span", "muted small", f.kind === "chat" ? "chat" : f.wish ? "wish" : "feature"));
    const b = el("button", "", "Unmute");
    b.onclick = (e) => { e.stopPropagation(); featureAct(f.id, b, "mute", { on: false }); };
    r.append(t, b);
    r.onclick = () => openFeature(f.id);
    d.append(r);
  }
  return d;
}
function muteButton(f) {
  const b = el("button", "", f.muted ? "Unmute" : "🔇 Mute in Offstage");
  b.title = f.muted ? "List it in Offstage again" : "Hide it from Offstage's lists, counts and badges (only here: the desktop is unchanged). Undo under Muted on home.";
  b.onclick = () => featureAct(f.id, b, "mute", { on: !f.muted });
  return b;
}
// A standalone chat: its title and state; opens its chat.
function standaloneRow(f) {
  const cs = chatsOf(f), c = cs[0];
  const r = el("div", "row");
  const waiting = cs.some((x) => x.waiting), running = cs.some((x) => x.running);
  r.append(el("span", "dot" + (waiting ? " wait" : running ? " run" : "")));
  const t = el("div", "t");
  t.append(el("b", "", featureLabel(f)), el("span", "muted small", (waiting ? "needs you · " : running ? "working · " : "") + (c ? c.agent : "no chat")));
  if (c && c.waitingFor) t.append(el("span", "muted small", "waiting for: " + c.waitingFor));
  r.append(t);
  if (c) r.onclick = () => { chatId = c.id; closingChat = null; history.pushState({ chatId }, ""); refresh(); };
  if (!(closingChat && closingChat.id === f.id)) {
    const x = el("button", "del", "✕"); x.setAttribute("aria-label", "Archive or delete " + featureLabel(f));
    x.onclick = (e) => { e.stopPropagation(); openCloseChat(f.id); };
    const mu = el("button", "del", "🔇"); mu.setAttribute("aria-label", "Mute in Offstage: " + featureLabel(f)); mu.title = "Mute in Offstage";
    mu.onclick = (e) => { e.stopPropagation(); featureAct(f.id, mu, "mute", { on: true }); };
    r.append(mu, x);
  }
  return r;
}
// Archive or delete a standalone chat, as the desktop's Chats-tab × does: the feature's own retire, with no repos to close.
let closingChat = null;
function openCloseChat(id) { closingChat = { id, busy: "", error: "" }; refresh(); }
function closeChatButton(f) {
  const b = el("button", "danger", "Archive or delete…"); b.onclick = () => openCloseChat(f.id);
  return b;
}
function closeChatPanel(f) {
  const r = closingChat, name = featureLabel(f), box = el("div", "retire");
  box.append(el("b", "", "Close the chat " + name + "?"), el("div", "muted small", "Archive moves its folder and transcript to the archive (the Repertoire). Delete throws them away."));
  if (r.error) box.append(el("div", "err small", r.error));
  const o = el("div", "opts");
  const go = (mode) => async () => {
    if (mode === "delete" && !confirm("Delete the chat " + name + " for good? Its folder and transcript are not kept anywhere.")) return;
    r.busy = mode; r.error = ""; refresh();
    try { const res = await api("features/" + f.id + "/retire", { mode }); closingChat = null; chatId = null; alert(res.message); } catch (e) { r.busy = ""; r.error = e.message; }
    refresh();
  };
  const cancel = el("button", "", "Cancel"); cancel.onclick = () => { closingChat = null; refresh(); };
  const del = el("button", "danger", r.busy === "delete" ? "Deleting…" : "Delete"); del.onclick = go("delete");
  const arc = el("button", "primary", r.busy === "archive" ? "Archiving…" : "Archive"); arc.onclick = go("archive");
  del.disabled = arc.disabled = cancel.disabled = Boolean(r.busy);
  o.append(cancel, del, arc); box.append(o);
  return box;
}
// A wish feature: a paused one (a wish waiting for you) is marked and opens its answer form; the rest open the feature's page.
function wishFeatureRow(f) {
  const cs = chatsOf(f), w = waitingWishes().find((x) => x.featureId === f.id);
  const waiting = cs.some((x) => x.waiting), running = cs.some((x) => x.running);
  const r = el("div", "row" + (w ? " wishrow" : ""));
  r.append(el("span", "dot" + (w || waiting ? " wait" : running ? " run" : "")));
  const t = el("div", "t");
  const n = w ? (w.questions || []).length : 0;
  const state = w ? "paused · " + (n ? n + (n === 1 ? " question" : " questions") + " for you" : w.note || "needs you") : waiting ? "needs you" : running ? "working" : "idle";
  t.append(el("b", "", w ? "#" + w.number + " " + w.title : featureLabel(f)), el("span", "muted small", state));
  r.append(t, el("span", "muted", "›"));
  r.onclick = () => { if (w) { history.pushState({ answer: w.key }, ""); showAnswer(w.key); } else openFeature(f.id); };
  return r;
}
async function newChat(b) {
  b.disabled = true;
  try { const r = await api("chats/new", overview.hall ? { hall: overview.hall } : {}); chatId = r.chatId; history.pushState({ chatId }, ""); refresh(); } catch (e) { alert(e.message); b.disabled = false; }
}
// How many wishes are open (on GitHub): asked at most once a minute, and not shown when it cannot be told.
let wishCount = null, wishCountAt = 0;
function loadWishCount(label) {
  if (Date.now() - wishCountAt < 60000) return;
  wishCountAt = Date.now();
  api("wishes/list").then((j) => { wishCount = j.wishes.length; if (label.isConnected) label.textContent = "🎵 Wishlist · " + wishCount + " open"; }, () => { wishCount = null; });
}
// The Wishlist link (with how many wishes are open) and + Wish. In the Wishes tab; without that tab, atop Music (as the desktop keeps its Wishlist link there).
function wishBar(m) {
  const bar = el("div", "bar");
  const wl = el("div", "row"); const wlLabel = el("div", "t", "🎵 Wishlist" + (wishCount === null ? "" : " · " + wishCount + " open")); wl.append(wlLabel, el("span", "muted", "›"));
  wl.onclick = () => { history.pushState({ wishes: true }, ""); showWishes(); };
  const add = el("button", "primary", "+ Wish"); add.onclick = () => { history.pushState({ wish: true }, ""); showWish(); };
  bar.append(wl, add); m.append(bar);
  loadWishCount(wlLabel);
}
function showHome() {
  wishing = false; answering = null;
  // The headings drawn before are gone: stop watching them (homeNext watches the new ones).
  if (homeSeen) homeSeen.disconnect();
  $("title").textContent = "Offstage";
  $("back").hidden = true; $("stop").hidden = true; $("composer").hidden = true;
  $("desk").hidden = !wide.matches;
  drawTabs(); drawHalls();
  const m = $("main"); m.replaceChildren();
  const ub = updateBox(); if (ub) m.append(ub);
  const waiting = overview.chats.filter((c) => c.waiting);
  const ww = waitingWishes();
  const toBless = unmuted().filter((f) => f.blessing);
  const n = waiting.length + ww.length + toBless.length; document.title = (n ? "(" + n + ") " : "") + "Offstage · " + overview.host;
  if (n) { m.append(el("div", "section", "Needs you")); ww.forEach((w) => m.append(wishRow(w, false))); toBless.forEach((f) => m.append(featureHeading(f))); waiting.forEach((c) => m.append(chatRow(c, false))); }
  const shown = shownTab();
  if (shown === "todo") showTodos(m);
  else if (shown === "auditions") showAuditions(m);
  else if (shown === "chats") {
    const nb = el("button", "primary newbtn", "+ New chat"); nb.onclick = () => newChat(nb);
    m.append(nb);
    const chats = inPane("chats").reverse();
    if (!chats.length) m.append(el("p", "muted", "No chats yet. A chat is for thinking out loud before there is a feature."));
    chats.forEach((f) => { m.append(standaloneRow(f)); if (closingChat && closingChat.id === f.id) m.append(closeChatPanel(f)); });
  } else if (shown === "wishes") {
    wishBar(m);
    const wishes = inPane("wishes").reverse();
    if (!wishes.length) m.append(el("p", "muted", "No wishes being worked. Wishes picked up unsupervised show here while they are worked."));
    wishes.forEach((f) => m.append(wishFeatureRow(f)));
  } else {
    const nf = el("button", "primary newbtn", "+ New feature"); nf.onclick = () => { history.pushState({ newFeature: true }, ""); showNewFeature(); };
    m.append(nf);
    if (!overview.wishesTab) wishBar(m);
    if (inPane("features").length) { m.append(legend()); walk("root", m); }
    else m.append(el("p", "muted", "No live features."));
  }
  if (shown !== "todo" && shown !== "auditions") { const mb = mutedBox(); if (mb) m.append(mb); }
  // The liner notes (summaries of archived features): a static site under notes/, relative so it works under the ether's path too.
  lookBox(m);
  const notes = el("a", "", "Liner notes"); notes.href = "notes/index.html";
  const foot = el("p", "muted small"); foot.append(notes);
  m.append(foot);
  m.append(el("p", "muted small", "Paired as " + overview.device + "."));
}

// Auditions (the desktop's Auditions view): agent reviews of the PRs whose review is requested of you or your
// teams. Review starts one (read-only, in the background); its draft waits here to be trimmed and posted, and its
// chat opens to steer it. Every button runs the desktop's own code; the stream says when it changed.
let auds = null, audsStale = false, audsTimer = null, audsLoading = false, audView = null, audNews = null, audPostponed = false;
const audKey = (r) => r.slug + "#" + r.number;
async function loadAuditions(force) {
  audsStale = false;
  if (force) { audsLoading = true; if (onHome()) showHome(); }
  try { auds = await api("auditions" + (force ? "?force=1" : "")); } catch (e) { if (e.message === "not paired") throw e; auds = Object.assign({}, auds || { list: { requests: [], elsewhere: 0 }, runs: [], posted: [], postponed: [], count: 0 }, { error: e.message }); }
  audsLoading = false;
}
async function audAct(path, body) {
  const r = await api("auditions/" + path, body || {});
  await loadAuditions(false);
  return r;
}
function stageLabel(r) {
  if (r.stage === "auditioning") return "Auditioning…";
  if (r.stage === "posting") return "Posting…";
  if (r.stage === "failed") return "Stopped";
  const n = r.draft.comments.length;
  return r.draft.verdict === "approve" ? "Approve ready" : n + (n === 1 ? " comment" : " comments") + " ready";
}
function openAudition(id) { audView = id; closingChat = null; history.pushState({ audition: id }, ""); showAudition(id); }
// An audition's chat is not in the overview (its host is hidden): made from its run, to open and steer it.
function auditionChatOf(id) {
  const r = auds && auds.runs.find((x) => x.chatId === id);
  return r ? { id, featureId: r.id, title: "Audition #" + r.number, repo: r.repo, agent: "the agent", running: r.stage === "auditioning", waiting: false } : null;
}
const ghLink = (url, text) => { const a = el("a", "", text); if (/^https:[/][/]/.test(url)) { a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; } return a; };
const postponeText = (p) => p && p.until ? "until " + new Date(p.until).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "indefinitely";
function runRow(r) {
  const row = el("div", "row");
  row.append(el("span", "dot" + (r.stage === "auditioning" || r.stage === "posting" ? " run" : " wait")));
  const t = el("div", "t");
  t.append(el("b", "", "#" + r.number + " " + r.title), el("span", "muted small", r.repo + " · " + stageLabel(r)));
  if (r.error) t.append(el("span", "err small", r.error));
  const open = el("button", r.stage === "ready" ? "primary" : "", "Open");
  row.append(t, open);
  row.onclick = () => openAudition(r.id);
  return row;
}
function postponePicker(r) {
  const sel = el("select");
  sel.setAttribute("aria-label", "Postpone #" + r.number);
  const opt = (v, text) => { const o = el("option", "", text); o.value = v; sel.append(o); };
  opt("", "Postpone…");
  [1, 2, 3, 5].forEach((d) => opt(String(d), d + (d === 1 ? " day" : " days")));
  opt("indefinitely", "Indefinitely");
  sel.onchange = async () => {
    const v = sel.value; if (!v) return;
    sel.disabled = true; sel.blur();
    try { await audAct("postpone", { slug: r.slug, number: r.number, days: v === "indefinitely" ? null : Number(v) }); } catch (e) { audNews = e.message; }
    if (onHome()) showHome();
  };
  return sel;
}
let audStarting = new Set();
function requestRow(r, live, postedAt) {
  const run = live.get(audKey(r)), posted = postedAt.get(audKey(r) + "@" + r.headSha);
  const box = el("div", "row aud");
  const head = el("div", "head"); head.append(ghLink(r.url, "#" + r.number + " " + r.title));
  box.append(head);
  const meta = el("div", "meta muted small");
  meta.append(el("span", "", r.repo), el("span", "", r.author), el("span", "", agoText(r.createdAt) + " ago"), el("span", "", "+" + r.additions + " −" + r.deletions + " in " + r.changedFiles + (r.changedFiles === 1 ? " file" : " files")));
  if (r.draft) meta.append(el("span", "stage", "draft"));
  if (posted && !run) meta.append(el("span", "stage", posted.verdict === "approve" ? "approved ✓" : "reviewed ✓"));
  box.append(meta);
  const o = el("div", "opts");
  if (run) { const b = el("button", "", stageLabel(run) + " · Open"); b.onclick = () => openAudition(run.id); o.append(b); }
  else {
    const go = el("button", "primary", audStarting.has(audKey(r)) ? "Starting…" : "Review");
    go.disabled = audStarting.has(audKey(r));
    go.onclick = async () => {
      if (!confirm("Have an agent review #" + r.number + " “" + r.title + "” in the background? It reads the change, read-only, and drafts a review for you to post.")) return;
      audStarting.add(audKey(r)); showHome();
      try { const res = await audAct("start", { repo: r.repo, number: r.number }); audStarting.delete(audKey(r)); if (res.value && res.value.id) return openAudition(res.value.id); }
      catch (e) { audNews = e.message; }
      audStarting.delete(audKey(r));
      if (onHome()) showHome();
    };
    o.append(postponePicker(r), go);
  }
  box.append(o);
  return box;
}
function showAuditions(m) {
  if (!auds) { m.append(el("p", "muted small", "Listening for review requests…")); return; }
  const now = Date.now();
  const runs = auds.runs || [], list = auds.list || { requests: [], elsewhere: 0 };
  const live = new Map(runs.map((r) => [audKey(r), r]));
  const postedAt = new Map((auds.posted || []).map((p) => [audKey(p) + "@" + p.headSha, p]));
  const later = new Map((auds.postponed || []).filter((p) => !p.until || Date.parse(p.until) > now).map((p) => [audKey(p), p]));
  const all = list.requests || [];
  const putOff = all.filter((r) => later.has(audKey(r)) && !live.has(audKey(r)));
  const requests = all.filter((r) => !putOff.includes(r));
  const bar = el("div", "aud-bar");
  bar.append(el("span", "muted small", auds.count ? auds.count + " waiting for you" : "Nothing waiting for you"));
  const rf = el("button", "", audsLoading ? "Listening…" : "Refresh"); rf.disabled = audsLoading;
  rf.onclick = () => loadAuditions(true).then(() => { if (onHome()) showHome(); }, () => {});
  bar.append(rf); m.append(bar);
  if (auds.error || list.error) m.append(el("p", "err small", auds.error || list.error));
  if (audNews) { const n = el("p", "small"); const x = el("button", "", "Dismiss"); x.onclick = () => { audNews = null; showHome(); }; n.append(el("span", "", audNews + " "), x); m.append(n); }
  const ready = runs.filter((r) => r.stage !== "auditioning"), going = runs.filter((r) => r.stage === "auditioning");
  if (runs.length) { m.append(el("div", "section", "Under way / ready")); ready.concat(going).forEach((r) => m.append(runRow(r))); }
  const mine = requests.filter((r) => r.direct), teams = requests.filter((r) => !r.direct);
  m.append(el("div", "section", "Requested of you"));
  if (mine.length) mine.forEach((r) => m.append(requestRow(r, live, postedAt)));
  else m.append(el("p", "muted small", "No reviews requested of you."));
  const byTeam = new Map();
  for (const r of teams) { const t = r.teams.join(", ") || "your teams"; byTeam.set(t, (byTeam.get(t) || []).concat([r])); }
  for (const [team, rs] of byTeam) { m.append(el("div", "section", "Requested of " + team)); rs.forEach((r) => m.append(requestRow(r, live, postedAt))); }
  if (list.elsewhere) m.append(el("p", "muted small", list.elsewhere + " more in repos not set up here."));
  if (putOff.length) {
    const h = el("button", "folder-h");
    h.append(el("span", "", audPostponed ? "▾" : "▸"), el("span", "", "Postponed"), el("span", "n", String(putOff.length)));
    h.onclick = () => { audPostponed = !audPostponed; showHome(); };
    m.append(h);
    if (audPostponed) {
      for (const r of putOff) {
        const box = el("div", "row aud");
        const head = el("div", "head"); head.append(ghLink(r.url, "#" + r.number + " " + r.title)); box.append(head);
        box.append(el("div", "meta muted small", r.repo + " · " + r.author + " · " + postponeText(later.get(audKey(r)))));
        const o = el("div", "opts"); const back = el("button", "", "Bring back");
        back.onclick = async () => { back.disabled = true; try { await audAct("postpone", { slug: r.slug, number: r.number, days: "off" }); } catch (e) { audNews = e.message; } showHome(); };
        o.append(back); box.append(o); m.append(box);
      }
    }
  }
  const posted = (auds.posted || []).slice(0, 10);
  if (posted.length) {
    m.append(el("div", "section", "Recently posted"));
    for (const p of posted) {
      const box = el("div", "row aud");
      const head = el("div", "head"); head.append(ghLink(p.url, p.slug.split("/")[1] + " #" + p.number + " " + p.title)); box.append(head);
      box.append(el("div", "meta muted small", (p.verdict === "approve" ? "approved" : p.comments + (p.comments === 1 ? " comment" : " comments")) + " · " + (p.by === "itself" ? "posted by itself " : "posted ") + agoText(p.postedAt) + " ago"));
      m.append(box);
    }
  }
}
// One audition: its draft to read, trim and post (as the desktop's), and its chat to steer it.
let audError = null, audBusy = false;
async function audEdit(id, patch) {
  try { await audAct(id + "/edit", patch); audError = null; } catch (e) { audError = e.message; }
  if (audView === id && !chatId) showAudition(id);
}
function showAudition(id) {
  const r = auds && auds.runs.find((x) => x.id === id);
  // Posted or discarded (here or on the desktop): back to the list.
  if (!r) { audView = null; audError = null; return showHome(); }
  const d = r.draft, auditioning = r.stage === "auditioning";
  document.title = "Audition #" + r.number; $("title").textContent = "Audition #" + r.number + " · " + r.repo;
  $("back").hidden = false; $("stop").hidden = true; $("composer").hidden = true; $("tabs").hidden = true; $("desk").hidden = true; $("hall").hidden = true;
  const m = $("main"); m.replaceChildren();
  const box = el("div", "aud-detail");
  const h = el("h2"); h.append(ghLink(r.url, "#" + r.number + " " + r.title)); box.append(h);
  box.append(el("div", "muted small", r.repo + " · by " + r.author + " · reviewed at " + r.headSha.slice(0, 7) + " · instructions: " + r.instructionsFrom.join(" + ") + " · " + (r.post === "auto" ? "posts by itself" : "waits for you to post")));
  if (auditioning) box.append(el("p", "muted", "The agent is reading the change; its comments show here as it drafts them."));
  if (r.error) box.append(el("p", "err small", r.error));
  if (audError) box.append(el("p", "err small", audError));
  if (r.chatId) { const oc = el("button", "", "Open chat"); oc.onclick = () => { chatId = r.chatId; history.pushState({ chatId }, ""); refresh(); }; box.append(oc); }
  const seg = el("div", "seg"); seg.setAttribute("role", "group"); seg.setAttribute("aria-label", "Verdict");
  for (const v of ["approve", "comment"]) {
    const b = el("button", d.verdict === v ? "on" : "", v === "approve" ? "Approve" : "Comment");
    b.disabled = auditioning; b.setAttribute("aria-pressed", d.verdict === v ? "true" : "false");
    b.onclick = () => audEdit(r.id, { verdict: v });
    seg.append(b);
  }
  box.append(seg);
  if (!d.verdict && !auditioning) box.append(el("span", "muted small", "No verdict yet: pick one, or ask in the chat."));
  box.append(el("span", "muted small", "General comment"));
  const ta = el("textarea"); ta.rows = Math.min(12, Math.max(3, d.body.split(String.fromCharCode(10)).length + 1)); ta.value = d.body; ta.disabled = auditioning;
  ta.placeholder = d.verdict === "approve" ? "Optional with an approval" : "The overall take, and what does not belong on one line";
  ta.setAttribute("aria-label", "General comment");
  ta.onblur = () => { if (ta.value !== d.body) audEdit(r.id, { body: ta.value }); };
  box.append(ta);
  const n = d.comments.length;
  box.append(el("span", "muted small", n + (n === 1 ? " line comment" : " line comments")));
  for (const c of d.comments) {
    const cb = el("div", "aud-c");
    const w = el("div", "where");
    w.append(el("code", "", c.path + ":" + (c.startLine !== undefined ? c.startLine + "-" : "") + c.line + (c.side === "LEFT" ? " (old)" : "")));
    const drop = el("button", "", "Drop"); drop.disabled = auditioning; drop.onclick = () => audEdit(r.id, { drop: [c.id] });
    w.append(drop); cb.append(w);
    if (c.lineText !== undefined) cb.append(el("pre", "", c.lineText));
    cb.append(el("div", "body", c.body));
    box.append(cb);
  }
  const acts = el("div", "aud-actions");
  const canPost = r.stage === "ready" && Boolean(d.verdict) && (d.verdict === "approve" || n > 0 || ta.value.trim().length > 0);
  const post = el("button", "primary", audBusy || r.stage === "posting" ? "Posting…" : d.verdict === "approve" ? "Post approval" : "Post review");
  post.disabled = !canPost || audBusy;
  post.onclick = async () => {
    if (!confirm("Post your review of #" + r.number + " “" + r.title + "” in " + r.repo + " to GitHub, as yours" + (d.verdict === "approve" ? " (an approval)" : "") + "?")) return;
    audBusy = true; showAudition(r.id);
    try {
      if (ta.value !== d.body) await audAct(r.id + "/edit", { body: ta.value });
      const res = await audAct(r.id + "/post");
      const p = res.value || {};
      audNews = "Posted your review of #" + r.number + " in " + r.repo + ": " + (p.verdict === "approve" ? "approved" : (p.comments || 0) + ((p.comments || 0) === 1 ? " comment" : " comments")) + ".";
      audError = null;
    } catch (e) { audError = e.message; }
    audBusy = false;
    if (audView === r.id && !chatId) { if (!auds.runs.some((x) => x.id === r.id)) history.back(); else showAudition(r.id); }
  };
  const discard = el("button", "danger", "Discard"); discard.disabled = audBusy;
  discard.onclick = async () => {
    if (!confirm("Discard the audition of #" + r.number + " “" + r.title + "”? Nothing is posted; its draft and chat go.")) return;
    try { await audAct(r.id + "/discard"); audError = null; } catch (e) { audError = e.message; }
    if (audView === r.id && !chatId) { if (!auds.runs.some((x) => x.id === r.id)) history.back(); else showAudition(r.id); }
  };
  acts.append(post, discard); box.append(acts);
  m.append(box);
}

// The personal Todo list (the desktop's Todo view): folders as headings (open or closed on this device only),
// items with a check. Tap an item's text to rename it (Enter saves, Esc cancels); ✕ deletes it. Done items stay
// on the day they were done, as on the desktop. Every change is sent at once and the list comes back.
let todos = null, todoEditing = null, todoAdding = null;
const TODO_FOLDERS = "sc-remote-todo-folders";
const todoFolders = () => { try { return JSON.parse(localStorage.getItem(TODO_FOLDERS) || "{}"); } catch (e) { return {}; } };
const todoClosed = (n) => { const st = todoFolders(); return n.id in st ? !st[n.id] : Boolean(n.collapsed); };
function toggleTodoFolder(n) { const st = todoFolders(); st[n.id] = todoClosed(n); try { localStorage.setItem(TODO_FOLDERS, JSON.stringify(st)); } catch (e) {} showHome(); }
function countOpen(nodes) { let k = 0; for (const x of nodes) k += x.kind === "item" ? (x.done ? 0 : 1) : countOpen(x.children || []); return k; }
async function loadTodos() {
  // Left alone while an item is being renamed (a reload would wipe what is being typed).
  if (todoEditing) return;
  try { todos = await api("todos"); } catch (e) { if (e.message === "not paired") throw e; todos = { nodes: [], error: e.message }; }
}
async function todoAct(body) {
  try { todos = await api("todos", body); } catch (e) { alert(e.message); }
  if (onHome()) showHome();
}
function todoAddField(parentId, placeholder) {
  const bar = el("div", "todo-add");
  const input = el("input"); input.placeholder = placeholder; input.maxLength = 500; input.enterKeyHint = "done";
  const go = el("button", "primary", "Add");
  const add = async () => {
    const t = input.value.trim(); if (!t) return;
    go.disabled = true; todoAdding = null;
    await todoAct(parentId ? { op: "add", title: t, parentId } : { op: "add", title: t });
  };
  go.onclick = add;
  input.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } else if (e.key === "Escape" && parentId) { todoAdding = null; showHome(); } };
  bar.append(input, go);
  if (parentId) setTimeout(() => input.focus(), 0);
  return bar;
}
function todoItem(n) {
  const r = el("div", "todo-row" + (n.done ? " done" : ""));
  const lab = el("label"); const cb = el("input"); cb.type = "checkbox"; cb.checked = Boolean(n.done);
  cb.setAttribute("aria-label", (n.done ? "Uncheck " : "Check off ") + n.title);
  cb.onchange = () => todoAct({ op: "done", id: n.id, done: cb.checked });
  lab.append(cb); r.append(lab);
  if (todoEditing === n.id) {
    const input = el("input", "edit"); input.value = n.title; input.maxLength = 500; input.enterKeyHint = "done";
    let left = false;
    const save = () => {
      if (left) return;
      left = true; todoEditing = null;
      const t = input.value.trim();
      if (t && t !== n.title) todoAct({ op: "edit", id: n.id, title: t }); else showHome();
    };
    input.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); save(); } else if (e.key === "Escape") { left = true; todoEditing = null; showHome(); } };
    input.onblur = save;
    r.append(input);
    setTimeout(() => input.focus(), 0);
  } else {
    const t = el("div", "t", n.title); t.title = "Tap to rename";
    t.onclick = () => { todoEditing = n.id; showHome(); };
    r.append(t);
  }
  const del = el("button", "del", "✕"); del.setAttribute("aria-label", "Delete " + n.title);
  del.onclick = () => { if (confirm("Delete “" + n.title + "”?")) todoAct({ op: "delete", id: n.id }); };
  r.append(del);
  return r;
}
function todoTree(nodes, into) {
  for (const n of nodes) {
    if (n.kind !== "folder") { into.append(todoItem(n)); continue; }
    const closed = todoClosed(n);
    const h = el("button", "folder-h");
    h.append(el("span", "", closed ? "▸" : "▾"), el("span", "", n.title));
    const open = countOpen(n.children || []); if (open) h.append(el("span", "n", String(open)));
    h.onclick = () => toggleTodoFolder(n);
    into.append(h);
    if (closed) continue;
    const inner = el("div", "todo-in");
    if (todoAdding === n.id) inner.append(todoAddField(n.id, "Add to " + n.title));
    else { const a = el("button", "row sub", "+ Add to " + n.title); a.onclick = () => { todoAdding = n.id; showHome(); }; inner.append(a); }
    todoTree(n.children || [], inner);
    into.append(inner);
  }
}
function showTodos(m) {
  if (!todos) { m.append(el("p", "muted small", "Loading the Todo list…")); return; }
  if (todos.error) m.append(el("p", "err small", todos.error));
  m.append(todoAddField(null, "Add a todo"));
  if (!todos.nodes.length) m.append(el("p", "muted", "Nothing to do. This is the Todo list of the desktop."));
  todoTree(todos.nodes, m);
}

// Starting a feature: the repos to start with (their worktrees are made at once) and, if you like, what you want
// done, which the conductor starts on. Nothing picked and nothing written makes an empty feature, as on the desktop.
const FEATURE_SIZE = "sc-remote-feature-size";
async function showNewFeature() {
  wishing = true; answering = null; chatId = null; featureView = null;
  document.title = "New feature"; $("title").textContent = "New feature";
  $("back").hidden = false; $("stop").hidden = true; $("composer").hidden = true; $("tabs").hidden = true; $("desk").hidden = true; $("hall").hidden = true;
  const m = $("main"); m.replaceChildren(el("p", "muted", "Loading repos…"));
  let repos;
  try { repos = (await api("features/repos")).repos; } catch (e) { m.replaceChildren(el("p", "err", e.message)); return; }
  if (!wishing) return;
  const picked = new Set();
  const box = el("div", "wish");
  const text = el("textarea"); text.rows = 6; text.maxLength = 20000;
  text.placeholder = "What you want done, in your words (optional). The conductor starts on it, and proposes more repos if it needs them.";
  const size = el("select");
  const last = localStorage.getItem(FEATURE_SIZE) || "piece";
  for (const [v, l] of [["sketch", "Sketch: small, archives itself"], ["piece", "Piece"], ["symphony", "Symphony: big"]]) { const o = el("option", "", l); o.value = v; size.append(o); }
  size.value = last;
  const find = el("input"); find.placeholder = "Find a repo"; find.type = "search";
  const list = el("div", "chips");
  const count = el("span", "muted small");
  const go = el("button", "primary", "Start feature"); const err = el("span", "err small");
  // A feature never mixes orchestras: once a repo on one is picked, the repos of other orchestras are left out.
  const lineOf = () => { for (const r of repos) if (picked.has(r.name) && r.line) return r.line; return null; };
  const draw = () => {
    const q = find.value.trim().toLowerCase(), line = lineOf();
    list.replaceChildren();
    for (const r of repos) {
      const label = r.label || r.name;
      if (q && !(label + " " + r.name + " " + (r.line || "")).toLowerCase().includes(q) && !picked.has(r.name)) continue;
      const off = Boolean(line && r.line && r.line !== line);
      const b = el("button", "chip" + (picked.has(r.name) ? " on" : ""), (picked.has(r.name) ? "✓ " : "") + label + (r.line ? " · " + r.line : ""));
      b.disabled = off; if (off) b.title = "Plays in the " + r.line + " orchestra: a feature never mixes orchestras.";
      b.onclick = () => { picked.has(r.name) ? picked.delete(r.name) : picked.add(r.name); draw(); };
      list.append(b);
    }
    if (!list.childNodes.length) list.append(el("span", "muted small", repos.length ? "No repo matches." : "No repos are set up on the desktop yet."));
    count.textContent = picked.size ? picked.size + (picked.size === 1 ? " repo" : " repos") + " picked" : "No repo picked: an empty feature, built out later.";
  };
  find.oninput = draw; draw();
  const opts = el("div", "opts"); opts.append(go);
  box.append(el("span", "muted small", "Repos to start with"), find, list, count, text, el("span", "muted small", "Size"), size, opts, err);
  m.replaceChildren(box);
  go.onclick = async () => {
    go.disabled = true; go.textContent = "Starting…"; err.textContent = "";
    try {
      const r = await api("features/new", { repos: [...picked], text: text.value, size: size.value, hall: overview.hall });
      try { localStorage.setItem(FEATURE_SIZE, size.value); } catch (e) {}
      // The form's history entry becomes the feature's page, so back goes home.
      wishing = false; chatId = null; featureView = r.featureId; retireFor = null;
      history.replaceState({ feature: r.featureId }, ""); refresh();
    } catch (e) { err.textContent = e.message; go.textContent = "Start feature"; go.disabled = false; }
  };
}

// Adding a wish: an issue in the repo's GitHub with its wish label, as Superconductor's Wishlist makes it.
const WISH_REPO = "sc-remote-wish-repo";
function showWish() {
  wishing = true; answering = null; chatId = null;
  document.title = "Add a wish"; $("title").textContent = "Add a wish";
  $("back").hidden = false; $("stop").hidden = true; $("composer").hidden = true; $("tabs").hidden = true; $("desk").hidden = true; $("hall").hidden = true;
  const m = $("main"); m.replaceChildren();
  const box = el("div", "wish");
  const repo = el("select"); repo.append(el("option", "", "Loading repos…")); repo.disabled = true;
  const title = el("input"); title.placeholder = "What you wish for, in a line"; title.maxLength = 256;
  const body = el("textarea"); body.rows = 7; body.maxLength = 20000;
  body.placeholder = "The details: what it should do, how to know it is done (acceptance criteria), anything it must not change. The better specified, the more it can do on its own.";
  const go = el("button", "primary", "Add wish"); go.disabled = true;
  const err = el("span", "err small");
  const opts = el("div", "opts"); opts.append(go);
  // Agents and Needs are options: title and details come first.
  const optionsBox = el("details"); optionsBox.append(el("summary", "", "Options: agents and needs"));
  const group = el("div", "group"); optionsBox.append(group);
  // Who triages and verifies it: by default the orchestra's (or the repo's); a pick here is the wish's own.
  const agentsBox = el("div", "group"); agentsBox.append(el("span", "muted small", "Agents (the orchestra's or the repo's by default)"));
  const roles = [["triage", "Triage"], ["verifier", "Verification"]].map(([role, label]) => {
    const agent = el("select"); agent.append(el("option", "", "Default (orchestra/repo)")); agent.options[0].value = "";
    const model = el("select"); model.hidden = true;
    const pick = el("div", "pick"); pick.append(el("span", "muted small", label), agent, model);
    agentsBox.append(pick);
    return { role, agent, model };
  });
  // Needs: sc:on:<tag> labels; only a Superconductor with every tag picked takes the wish.
  const needs = new Set();
  const needsBox = el("div", "chips");
  const needsHint = el("div", "muted small");
  let known = ["mac", "windows", "linux"], repoNeeds = {};
  const drawNeeds = () => {
    needsBox.replaceChildren(el("span", "muted small", "Needs"));
    for (const t of [...new Set([...known, ...needs])]) {
      const b = el("button", "chip" + (needs.has(t) ? " on" : ""), (needs.has(t) ? "✓ " : "") + t);
      b.onclick = () => { needs.has(t) ? needs.delete(t) : needs.add(t); drawNeeds(); };
      needsBox.append(b);
    }
    const add = el("input"); add.placeholder = "+ tag"; add.maxLength = 40;
    const addIt = () => { const t = add.value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""); if (t) { needs.add(t); drawNeeds(); } };
    add.onkeydown = (e) => { if (e.key === "Enter") addIt(); };
    add.onchange = addIt;
    needsBox.append(add);
    const own = repoNeeds[repo.value] || [];
    needsHint.textContent = own.length ? repo.value + "'s wishes need " + own.join(", ") + " anyway." : "None: any Superconductor may take it.";
  };
  drawNeeds();
  api("wishes/me").then((me) => { repoNeeds = me.repoNeeds || {}; known = [...new Set([...known, ...me.tags, ...Object.values(repoNeeds).flat()])]; drawNeeds(); }, () => {});
  repo.onchange = drawNeeds;
  group.append(needsBox, needsHint, agentsBox);
  box.append(el("span", "muted small", "Repo"), repo, title, body, optionsBox, opts, err);
  let choices = [];
  const fillModels = (r) => {
    const c = choices.find((x) => x.value === r.agent.value);
    r.model.replaceChildren(); r.model.hidden = !c;
    if (!c) return;
    const d = el("option", "", "Default model"); d.value = ""; r.model.append(d);
    for (const m of c.models) { if (m.value === "default") continue; const o = el("option", "", m.label); o.value = m.value; r.model.append(o); }
  };
  api("wishes/agents").then((j) => {
    choices = j.agents;
    for (const r of roles) {
      for (const c of choices) { const o = el("option", "", c.label); o.value = c.value; r.agent.append(o); }
      r.agent.onchange = () => fillModels(r);
    }
  }, () => { agentsBox.hidden = true; });
  const pickedAgents = () => {
    const out = {};
    for (const r of roles) if (r.agent.value) out[r.role] = r.model.value ? { agent: r.agent.value, model: r.model.value } : { agent: r.agent.value };
    return Object.keys(out).length ? out : undefined;
  };
  m.append(box);
  const ready = () => { go.disabled = repo.disabled || !title.value.trim(); };
  title.oninput = ready;
  api("wishes/repos").then((j) => {
    repo.replaceChildren();
    for (const r of j.repos) repo.append(el("option", "", r));
    if (!j.repos.length) { err.textContent = "No repo here takes wishes (on GitHub, with unsupervised wishes on)."; return; }
    const last = localStorage.getItem(WISH_REPO);
    if (last && j.repos.includes(last)) repo.value = last;
    repo.disabled = false; ready(); drawNeeds(); title.focus();
  }, (e) => { err.textContent = e.message; });
  go.onclick = async () => {
    go.disabled = true; go.textContent = "Adding…"; err.textContent = "";
    try {
      const r = await api("wishes", { repo: repo.value, title: title.value, body: body.value, agents: pickedAgents(), needs: needs.size ? [...needs] : undefined });
      localStorage.setItem(WISH_REPO, repo.value);
      const done = el("div", "wish");
      done.append(el("b", "", "Added #" + r.number + " to " + repo.value));
      if (/^https:[/][/]/.test(r.url)) { const a = el("a", "", r.url); a.href = r.url; a.target = "_blank"; a.rel = "noopener noreferrer"; done.append(a); }
      const o = el("div", "opts");
      const again = el("button", "", "Add another"); again.onclick = () => showWish();
      const back = el("button", "primary", "Done"); back.onclick = () => history.back();
      o.append(again, back); done.append(o);
      m.replaceChildren(done);
    } catch (e) { err.textContent = e.message; go.textContent = "Add wish"; ready(); }
  };
}

// The wishlist, as the desktop's: each wish with who holds it (its claim) and what it needs; take over, let go.
const STAGES = { new: "new", triaging: "reading it", planned: "planned", implementing: "in progress", verifying: "checking", pr: "PR open", merged: "done", "needs-human": "needs you" };
const agoText = (iso) => { const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000)); return min < 90 ? min + " min" : min < 2880 ? Math.round(min / 60) + " h" : Math.round(min / 1440) + " d"; };
const closedRepos = new Set();
async function showWishes() {
  wishing = true; answering = null; chatId = null;
  document.title = "Wishlist"; $("title").textContent = "Wishlist";
  $("back").hidden = false; $("stop").hidden = true; $("composer").hidden = true; $("tabs").hidden = true; $("desk").hidden = true; $("hall").hidden = true;
  const m = $("main"); m.replaceChildren(el("p", "muted", "Looking…"));
  let j;
  try { j = await api("wishes/list"); } catch (e) { m.replaceChildren(el("p", "err", e.message)); return; }
  m.replaceChildren();
  const me = j.me;
  wishCount = j.wishes.length; wishCountAt = Date.now();
  const addWish = el("button", "primary newbtn", "+ Wish"); addWish.onclick = () => { history.pushState({ wish: true }, ""); showWish(); };
  m.append(addWish);
  m.append(el("p", "muted small", "This one is " + me.name + " (" + me.tags.join(", ") + "). 🎵 says which Superconductor is on a wish; a wish that needs a tag is taken only by one with it."));
  for (const e of j.errors) m.append(el("p", "err small", e.repo + ": " + e.error));
  if (!j.wishes.length) m.append(el("p", "muted", "No open wishes."));
  const repos = [...new Set(j.wishes.map((w) => w.repo))];
  for (const repo of repos) {
    // One collapsible section per repo; what is folded stays folded when the list is drawn again.
    const mine = j.wishes.filter((x) => x.repo === repo);
    const sec = el("details", "wl"); sec.open = !closedRepos.has(repo);
    const sum = el("summary", "", repo); sum.append(el("span", "n", String(mine.length)));
    sec.append(sum); sec.ontoggle = () => { sec.open ? closedRepos.delete(repo) : closedRepos.add(repo); };
    m.append(sec);
    for (const w of mine) {
      // A Commission (Slack) has its own key, so it never meets the issue with the same number (wishKey).
      const key = w.repo + (w.carrier === "slack" ? "~" : "#") + w.number;
      const needs = [...new Set([...w.labels.filter((l) => l.startsWith("sc:on:")).map((l) => l.slice(6)), ...(me.repoNeeds[w.repo] || [])])];
      const lacks = needs.filter((t) => !me.tags.includes(t));
      const c = w.claim;
      const mine = Boolean(c && c.by === me.name);
      const quiet = Boolean(c && !mine && Date.now() - Date.parse(c.beat) > me.staleAfterMs);
      const r = el("div", "row wrow");
      const t = el("a", "", "#" + w.number + " " + w.title);
      if (/^https:[/][/]/.test(w.url)) { t.href = w.url; t.target = "_blank"; t.rel = "noopener noreferrer"; }
      const meta = el("div", "meta");
      meta.append(el("span", "stage", STAGES[w.stage] || w.stage));
      if (c) meta.append(el("span", "small" + (quiet ? " err" : " muted"), "🎵 " + (mine ? "here" : c.by) + (quiet ? " · quiet " + agoText(c.beat) : "")));
      if (needs.length) meta.append(el("span", "small" + (lacks.length ? " err" : " muted"), "needs " + needs.join(", ")));
      // Written (or edited) by someone else than the login gh is logged in as: listed, never worked on, never read by an agent.
      const foreign = w.trusted === false;
      if (foreign) meta.append(el("span", "small err", "not this instance's · " + (w.untrustedWhy || "")));
      r.append(t, meta);
      const o = el("div", "opts");
      const act = async (b, path, body, ask) => {
        if (ask && !confirm(ask)) return;
        b.disabled = true;
        try { const res = await api(path, body); if (res.message) alert(res.message); } catch (e) { alert(e.message); }
        showWishes();
      };
      if (!foreign && !mine && !lacks.length) {
        const b = el("button", c ? "" : "primary", c ? "Take over" : "Take");
        b.onclick = () => act(b, "wishes/take", { repo: w.repo, number: w.number, ...(w.carrier ? { carrier: w.carrier } : {}) }, c ? "Take #" + w.number + " over from " + c.by + "? It stops there (its feature is kept) and starts here again from triage." : "");
        o.append(b);
      }
      if (mine && waitingWishes().some((x) => x.key === key)) {
        const b = el("button", "primary", "Answer");
        b.onclick = () => { history.pushState({ answer: key }, ""); showAnswer(key); };
        o.append(b);
      }
      if (mine) {
        const b = el("button", "danger", "Let go");
        b.onclick = () => act(b, "wishes/release", { key }, "Let go of #" + w.number + "? Its chats stop here, its feature is kept, and it is new again for the other instances.");
        o.append(b);
      }
      if (o.childNodes.length) r.append(o);
      sec.append(r);
    }
  }
}

// Answering a wish that waits for you: one answer per question triage asked (or one for what else it
// needs). Sent as a comment on its issue; Fully answered (on by default) also removes sc:needs-human, so it
// carries on from triage. Left off: what is written is added, and it keeps waiting.
async function showAnswer(key) {
  answering = key; chatId = null; wishing = false;
  const w0 = waitingWishes().find((x) => x.key === key);
  const name = w0 ? "#" + w0.number + " " + w0.title : key;
  document.title = name; $("title").textContent = name;
  $("back").hidden = false; $("stop").hidden = true; $("composer").hidden = true; $("tabs").hidden = true; $("desk").hidden = true; $("hall").hidden = true;
  const m = $("main"); m.replaceChildren(el("p", "muted small", "Loading the issue…"));
  let j;
  try { j = await api("wish?key=" + encodeURIComponent(key)); } catch (e) { if (answering === key) m.replaceChildren(el("p", "err", e.message)); return; }
  if (answering !== key) return;
  const w = j.wish;
  $("title").textContent = "#" + w.number + " " + w.title;
  const box = el("div", "wish");
  const head = el("span", "muted small", w.repo + " · wish #" + w.number + " · ");
  if (/^https:[/][/]/.test(w.url)) { const a = el("a", "", "the issue"); a.href = w.url; a.target = "_blank"; a.rel = "noopener noreferrer"; head.append(a); }
  box.append(head);
  const fields = [];
  const field = (rows) => { const t = el("textarea"); t.rows = rows; t.maxLength = 20000; t.placeholder = "Your answer"; fields.push(t); return t; };
  if (w.questions && w.questions.length) {
    box.append(el("b", "", w.questions.length === 1 ? "Triage asks" : "Triage asks " + w.questions.length + " questions"));
    for (const q of w.questions) { const d = el("div", "q"); d.append(md("item", q), field(3)); box.append(d); }
  } else {
    const d = el("div", "q"); d.append(md("item", w.note || "It needs you: see the issue."), field(4)); box.append(d);
  }
  if (j.answers.length) {
    box.append(el("span", "muted small", "On the issue since it asked:"));
    for (const c of j.answers) { const d = md("item user", c.body); d.prepend(el("div", "muted small", c.author)); box.append(d); }
  }
  const fullBox = el("label", "full"); const full = el("input"); full.type = "checkbox"; full.checked = true;
  fullBox.append(full, el("span", "", "Fully answered: it carries on (removes sc:needs-human)"));
  const go = el("button", "primary"); const err = el("span", "err small");
  const label = () => { const any = fields.some((t) => t.value.trim()); go.textContent = full.checked ? (any ? "Send & carry on" : "Carry on") : "Send answer"; go.disabled = !full.checked && !any; };
  fields.forEach((t) => (t.oninput = label)); full.onchange = label; label();
  const opts = el("div", "opts"); opts.append(go);
  box.append(fullBox, opts, err);
  m.replaceChildren(box);
  go.onclick = async () => {
    go.disabled = true; err.textContent = ""; const was = go.textContent; go.textContent = "Sending…";
    try {
      const r = await api("wish/answer", { key, answers: fields.map((t) => t.value), fullyAnswered: full.checked });
      const done = el("div", "wish");
      done.append(el("b", "", r.message));
      const o = el("div", "opts"); const back = el("button", "primary", "Done"); back.onclick = () => history.back(); o.append(back); done.append(o);
      m.replaceChildren(done);
    } catch (e) { err.textContent = e.message; go.textContent = was; go.disabled = false; }
  };
}

// **bold** and code in backticks, as elements (never as HTML). No backslashes: this is a template string.
function md(cls, text) {
  const d = el("div", cls);
  const tick = String.fromCharCode(96);
  const re = new RegExp("([*][*][^*]+[*][*]|" + tick + "[^" + tick + "]+" + tick + ")");
  for (const part of String(text).split(re)) {
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) d.append(el("b", "", part.slice(2, -2)));
    else if (part.length > 2 && part[0] === tick && part.endsWith(tick)) d.append(el("code", "", part.slice(1, -1)));
    else if (part) d.append(document.createTextNode(part));
  }
  return d;
}
const toolLine = (i) => { const inp = i.input || {}; const s = inp.command || inp.file_path || inp.path || inp.pattern || inp.url || inp.description || ""; return "🔧 " + i.name + (s ? " " + String(s) : ""); };
const SHOW_KEY = "superconductor-chat-show";
const SHOW_OPTIONS = [
  ["notes", "Progress notes", "What the agent says between steps (its last message of a turn is always shown)"],
  ["thinking", "Thinking", "The agent's reasoning"],
  ["tools", "Tool calls", "Commands run, files read and edited, searches"],
];
// One choice for all chats, kept on this phone (as on the desktop); the default is everything.
const getShow = () => { try { const s = JSON.parse(localStorage.getItem(SHOW_KEY) || "{}"); return { notes: s.notes !== false, thinking: s.thinking !== false, tools: s.tools !== false }; } catch (e) { return { notes: true, thinking: true, tools: true }; } };
const setShow = (s) => { localStorage.setItem(SHOW_KEY, JSON.stringify(s)); if (chatId) showChat(chatId); };
const openTurns = new Set(); let showPanel = false;
const showQuery = () => { const s = getShow(); return "?notes=" + (s.notes ? 1 : 0) + "&thinking=" + (s.thinking ? 1 : 0) + "&tools=" + (s.tools ? 1 : 0) + (openTurns.size ? "&open=" + encodeURIComponent([...openTurns].join(",")) : ""); };
const hiddenSummary = (h) => {
  const parts = [h.tools && h.tools + " tool call" + (h.tools === 1 ? "" : "s"), h.notes && h.notes + " note" + (h.notes === 1 ? "" : "s"), h.thinking && h.thinking + " thought" + (h.thinking === 1 ? "" : "s")].filter(Boolean);
  return "··· " + (parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1] : parts[0]) + " hidden";
};
function showBar() {
  const s = getShow(); const on = SHOW_OPTIONS.filter((o) => s[o[0]]);
  const label = on.length === SHOW_OPTIONS.length ? "everything" : on.length ? "answers + " + on.map((o) => o[1].toLowerCase()).join(", ") : "answers";
  const box = el("div"); const bar = el("div", "showbar"); const b = el("button", "", "Show: " + label + " ▾");
  b.onclick = () => { showPanel = !showPanel; showChat(chatId); };
  bar.append(b); box.append(bar);
  if (showPanel) {
    const p = el("div", "showpanel");
    p.append(el("div", "muted small", "Always: your messages, the answers, and anything that needs you."));
    for (const o of SHOW_OPTIONS) {
      const l = el("label"); l.title = o[2]; const c = el("input"); c.type = "checkbox"; c.checked = s[o[0]];
      c.onchange = () => setShow({ ...s, [o[0]]: c.checked });
      l.append(c, el("span", "", o[1])); p.append(l);
    }
    const r = el("div", "opts");
    const a = el("button", "", "Answers only"); a.onclick = () => setShow({ notes: false, thinking: false, tools: false });
    const e = el("button", "", "Everything"); e.onclick = () => setShow({ notes: true, thinking: true, tools: true });
    r.append(a, e); p.append(r); box.append(p);
  }
  return box;
}
async function showChat(id) {
  const c = overview.chats.find((x) => x.id === id) || auditionChatOf(id);
  if (!c) { chatId = null; return showHome(); }
  $("tabs").hidden = true; $("desk").hidden = true; $("hall").hidden = true;
  const v = await api("chats/" + id + showQuery());
  const f = overview.features.find((x) => x.id === c.featureId);
  $("title").textContent = (c.repo ? c.repo + " · " : "") + c.title;
  $("back").hidden = false; $("stop").hidden = !v.running; $("composer").hidden = false;
  $("text").placeholder = "Message " + c.agent + (v.running ? " (queued until it is done)" : "") + "…";
  const m = $("main"); const atEnd = window.innerHeight + window.scrollY >= document.body.scrollHeight - 80;
  m.replaceChildren();
  if (f) m.append(featureHeading(f), featureBar(f, false));
  if (f && f.pane === "chats") m.append(closingChat && closingChat.id === f.id ? closeChatPanel(f) : closeChatButton(f));
  waitingWishes().filter((w) => w.featureId === c.featureId).forEach((w) => m.append(wishRow(w, true)));
  m.append(showBar());
  // The server has already filtered, so hidden steps do not take the place of answers in the last 80.
  for (const i of v.items.slice(-80)) {
    if (i.kind === "hidden") { const b = el("button", "hidden-steps", hiddenSummary(i)); b.onclick = () => { openTurns.add(i.turn); showChat(id); }; m.append(b); }
    else if (i.kind === "user") m.append(el("div", "item user", i.text));
    else if (i.kind === "text") m.append(md("item", i.text));
    else if (i.kind === "tool") m.append(el("div", "item tool" + (i.result && i.result.isError ? " err" : ""), toolLine(i)));
    else if (i.kind === "error") m.append(el("div", "item err", "⚠ " + i.text));
    else if (i.kind === "result" && !i.ok) m.append(el("div", "item err", "✗ " + (i.error || "failed")));
    else if (i.kind === "result") m.append(el("div", "item muted small", "Done · " + Math.round(i.durationMs / 1000) + " s"));
    else if (i.kind === "proposal") m.append(el("div", "item muted", "📦 Proposed repos: " + i.repos.map((r) => r.name).join(", ") + (i.answer ? "" : " (answer in Superconductor)")));
    else if (i.kind === "site_ask") m.append(el("div", "item muted", "🌐 Asks to open " + i.site + (i.answered ? (i.answer ? " (allowed)" : " (not allowed)") : " (answer in Superconductor)")));
    else if (i.kind === "permission") {
      const own = (i.tool === "Push" || i.tool === "CreatePr") && i.input && i.input.details; const a = el("div", "item ask"); a.append(el("b", "", "May it use " + i.tool + "?"), el("div", "tool", own ? i.input.description : JSON.stringify(i.input).slice(0, 300)));
      if (own) { const d = el("div", "tool", i.input.details + (i.reason ? "\\n\\n" + i.reason : "")); d.style.whiteSpace = "pre-wrap"; a.append(d); }
      if (i.answer === undefined) {
        const o = el("div", "opts");
        for (const [label, ans] of [["Allow", "allow"], ["Always", "always"], ["Deny", "deny"]]) { if (i.once && ans === "always") continue; const b = el("button", ans === "deny" ? "danger" : "primary", label); b.onclick = () => api("chats/" + id + "/permission", { id: i.id, answer: ans }).then(refresh); o.append(b); }
        a.append(o);
      } else a.append(el("div", "muted small", i.answer ? "allowed" : "denied"));
      m.append(a);
    } else if (i.kind === "question") {
      const a = el("div", "item ask"); const chosen = {};
      for (const q of i.questions) {
        a.append(el("b", "", q.question));
        const o = el("div", "opts");
        for (const op of q.options) {
          const b = el("button", "", op.label); b.title = op.description || "";
          if (i.answered) b.disabled = true;
          b.onclick = () => {
            if (q.multiSelect) { const s = new Set((chosen[q.question] || "").split(", ").filter(Boolean)); s.has(op.label) ? s.delete(op.label) : s.add(op.label); chosen[q.question] = [...s].join(", "); b.className = s.has(op.label) ? "primary" : ""; }
            else { chosen[q.question] = op.label; [...o.children].forEach((x) => x.className = ""); b.className = "primary"; }
          };
          o.append(b);
        }
        a.append(o);
      }
      if (!i.answered) { const send = el("button", "primary", "Answer"); send.onclick = () => api("chats/" + id + "/question", { id: i.id, answers: chosen }).then(refresh); a.append(el("div", "opts")); a.lastChild.append(send); }
      else a.append(el("div", "muted small", "answered" + (i.answers ? ": " + Object.values(i.answers).join("; ") : "")));
      m.append(a);
    }
  }
  if (v.draft) m.append(el("div", "item " + (v.draft.kind === "thinking" ? "thinking" : ""), v.draft.text));
  else if (v.running) m.append(el("div", "item thinking", c.agent + " is working…"));
  v.queued.forEach((q) => m.append(el("div", "item user muted", "queued: " + q)));
  if (atEnd) window.scrollTo(0, document.body.scrollHeight);
}

$("back").onclick = () => history.back();
// The desktop layout (the desktop's own UI, served under desk/): offered on a wide screen, and remembered on this
// device, so Offstage opens in it from then on (its 📱 Phone layout comes back here with ?layout=phone).
const LAYOUT = "sc-remote-layout";
const wide = matchMedia("(min-width: 700px)");
wide.addEventListener("change", () => { if (onHome()) showHome(); });
$("desk").onclick = () => { try { localStorage.setItem(LAYOUT, "desk"); } catch (e) {} location.href = "desk/"; };
window.onpopstate = (e) => {
  chatId = (e.state && e.state.chatId) || null;
  if (e.state && PANES.includes(e.state.tab)) { tab = e.state.tab; try { localStorage.setItem(TAB, tab); } catch (x) {} }
  featureView = (e.state && e.state.feature) || null; retireFor = null; closingChat = null;
  audView = (e.state && e.state.audition) || null;
  if (e.state && e.state.wish) return showWish();
  if (e.state && e.state.newFeature) return showNewFeature();
  if (e.state && e.state.wishes) return showWishes();
  if (e.state && e.state.answer) return showAnswer(e.state.answer);
  wishing = false; answering = null; refresh();
};
$("stop").onclick = () => chatId && api("chats/" + chatId + "/stop", {}).then(refresh);
$("sendBtn").onclick = async () => {
  const t = $("text").value.trim(); if (!t || !chatId) return;
  try { await api("chats/" + chatId + "/send", { text: t }); $("text").value = ""; $("text").rows = 1; refresh(); } catch (e) { alert(e.message); }
};
$("text").oninput = () => { $("text").rows = Math.min(8, $("text").value.split("\\n").length); };
if (/[?&]layout=phone/.test(location.search)) { try { localStorage.setItem(LAYOUT, "phone"); } catch (e) {} history.replaceState(null, "", location.pathname); }
const wantsDesk = () => { try { return localStorage.getItem(LAYOUT) === "desk"; } catch (e) { return false; } };
fetch("api/overview").then((r) => (r.status === 401 && fromQr ? pairFromQr() : r.ok && wantsDesk() && !fromLink ? location.replace("desk/") : start()));
</script></body></html>`;
