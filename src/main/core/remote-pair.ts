// The page an unpaired device gets at Offstage's address (core/remote.ts): it pairs, and nothing else. Offstage itself
// (phone/, desk/) is the built renderer, served to paired devices only. Its elements are fixed and what it writes is
// text: it has no way to make markup.
import { COLOR_SCHEMES, type ColorScheme } from "../../shared/types.ts";

/** One look, as styles.css: [--bg, --card, --text, --muted, --border, --accent]. test/colorschemes.test.ts keeps them equal. */
type Palette = [string, string, string, string, string, string];
const VARS = ["bg", "card", "text", "muted", "border", "accent"];
const WIN311: Palette = ["#c0c0c0", "#ffffff", "#000000", "#404040", "#808080", "#000080"];
const PALETTES: Record<ColorScheme, [light: Palette, dark: Palette]> = {
  ember: [["#f7f5f2", "#ffffff", "#22201d", "#7a746c", "#ddd6cd", "#b5452f"], ["#1c1b1a", "#2b2926", "#ece8e2", "#9b948a", "#3a3733", "#e0674d"]],
  ocean: [["#f2f5f8", "#ffffff", "#1b2530", "#5f6d7c", "#d0d9e2", "#2b62b8"], ["#161b21", "#222a33", "#e3e9ef", "#8d9aa8", "#333e4a", "#3c73cc"]],
  forest: [["#f3f6f2", "#ffffff", "#1d261f", "#63705f", "#d3ddd0", "#4a7020"], ["#171c18", "#252c26", "#e4ebe4", "#91a092", "#364036", "#558125"]],
  amber: [["#f8f4ec", "#fffdf8", "#2a2216", "#766953", "#e0d4bd", "#a35a00"], ["#1d1a14", "#2c2720", "#efe8da", "#a09580", "#3e372b", "#ad620d"]],
  rose: [["#faf4f5", "#ffffff", "#2a1f22", "#7a666b", "#e6d3d8", "#b0365f"], ["#1e191b", "#2e2629", "#f0e6e9", "#a3929a", "#40353a", "#cb4171"]],
  slate: [["#f4f5f6", "#ffffff", "#1f2326", "#676d73", "#d6dade", "#0f7474"], ["#18191b", "#26282b", "#e6e8ea", "#969ba1", "#383b3f", "#148282"]],
  win311: [WIN311, WIN311], // light only
};
const vars = (p: Palette) => p.map((v, i) => `--${VARS[i]}:${v};`).join(" ");
/** As styles.css: data-theme="dark" / "light" force a mode, none follows the device. */
const PALETTE_CSS = COLOR_SCHEMES.flatMap(({ id }) => {
  const root = id === "ember" ? ":root" : `:root[data-scheme="${id}"]`;
  const [light, dark] = PALETTES[id];
  return [`${root} { ${vars(light)} }`, `${root}[data-theme="dark"] { ${vars(dark)} }`, `@media (prefers-color-scheme: dark) { ${root}:not([data-theme="light"]) { ${vars(dark)} } }`];
}).join("\n");

const PAGE = `<!doctype html>
<html lang="en"{{LOOK}}><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1">
<meta name="color-scheme" content="{{COLOR_SCHEME}}"><title>Offstage · {{HOST}}</title>
<meta name="apple-mobile-web-app-title" content="Offstage"><meta name="application-name" content="Offstage">
<style>
${PALETTE_CSS}
* { box-sizing:border-box; }
body { margin:0; padding:env(safe-area-inset-top) 16px env(safe-area-inset-bottom); font:15px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background:var(--bg); color:var(--text); }
form { max-width:380px; margin:40px auto; display:flex; flex-direction:column; gap:12px; }
h1 { font-size:20px; margin:0; } .muted { color:var(--muted); font-size:13px; }
input, button { font:inherit; font-size:16px; min-height:44px; padding:8px 12px; border:1px solid var(--border); border-radius:10px; background:var(--card); color:var(--text); }
button { background:var(--accent); border-color:var(--accent); color:#fff; }
[data-scheme="win311"] :is(input, button) { border-radius:0; }
</style></head>
<body><form id="pair">
<h1>Offstage</h1><span class="muted">{{HOST}}</span>
<b>Pair this device</b>
<span class="muted">In Superconductor: Configure → System → Remote access → Pair a device. Type the code it shows.</span>
<input id="code" inputmode="numeric" autocomplete="one-time-code" placeholder="6-digit code" aria-label="6-digit code">
<input id="name" placeholder="Name of this device (e.g. My phone)" aria-label="Name of this device">
<button id="go">Pair</button><span id="err" role="alert"></span>
</form>
<script>
const $ = (id) => document.getElementById(id);
// The QR code's link carries the code in the #fragment (never sent to a server): paired at once, and dropped from the address.
const fromQr = (/[#&]pair=([0-9]{6})/.exec(location.hash) || [])[1];
// A link to one chat (a pager's) goes on to it once paired.
const chat = (/[#&]chat=([A-Za-z0-9_-]{1,100})/.exec(location.hash) || [])[1];
const deviceName = () => /iPhone/.test(navigator.userAgent) ? "iPhone" : /iPad/.test(navigator.userAgent) ? "iPad" : /Android/.test(navigator.userAgent) ? "Android phone" : "Browser";
async function pair(code, name) {
  $("err").textContent = "";
  try {
    const r = await fetch("api/pair", { method: "POST", headers: { "content-type": "application/json", "x-superconductor": "1" }, body: JSON.stringify({ code, name }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || r.statusText);
    location.replace("phone/" + location.search + (chat ? "#chat=" + chat : ""));
  } catch (e) { $("err").textContent = e.message; }
}
$("pair").onsubmit = (e) => { e.preventDefault(); void pair($("code").value.trim(), $("name").value); };
if (fromQr) { history.replaceState(null, "", location.pathname + location.search + (chat ? "#chat=" + chat : "")); void pair(fromQr, deviceName()); }
</script></body></html>`;

/** `host` and the look's attributes come cleaned from remote.ts (known ids, no markup characters). */
export const pairPage = (p: { host: string; lookAttrs: string; colorScheme: string }): string =>
  PAGE.replaceAll("{{HOST}}", p.host).replace("{{LOOK}}", p.lookAttrs).replace("{{COLOR_SCHEME}}", p.colorScheme);
