// Draws a Stream Deck's keys, strip and dials on a canvas, for a deck on USB and the one on screen alike. Everything is
// laid out on a key of 96 × 96 and scaled to the deck's own.
import type { DeckDial, DeckFace, DeckInfoFace, DeckSign, DeckState, DeckStripFace } from "../../../shared/deck.ts";
import { READ } from "../../../shared/deckitems.ts";
import { signNodes } from "../../../shared/instruments.ts";
import { hueColor, pictureNodes } from "../../../shared/pictures.ts";
import type { PictureNode } from "../../../shared/pictures-data.ts";

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const SIDE = 96;
const FONT = `"Helvetica Neue", "Segoe UI", Arial, "Liberation Sans", sans-serif`;
/** What is around the plate: full colours, never a plate's tint; what does not call for you is on the page's ground. */
const AROUND = { needs: "#e5141f", failing: "#ff8a00", review: "#1668ff" } as const;
const aroundOf = (s: DeckState): string | undefined => (s === "needs" || s === "failing" || s === "review" ? AROUND[s] : undefined);
const TONE = { ok: "#2fae62", warn: "#f0b400", bad: "#ff4a4f", off: "#5c5c5c" } as const;
const REPO_TONE = { none: "#555555", open: "#2fae62", waiting: "#d6a400", failing: "#ff8a00", merged: "#8957e5" } as const;

/** The light round a working key takes so many steps for one round: each a picture sent to the deck, kept for the next round. */
export const STEPS = 12;
export const STEP_MS = 160;
/** The pulse of a key that asks: dimmed every other half second. */
export const PULSE_EVERY = 3;
/** Whether a face moves now: it is drawn again at every step. */
export const moves = (f: DeckFace, now: number): boolean =>
  (f.t === "control" && f.glow?.blink !== undefined && now < f.glow.blink) ||
  (f.t === "feature" && (Boolean(f.busy) || f.state === "working" || Boolean(f.picked) || (f.pulse !== undefined && now < f.pulse)));

function paths(nodes: PictureNode[]): Path2D {
  const out = new Path2D();
  for (const [tag, a] of nodes) {
    const n = (k: string) => Number(a[k] ?? 0);
    const p = new Path2D(tag === "path" ? a.d : undefined);
    if (tag === "circle") p.arc(n("cx"), n("cy"), n("r"), 0, 7);
    else if (tag === "ellipse") p.ellipse(n("cx"), n("cy"), n("rx"), n("ry"), 0, 0, 7);
    else if (tag === "rect") p.roundRect(n("x"), n("y"), n("width"), n("height"), a.rx || a.ry ? Number(a.rx ?? a.ry) : 0);
    else if (tag === "line") {
      p.moveTo(n("x1"), n("y1"));
      p.lineTo(n("x2"), n("y2"));
    } else if (tag === "polyline" || tag === "polygon") {
      const xy = (a.points ?? "").trim().split(/[\s,]+/).map(Number);
      for (let i = 0; i + 1 < xy.length; i += 2) i ? p.lineTo(xy[i], xy[i + 1]) : p.moveTo(xy[i], xy[i + 1]);
      if (tag === "polygon") p.closePath();
    }
    out.addPath(p);
  }
  return out;
}
const kept = new Map<string, Path2D>();
function iconPath(name: string, nodes: () => PictureNode[]): Path2D {
  let p = kept.get(name);
  if (!p) kept.set(name, (p = paths(nodes())));
  return p;
}
function icon(c: Ctx, path: Path2D, x: number, y: number, size: number, color: string, width: number, alpha = 1): void {
  c.save();
  c.translate(x, y);
  c.scale(size / 24, size / 24);
  c.globalAlpha = alpha;
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.stroke(path);
  c.restore();
}
const picture = (name: string) => iconPath(`p:${name}`, () => pictureNodes(name));
const sign = (name: DeckSign): Path2D => {
  return iconPath(`d:${name}`, () => signNodes(name));
};

/** A line of text, made smaller (and at last cut) until it fits. */
function text(c: Ctx, s: string, x: number, y: number, size: number, color: string, weight: number, fit: number, align: CanvasTextAlign = "center"): void {
  let px = size;
  c.fillStyle = color;
  c.textAlign = align;
  c.textBaseline = "alphabetic";
  const set = () => (c.font = `${weight} ${px}px ${FONT}`);
  set();
  while (c.measureText(s).width > fit && px > size * 0.75) {
    px -= 0.5;
    set();
  }
  let shown = s;
  while (shown.length > 1 && c.measureText(shown).width > fit) shown = `${shown.replace(/…$/, "").slice(0, -1)}…`;
  c.fillText(shown, x, y);
}
/** Words over lines that fit; null when they need more than `most`. */
function lines(c: Ctx, s: string, fit: number, most: number): string[] | null {
  const out: string[] = [];
  for (const w of s.split(/\s+/).filter(Boolean)) {
    const last = out.at(-1);
    if (last !== undefined && c.measureText(`${last} ${w}`).width <= fit) out[out.length - 1] = `${last} ${w}`;
    else if (c.measureText(w).width > fit) return null;
    else out.push(w);
  }
  return out.length <= most ? out : null;
}
function block(c: Ctx, s: string, top: number, bottom: number, color: string, weight: number): void {
  const high = bottom - top;
  for (let px = 16; px >= 8; px -= 0.5) {
    c.font = `${weight} ${px}px ${FONT}`;
    const l = lines(c, s, SIDE - 12, Math.floor(high / (px * 1.15)));
    if (!l && px > 8) continue;
    // At the smallest size a word may still be too wide: then it is cut into lines wherever it must be.
    const shown = l ?? (s.match(/.{1,16}/gu) ?? []).slice(0, Math.floor(high / (px * 1.15)));
    const y = top + (high - shown.length * px * 1.15) / 2 + px * 0.92;
    c.fillStyle = color;
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    shown.forEach((t, i) => c.fillText(t, SIDE / 2, y + i * px * 1.15));
    return;
  }
}
const round = (c: Ctx, x: number, y: number, w: number, h: number, r: number) => {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
};
/** `grow`: 1 is the usual size. */
function badge(c: Ctx, s: string, bg: string, color: string, grow = 1): void {
  const h = 24 * grow;
  c.font = `800 ${16 * grow}px ${FONT}`;
  const w = Math.max(h, c.measureText(s).width + 12 * grow);
  c.fillStyle = bg;
  round(c, 90 - w, 6, w, h, h / 2);
  c.fill();
  c.fillStyle = color;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.fillText(s, 90 - w / 2, 6 + 17.5 * grow);
}
/** So much of a colour in another, and whether black is read better on it than white. */
function mixed(ground: string, color: string, much: number): { color: string; bright: boolean } {
  const part = (hex: string, i: number) => Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const [r, g, b] = [0, 1, 2].map((i) => Math.round(part(ground, i) * (1 - much) + part(color, i) * much));
  return { color: `rgb(${r} ${g} ${b})`, bright: r * 0.299 + g * 0.587 + b * 0.114 > 140 };
}

/** A piece of light running along the key's edge, at `at` (0..1) of its round. The edge is the whole key's, also of one that is not square. */
function light(c: Ctx, x: number, y: number, w: number, h: number, at: number, on: string, off: string): void {
  const r = 9;
  const around = 2 * (w + h) - 8 * r + 2 * Math.PI * r;
  round(c, x, y, w, h, r);
  c.lineCap = "round";
  c.strokeStyle = off;
  c.lineWidth = 4;
  c.stroke();
  c.strokeStyle = on;
  c.lineWidth = 5;
  c.setLineDash([around / 4, (around * 3) / 4]);
  c.lineDashOffset = -at * around;
  c.stroke();
  c.setLineDash([]);
}

const inkOf = (f: DeckInfoFace): string => (f.tone === "off" ? "#8a8a8a" : f.lit && f.tone ? TONE[f.tone] : "#fff");
/** The value of a piece of news: as large as it fits, over its base line; what is too long even then is cut. */
function news(c: Ctx, s: string, x: number, y: number, size: number, color: string, fit: number, align: CanvasTextAlign): void {
  let px = size;
  c.font = `700 ${px}px ${FONT}`;
  const wide = c.measureText(s).width;
  // Never smaller than can be read from the chair; then a long one stands a little higher, in the middle of its room.
  if (wide > fit) px = Math.max(size * 0.45, Math.floor((size * fit) / wide));
  text(c, s, x, y - (size - px) * 0.3, px, color, 700, fit, align);
}
/** How full something is. */
function meter(c: Ctx, x: number, y: number, w: number, h: number, at: number, tone?: DeckInfoFace["tone"]): void {
  c.fillStyle = "#4a4a4a";
  round(c, x, y, w, h, h / 2);
  c.fill();
  c.fillStyle = tone ? TONE[tone] : "#fff";
  round(c, x, y, Math.max(h, w * Math.max(0, Math.min(1, at))), h, h / 2);
  c.fill();
}

/** Draws a face over the whole of a w × h key. `step`: where moving ones are in their round; `ground`: the page's (pageGround). */
export function drawKey(c: Ctx, w: number, h: number, f: DeckFace, step: number, now: number, ground = "#000000"): void {
  const scale = Math.min(w, h) / SIDE;
  // The key's edges, in the units everything is laid out in (a wide key has room beside the square).
  const left = (SIDE - w / scale) / 2;
  const top = (SIDE - h / scale) / 2;
  c.save();
  c.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
  const fill = (color: string) => {
    c.fillStyle = color;
    c.fillRect(left, top, w / scale, h / scale);
  };
  // What is dark on black needs a little more light on a page with a ground of its own.
  const home = ground === "#000000";
  const faint = home ? "#5c5c5c" : "#7c7c7c";
  if (f.t === "blank") fill(ground);
  else if (f.t === "empty") {
    fill(ground);
    c.strokeStyle = home ? "#3a3a3a" : "#5c5c5c";
    c.lineWidth = 3;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(48, 40);
    c.lineTo(48, 56);
    c.moveTo(40, 48);
    c.lineTo(56, 48);
    c.stroke();
  } else if (f.t === "feature") {
    const pulsing = f.pulse !== undefined && now < f.pulse && Math.floor(step / PULSE_EVERY) % 2 === 1;
    const around = aroundOf(f.state);
    // Lit: its page is shown. The sign still says how it is.
    fill(f.on ? "#f2f2f2" : pulsing ? "#6d0a10" : (around ?? ground));
    const calls = around !== undefined;
    const lit = calls || f.state === "working";
    if (f.picked) light(c, left + 3, top + 3, w / scale - 6, h / scale - 6, step / STEPS, "#ffffff", "#ffffff");
    else if (f.busy || f.state === "working") light(c, left + 3, top + 3, w / scale - 6, h / scale - 6, step / STEPS, f.on ? "#1668ff" : "#ffffff", f.on ? "#c4c4c4" : calls ? "#00000055" : home ? "#3a3a3a" : "#555555");
    const tint = hueColor(f.hue);
    const r = f.chat ? 27 : 13;
    if (lit || f.on) {
      c.fillStyle = "#000";
      round(c, 19, 7, 58, 58, r + 2);
      c.fill();
      c.fillStyle = tint;
      round(c, 21, 9, 54, 54, r);
      c.fill();
      icon(c, picture(f.icon), 30, 18, 36, "#141414", 2.3);
    } else {
      c.fillStyle = "#1b1b1b";
      round(c, 22, 10, 52, 52, r - 1);
      c.fill();
      c.globalAlpha = f.state === "asleep" ? 0.35 : 0.6;
      c.strokeStyle = tint;
      c.lineWidth = 1.5;
      c.stroke();
      c.globalAlpha = 1;
      icon(c, picture(f.icon), 30, 18, 36, tint, 2.1, f.state === "asleep" ? 0.45 : 0.9);
    }
    // White on orange is hard to read from a distance.
    const ink = f.on || f.state === "failing" ? "#000" : "#fff";
    if (around) {
      c.fillStyle = f.on ? around : "#fff";
      c.beginPath();
      c.arc(78, 17, 13, 0, 7);
      c.fill();
      const mark = f.state === "failing" ? "#000" : f.on ? "#fff" : around;
      if (f.state === "review") icon(c, sign("eye"), 68.5, 7.5, 19, mark, 2.8);
      else text(c, f.state === "needs" ? "?" : "!", 78, 23.5, 19, mark, 900, 24);
    }
    if (f.held && !around) {
      // Where a call for you would be, which comes first; the picture stays as it is known.
      c.fillStyle = "#ffc65c";
      c.beginPath();
      c.arc(78, 17, 13, 0, 7);
      c.fill();
      c.fillStyle = "#000";
      for (const x of [72.5, 79.5]) {
        round(c, x, 10.5, 4, 13, 1);
        c.fill();
      }
    }
    if (f.on) text(c, f.label, 48, 80, 13, "#000", 800, 84);
    else if (f.open) {
      c.fillStyle = "#fff";
      round(c, 7, 67, 82, 17, 4);
      c.fill();
      text(c, f.label, 48, 80, 13, "#000", 800, 78);
    } else text(c, f.label, 48, 80, 13, f.state === "done" ? "#c9c9c9" : f.state === "asleep" ? "#7d7d7d" : ink, 700, 84);
    if (f.stage !== undefined)
      for (let i = 0; i < 4; i++) {
        c.globalAlpha = i < f.stage ? 1 : 0.25;
        c.fillStyle = ink;
        round(c, 20 + i * 14.5, 87.5, 12.5, 3.5, 1.7);
        c.fill();
      }
    c.globalAlpha = 1;
  } else if (f.t === "control" && f.glow) {
    // News: in its colour, with its number large; blinking, the colours change places.
    const { level, color, blink } = f.glow;
    const at = mixed(ground, color, level);
    const swap = blink !== undefined && now < blink && Math.floor(step / PULSE_EVERY) % 2 === 1;
    const [bg, ink] = [at.color, at.bright ? "#000" : "#fff"];
    fill(swap ? ink : bg);
    const on = swap ? bg : ink;
    icon(c, sign(f.icon), 30 - 21 * level, 16, 36, on, 1.9 + level * 0.6);
    text(c, f.label, 48, 76, 13, on, 800, 86);
    if (f.sub) text(c, f.sub, 48, 90, 11.5, on, 700, 86);
    if (f.badge) badge(c, f.badge, on, swap ? ink : bg, 1 + level * 0.75);
  } else if (f.t === "control") {
    const all = f.hot === "all";
    fill(all ? AROUND.needs : f.on ? "#f2f2f2" : ground);
    const ink = f.on ? "#000" : f.dim ? faint : "#fff";
    icon(c, sign(f.icon), 30, 16, 36, (!f.on && f.tint) || ink, 1.9);
    text(c, f.label, 48, 76, 13, ink, 600, 86);
    if (f.sub) text(c, f.sub, 48, 90, 10.5, f.on ? "#333" : all ? "#fff" : f.dim ? faint : "#a5a5a5", 500, 86);
    if (f.badge) badge(c, f.badge, f.hot === "badge" ? AROUND.needs : f.on ? "#000" : "#fff", f.hot === "badge" || f.on ? "#fff" : "#000");
  } else if (f.t === "text") {
    const [bg, ink] = { said: [ground, "#ddd"], choice: [home ? "#33363b" : "#4a4e55", "#fff"], chosen: ["#f2f2f2", "#000"], sure: ["#fff", "#000"] }[f.tone];
    fill(bg);
    if (f.num !== undefined) text(c, String(f.num), 10, 24, 18, ink, 900, 30, "left");
    block(c, f.text, f.num === undefined ? 6 : 28, 90, ink, 700);
    if (f.cur) {
      c.strokeStyle = f.tone === "chosen" ? AROUND.review : "#fff";
      c.lineWidth = 5;
      round(c, left + 3.5, top + 3.5, w / scale - 7, h / scale - 7, 9);
      c.stroke();
    }
  } else if (f.t === "info") {
    fill(ground);
    const w0 = w / scale;
    if (f.tone) {
      c.fillStyle = TONE[f.tone];
      c.fillRect(left, top, w0, 6 - top);
    }
    text(c, f.label, 48, 25, 11.5, "#b5b5b5", 600, 88);
    news(c, f.value, 48, 58, 32, inkOf(f), 88, "center");
    if (f.sub) text(c, f.sub, 48, 77, 10.5, "#a5a5a5", 500, 88);
    if (f.at !== undefined) meter(c, 8, 85, 80, 5, f.at, f.tone);
  } else {
    fill(ground);
    c.fillStyle = REPO_TONE[f.tone];
    c.fillRect(left, top, w / scale, 10 - top);
    block(c, f.name, 14, 58, "#fff", 700);
    text(c, f.pr, 48, 74, 13, "#fff", 800, 86);
    if (f.sub) text(c, f.sub, 48, 89, 10.5, "#a5a5a5", 500, 86);
  }
  c.restore();
}

/** What a dial is for, on its part of the strip over it. */
export function drawDial(c: Ctx, x: number, w: number, h: number, d: DeckDial): void {
  c.save();
  c.translate(x, 0);
  c.scale(h / 100, h / 100);
  const wide = (w * 100) / h;
  c.fillStyle = d.hot && !d.badge ? AROUND.needs : "#000";
  c.fillRect(0, 0, wide, 100);
  c.fillStyle = "#2a2a2a";
  c.fillRect(wide - 1, 18, 1, 64);
  const ink = d.dim ? "#5c5c5c" : "#fff";
  icon(c, sign(d.icon), 16, 28, 44, ink, 1.9);
  text(c, d.label, 74, d.sub ? 48 : 58, 24, ink, 700, wide - 84, "left");
  if (d.sub) text(c, d.sub, 74, 74, 17, d.dim ? "#5c5c5c" : "#a5a5a5", 500, wide - 84, "left");
  if (d.badge) {
    c.fillStyle = d.hot ? AROUND.needs : "#fff";
    c.beginPath();
    c.arc(56, 26, 15, 0, 7);
    c.fill();
    text(c, d.badge, 56, 32.5, 18, d.hot ? "#fff" : "#000", 800, 26);
  }
  c.restore();
}

/** A part of the strip: the name of its dial, or something to read over all of its width. */
export function drawPart(c: Ctx, x: number, w: number, h: number, f: DeckStripFace): void {
  if (f.t === "dial") return drawDial(c, x, w, h, f);
  c.save();
  c.translate(x, 0);
  c.scale(h / 100, h / 100);
  const wide = (w * 100) / h;
  if (f.t === "info") {
    c.fillStyle = f.tone === "bad" ? "#4a0a0e" : "#000";
    c.fillRect(0, 0, wide, 100);
    if (f.tone && f.tone !== "off") {
      c.fillStyle = TONE[f.tone];
      c.fillRect(0, 14, 5, 72);
    }
    const fit = wide - 24;
    text(c, f.label, 14, 25, 16, "#b5b5b5", 600, fit, "left");
    news(c, f.value, 14, 63, 38, inkOf(f), fit, "left");
    if (f.sub) text(c, f.sub, 14, f.at === undefined ? 86 : 82, 15, "#a5a5a5", 500, fit, "left");
    if (f.at !== undefined) meter(c, 14, 90, fit, 5, f.at, f.tone);
    c.fillStyle = "#2a2a2a";
    c.fillRect(wide - 1, 18, 1, 64);
    c.restore();
    return;
  }
  c.fillStyle = f.tone === "ask" ? AROUND.needs : "#000";
  c.fillRect(0, 0, wide, 100);
  const room = wide - 2 * READ.side;
  const ink = f.tone === "dim" ? "#7d7d7d" : "#fff";
  const high = f.sub ? 66 : 96;
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  // As large as it fits; at the smallest, what is too much is cut.
  for (let px = 34; px >= READ.px; px--) {
    c.font = `700 ${px}px ${FONT}`;
    const most = Math.min(READ.lines, Math.floor(high / (px * 1.18)));
    let l = lines(c, f.text, room, most);
    if (!l && px > READ.px) continue;
    if (!l) {
      l = [];
      let rest = f.text;
      while (rest && l.length < most) {
        let n = rest.length;
        while (n > 1 && c.measureText(rest.slice(0, n)).width > room) n--;
        const cut = n < rest.length ? rest.lastIndexOf(" ", n) : -1;
        if (cut > n / 2) n = cut;
        l.push(rest.slice(0, n).trim());
        rest = rest.slice(n).trim();
      }
      if (rest) l[l.length - 1] = `${l[l.length - 1].slice(0, -2)}…`;
    }
    const y = (high - l.length * px * 1.18) / 2 + px * 0.95 + 2;
    c.fillStyle = ink;
    l.forEach((t, i) => c.fillText(t, READ.side, y + i * px * 1.18));
    break;
  }
  if (f.sub) text(c, f.sub, READ.side, 82, 17, f.tone === "ask" ? "#fff" : "#a5a5a5", 500, room, "left");
  if (f.at !== undefined) {
    c.fillStyle = "#333";
    c.fillRect(READ.side, 92, room, 4);
    c.fillStyle = "#fff";
    c.fillRect(READ.side, 92, room * Math.max(0, Math.min(1, f.at)), 4);
  }
  c.fillStyle = "#2a2a2a";
  c.fillRect(wide - 1, 18, 1, 64);
  c.restore();
}
/** A whole strip, its parts side by side. */
export function drawStrip(c: Ctx, w: number, h: number, parts: { face: DeckStripFace; wide: number }[]): void {
  const room = parts.reduce((n, p) => n + p.wide, 0) || 1;
  c.fillStyle = "#000";
  c.fillRect(0, 0, w, h);
  let from = 0;
  for (const p of parts) {
    drawPart(c, (from * w) / room, (p.wide * w) / room, h, p.face);
    from += p.wide;
  }
}
/** A key in words. */
export function keyWords(face: DeckFace, tip?: string): string {
  const own = face.t === "info" ? [`${face.label}: ${face.value}`, face.sub].filter(Boolean).join(", ") : face.t === "control" ? [face.label, face.sub, face.badge].filter(Boolean).join(", ") : face.t === "text" ? face.text : face.t === "repo" ? `${face.name}, ${face.pr}` : "";
  return face.t === "feature" ? `${tip ?? face.label} (${face.state})` : tip && own && tip !== own ? `${own}: ${tip}` : (tip ?? own);
}
