// The Stream Deck (docs/DECISIONS.md, 406): what is on each key of a deck of any size, and what a press does. Pure:
// the main process feeds it what it knows (core/deck.ts) and the deck's windows draw the faces (renderer/src/deck/).
//
// The plate on a key says which feature it is (its picture, always the same), what is around the plate says how it is
// (attention.ts). A page is the body (features, or a page about one) and the control keys, which stay on every page and
// act on the feature open in the window.
import { type AttentionState } from "./attention.ts";
import type { DeckIcon } from "./deck-icons.ts";
import type { PictureHue } from "./pictures.ts";

// ---- The decks ----

export type DeckModelId = "mini" | "neo" | "plus" | "mk2" | "xl" | "plus-xl" | "studio";
export type DeckModel = {
  id: DeckModelId;
  label: string;
  cols: number;
  rows: number;
  /** A key's picture, in pixels. */
  key: { w: number; h: number };
  dials: number;
  /** The screen under the keys: a touch strip over the dials, or the Neo's small one between its two touch points. */
  strip?: { w: number; h: number };
  touchPoints?: true;
};
export const DECK_MODELS: readonly DeckModel[] = [
  { id: "mini", label: "Mini (3 × 2)", cols: 3, rows: 2, key: { w: 80, h: 80 }, dials: 0 },
  { id: "neo", label: "Neo (4 × 2)", cols: 4, rows: 2, key: { w: 96, h: 96 }, dials: 0, strip: { w: 248, h: 58 }, touchPoints: true },
  { id: "plus", label: "+ (4 × 2, 4 dials)", cols: 4, rows: 2, key: { w: 120, h: 120 }, dials: 4, strip: { w: 800, h: 100 } },
  { id: "mk2", label: "Stream Deck (5 × 3)", cols: 5, rows: 3, key: { w: 72, h: 72 }, dials: 0 },
  { id: "xl", label: "XL (8 × 4)", cols: 8, rows: 4, key: { w: 96, h: 96 }, dials: 0 },
  { id: "plus-xl", label: "+ XL (9 × 4, 6 dials)", cols: 9, rows: 4, key: { w: 112, h: 112 }, dials: 6, strip: { w: 1200, h: 100 } },
  { id: "studio", label: "Studio (16 × 2, 2 dials)", cols: 16, rows: 2, key: { w: 144, h: 112 }, dials: 2 },
];
export const isDeckModel = (x: unknown): x is DeckModelId => DECK_MODELS.some((m) => m.id === x);
export const deckModel = (id: DeckModelId): DeckModel => DECK_MODELS.find((m) => m.id === id) as DeckModel;

/** The model a USB deck is, by the name its library (@elgato-stream-deck) has for it; undefined for one without keys to draw on. */
export function modelOfUsb(id: string): DeckModelId | undefined {
  if (isDeckModel(id)) return id;
  if (id === "6-module") return "mini";
  if (id === "32-module") return "xl";
  if (id.startsWith("original") || id.startsWith("15-module")) return "mk2";
  return undefined;
}

type Control = "next" | "answer" | "talk" | "changes" | "run" | "step" | "new" | "back" | "more";
export type DeckLayout = {
  /** The keys of a page's body, in reading order, and how many of them make a row. */
  body: number[];
  width: number;
  controls: { key: number; id: Control }[];
};
/** Where things are on a deck: features first, the control keys last (on the Studio at the right), always the same places. */
export function deckLayout(m: DeckModel): DeckLayout {
  const all = Array.from({ length: m.cols * m.rows }, (_, i) => i);
  if (m.id === "studio") {
    const at = (row: number, from: number, to: number) => Array.from({ length: to - from }, (_, i) => row * m.cols + from + i);
    const ids: Control[] = ["next", "answer", "talk", "changes", "run", "step", "new", "more"];
    return { body: [...at(0, 0, 12), ...at(1, 0, 12)], width: 12, controls: [...at(0, 12, 16), ...at(1, 12, 16)].map((key, i) => ({ key, id: ids[i] })) };
  }
  const ids: Control[] = {
    mini: ["next", "more"] as Control[],
    neo: ["next", "more"] as Control[],
    // Its dials are the controls: every key is a feature.
    plus: [] as Control[],
    mk2: ["next", "answer", "talk", "step", "more"] as Control[],
    xl: ["next", "answer", "talk", "changes", "run", "step", "new", "more"] as Control[],
    "plus-xl": ["next", "answer", "talk", "changes", "run", "step", "new", "back", "more"] as Control[],
  }[m.id];
  const body = all.slice(0, all.length - ids.length);
  return { body, width: m.cols, controls: ids.map((id, i) => ({ key: body.length + i, id })) };
}

// ---- What is on a key ----

/** A feature's state on its key: the five of attention.ts, and "asleep" (paused, or waiting for a deploy). */
export type DeckState = AttentionState | "asleep";
export type DeckFace =
  | { t: "blank" }
  | { t: "empty" }
  | {
      t: "feature";
      icon: string;
      hue: PictureHue;
      chat?: true;
      label: string;
      state: DeckState;
      /** An agent works on it: the light runs round the key, whatever its state. */
      busy?: true;
      /** Pulses until then (epoch ms): it asked just now. */
      pulse?: number;
      /** How far it has come: 0 no PR, 1 PR open, 2 merged, 3 in test, 4 in prod. Absent for a chat. */
      stage?: number;
      /** Open in the window. */
      open?: true;
      /** Picked up, to be put on another key. */
      picked?: true;
    }
  | { t: "control"; icon: DeckIcon; label: string; sub?: string; badge?: string; /** The badge (or, "all", the key) calls for you. */ hot?: "badge" | "all"; on?: true; dim?: true }
  | { t: "text"; text: string; num?: number; tone: "said" | "choice" | "chosen" | "sure" }
  | { t: "repo"; name: string; pr: string; sub: string; tone: "none" | "open" | "waiting" | "failing" | "merged" };
export type DeckDial = { icon: DeckIcon; label: string; sub?: string; badge?: string; hot?: true; dim?: true };

/** What a press, a hold or a turn does. The first group is the deck's own (its page), the rest is done by the app. */
export type DeckDo =
  | { do: "page"; page: DeckPage; at?: number }
  | { do: "turn"; by: number }
  | { do: "pick"; slot: number }
  | { do: "drop"; slot: number }
  | { do: "arm"; what: string; then: DeckDo }
  | { do: "choose"; ask: string; question: number; option: string }
  | { do: "chosen"; ask: string; question: number }
  | { do: "put"; id: string; slot?: number }
  | { do: "takeOff"; id: string }
  | { do: "brightness"; by?: number }
  | { do: "open"; id: string; chat?: string }
  | { do: "step"; by: number }
  | { do: "next" }
  | { do: "talk"; on: boolean }
  /** A command for the window (renderer/src/commands.ts). `show`: it shows something there, so the window comes forward. */
  | { do: "window"; command: string; show?: true }
  | { do: "allow"; chat: string; ask: string; allow: boolean }
  | { do: "answer"; chat: string; ask: string; answers: Record<string, string> }
  | { do: "run"; id: string; on: boolean }
  | { do: "stop"; id: string }
  | { do: "url"; url: string }
  | { do: "hall" }
  | { do: "off" };

export type DeckKey = {
  face: DeckFace;
  /** On a press (on its release, when the key also has a `hold`). */
  tap?: DeckDo;
  /** On a press held for half a second. */
  hold?: DeckDo;
  /** On letting go of a key that acts while it is down (Talk). */
  up?: DeckDo;
  /** In words, for the deck on screen. */
  tip?: string;
};
export type DeckTurn = { face: DeckDial; left?: DeckDo; right?: DeckDo; tap?: DeckDo; up?: DeckDo };

// ---- What the deck knows ----

export type DeckRepo = { name: string; pr?: { number: number; url: string; state: "OPEN" | "DRAFT" | "MERGED" | "CLOSED"; checks: "none" | "passing" | "pending" | "failing"; approved?: boolean } };
export type DeckAsk = { chat: string; id: string } & (
  | { kind: "permission"; tool: string; text: string }
  | { kind: "question"; questions: { question: string; options: string[]; multi: boolean }[] }
  /** Something only the window can answer (a site to allow, repos to add). */
  | { kind: "window"; text: string }
);
export type DeckFeature = {
  id: string;
  title: string;
  label: string;
  icon: string;
  hue: PictureHue;
  chat?: true;
  /** A wish worked unsupervised: gets no key by itself. */
  wish?: true;
  state: DeckState;
  busy?: true;
  waitingFor?: string;
  /** Since when it is in that state (epoch ms). */
  since: number;
  /** It wants you now: it asks, or something finished or failed that you have not looked at. Next goes through these. */
  wants?: true;
  /** The chat that wants you. */
  wantsChat?: string;
  ask?: DeckAsk;
  stage?: number;
  repos: DeckRepo[];
  run?: { running: number; total: number };
};
/** What the window tells of itself: what is on screen, and what it offers for the feature open there. */
export type DeckReport = {
  screen: string;
  /** It shows a peer on the radio station: nothing there is this machine's. */
  peer?: boolean;
  feature?: string;
  scope?: string;
  tab?: string;
  chat?: string;
  /** The counts on the screens' icons. */
  counts?: Record<string, number>;
  offers?: DeckOffers;
  talk?: "starting" | "recording" | "transcribing";
};
export type DeckOffers = {
  feature: string;
  /** How many PRs Create PRs, Merge PRs and Fix CI would cover (absent: not offered). */
  create?: number;
  merge?: number;
  fix?: number;
  autopilot?: "can" | "on" | "fight";
  /** A PR is open: Copilot can be asked, and 🥊 Fight started. */
  openPrs?: number;
  jira?: string;
  jiraTab?: boolean;
  plan?: string;
  todos?: number;
  artifacts?: number;
  added?: number;
  deleted?: number;
};
export type DeckWorld = {
  /** Every live feature and chat, of every hall. */
  features: DeckFeature[];
  report: DeckReport | null;
  /** The window can be seen (not minimised or closed). */
  windowShown: boolean;
  hall?: string;
  halls: number;
};

export type DeckPage = "home" | "feature" | "answer" | "more" | "off";
export type DeckView = {
  page: DeckPage;
  /** The page's own page, where it does not fit on one. */
  at: number;
  /** The slot whose feature is picked up. */
  moving?: number;
  /** What was pressed once and is done when pressed again. */
  armed?: string;
  /** The answers chosen so far, to the ask they are for. */
  chosen?: { ask: string; question: number; picked: Record<number, string[]> };
};
export const HOME: DeckView = { page: "home", at: 0 };

// ---- Words ----

/** At most this many letters fit under a plate. */
export const LABEL_MAX = 12;
const FILLER = new Set("a an and the for from with into onto of in on to is are be by it its this that here when not via per as at or i we you my our want need should can could would add adding adds support supporting make making makes use using used get let show fix fixing new allow enable implement create update change improve feature".split(" "));
/** A title in the word or two that fit on a key: the first that say something ("Add support for VIPPS login" → "VIPPS login"). */
export function deckLabel(title: string, max = LABEL_MAX): string {
  const words = title.split(/[\s/:,;()[\]"“”]+/).map((w) => w.replace(/^[^\p{L}\p{N}#+]+|[^\p{L}\p{N}#+]+$/gu, "")).filter(Boolean);
  const telling = words.filter((w) => !FILLER.has(w.toLowerCase()));
  const from = telling.length ? telling : words;
  let label = from[0] ?? "";
  // One too long is passed over for a later one that fits: "Shop opening-hours page" is "Shop page", not "Shop".
  for (const w of from.slice(1)) if (`${label} ${w}`.length <= max) label = `${label} ${w}`;
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

/** A text over at most `n` keys of about `room` letters each, cut between words; the last says when there is more. */
export function overKeys(text: string, n: number, room = 30): string[] {
  const words = text.replace(/[*_`#]+/g, "").split(/\s+/).filter(Boolean).flatMap((w) => (w.length > room ? (w.match(new RegExp(`.{1,${room}}`, "gu")) ?? []) : [w]));
  const out: string[] = [];
  let i = 0;
  while (i < words.length && out.length < n) {
    let line = words[i++];
    while (i < words.length && `${line} ${words[i]}`.length <= room) line += ` ${words[i++]}`;
    out.push(line);
  }
  if (i < words.length && out.length) out[out.length - 1] = `${out[out.length - 1].slice(0, room - 1).trimEnd()}…`;
  return out;
}

// ---- Which feature, where ----

export const openFeature = (w: DeckWorld): DeckFeature | undefined => (w.report && !w.report.peer && w.report.screen === "feature" ? w.features.find((f) => f.id === w.report?.feature) : undefined);

const URGENT: Record<DeckState, number> = { needs: 0, failing: 1, review: 2, working: 3, done: 4, asleep: 5 };
/** The features that want you, the most urgent first, then the one waiting longest. */
export const wanting = (w: DeckWorld): DeckFeature[] => w.features.filter((f) => f.wants).sort((a, b) => URGENT[a.state] - URGENT[b.state] || a.since - b.since || a.id.localeCompare(b.id));
/** Where Next goes: the most urgent one, or the one after the open one, so that pressing it again goes through them all. */
export function nextOf(w: DeckWorld): DeckFeature | undefined {
  const list = wanting(w);
  const at = list.findIndex((f) => f.id === openFeature(w)?.id);
  return at < 0 ? list[0] : list[(at + 1) % list.length];
}
/** The feature a turn of the dial goes to: along the keys, in their order. */
export function stepOf(w: DeckWorld, slots: DeckSlots, by: number): DeckFeature | undefined {
  const list = slots.flatMap((id) => w.features.find((f) => f.id === id) ?? []);
  if (!list.length) return undefined;
  const at = list.findIndex((f) => f.id === openFeature(w)?.id);
  return at < 0 ? list[by > 0 ? 0 : list.length - 1] : list[(((at + by) % list.length) + list.length) % list.length];
}

/** The features on the keys, by place: the same on every deck (a smaller one shows them over more pages). */
export type DeckSlots = (string | null)[];
/** So many places there are at most. */
export const SLOTS_MAX = 96;
const trimmed = (s: DeckSlots): DeckSlots => {
  const last = s.findLastIndex((x) => x !== null);
  return s.slice(0, last + 1);
};
/** Swaps two places (one may be empty): picked up from `from`, put on `to`. */
export function moveSlot(slots: DeckSlots, from: number, to: number): DeckSlots {
  if (from === to || from < 0 || to < 0 || from >= SLOTS_MAX || to >= SLOTS_MAX) return slots;
  const out = [...slots];
  while (out.length <= Math.max(from, to)) out.push(null);
  [out[from], out[to]] = [out[to], out[from]];
  return trimmed(out);
}
/** Puts a feature on a place (the first free one when none is named), off the one it had. A place already taken is left alone. */
export function putOnSlot(slots: DeckSlots, id: string, slot?: number): DeckSlots {
  if (slot === undefined) {
    if (slots.includes(id)) return slots;
    const free = slots.indexOf(null);
    slot = free < 0 ? slots.length : free;
  }
  if (slot < 0 || slot >= SLOTS_MAX || (slots[slot] ?? null) !== null) return slots;
  const out = slots.map((x) => (x === id ? null : x));
  while (out.length <= slot) out.push(null);
  out[slot] = id;
  return trimmed(out);
}
export const clearSlot = (slots: DeckSlots, id: string): DeckSlots => (slots.includes(id) ? trimmed(slots.map((x) => (x === id ? null : x))) : slots);
/**
 * The places once features came and went: a feature that is gone leaves its place empty (nothing else moves), and with
 * `auto` a new one takes the first free place, unless it is a wish worked unsupervised or was taken off the deck.
 */
export function tidySlots(slots: DeckSlots, features: DeckFeature[], auto: boolean, off: readonly string[]): DeckSlots {
  const live = new Set(features.map((f) => f.id));
  let out = slots.some((x) => x && !live.has(x)) ? trimmed(slots.map((x) => (x && live.has(x) ? x : null))) : slots;
  if (!auto) return out;
  // Features before standalone chats: on a first start they come in one go.
  for (const f of [...features.filter((x) => !x.chat), ...features.filter((x) => x.chat)]) if (!f.wish && !off.includes(f.id)) out = putOnSlot(out, f.id);
  return out;
}

// ---- The keys ----

const BLANK: DeckKey = { face: { t: "blank" } };
const control = (icon: DeckIcon, label: string, o: Omit<Extract<DeckFace, { t: "control" }>, "t" | "icon" | "label"> = {}): DeckFace => ({ t: "control", icon, label, ...o });
/** Pulses this long after it began to ask. */
export const PULSE_MS = 10_000;

function featureKey(f: DeckFeature, o: { open?: boolean; picked?: boolean; tap?: DeckDo; hold?: DeckDo }): DeckKey {
  return {
    face: {
      t: "feature",
      icon: f.icon,
      hue: f.hue,
      ...(f.chat ? { chat: true as const } : {}),
      label: f.label,
      state: f.state,
      ...(f.busy ? { busy: true as const } : {}),
      ...(f.state === "needs" ? { pulse: f.since + PULSE_MS } : {}),
      ...(f.chat ? {} : { stage: f.stage ?? 0 }),
      ...(o.open ? { open: true as const } : {}),
      ...(o.picked ? { picked: true as const } : {}),
    },
    ...(o.tap ? { tap: o.tap } : {}),
    ...(o.hold ? { hold: o.hold } : {}),
    tip: `${f.title}${f.waitingFor ? `\nwaiting for: ${f.waitingFor}` : ""}`,
  };
}
/** Opening a feature shows the chat that wants you, else its central one. */
const opening = (f: DeckFeature): DeckDo => ({ do: "open", id: f.id, ...(f.wantsChat ? { chat: f.wantsChat } : {}) });

/** `keys` over as many pages as they need: with more than one, the last key turns the page. */
function paged(keys: DeckKey[], room: number, at: number): { keys: DeckKey[]; at: number; pages: number } {
  if (keys.length <= room) return { keys: [...keys, ...Array<DeckKey>(room - keys.length).fill(BLANK)], at: 0, pages: 1 };
  const per = Math.max(1, room - 1);
  const pages = Math.ceil(keys.length / per);
  const n = ((at % pages) + pages) % pages;
  const mine = keys.slice(n * per, (n + 1) * per);
  return { keys: [...mine, ...Array<DeckKey>(per - mine.length).fill(BLANK), { face: control("chevron-right", "More keys", { sub: `${n + 1} / ${pages}` }), tap: { do: "turn", by: 1 } }], at: n, pages };
}
/** Rows as they are where they fit, else everything one after another, over pages. */
function rowsOr(rows: DeckKey[][], l: DeckLayout, at: number): { keys: DeckKey[]; at: number; pages: number } {
  const high = Math.floor(l.body.length / l.width);
  if (rows.length <= high && rows.every((r) => r.length <= l.width)) return { keys: Array.from({ length: l.body.length }, (_, i) => rows[Math.floor(i / l.width)]?.[i % l.width] ?? BLANK), at: 0, pages: 1 };
  // On a small deck, what cannot be pressed now only takes room.
  const flat = rows.flat().filter((k) => k.face.t !== "blank" && !(k.face.t === "control" && k.face.dim));
  return paged(flat, l.body.length, at);
}

export const homePages = (slots: DeckSlots, room: number): number => Math.max(1, Math.ceil(slots.length / room));

function homeKeys(w: DeckWorld, slots: DeckSlots, v: DeckView, l: DeckLayout): { keys: DeckKey[]; at: number; pages: number } {
  const room = l.body.length;
  const pages = homePages(slots, room);
  const at = Math.min(v.at, pages - 1);
  const open = openFeature(w);
  const keys = l.body.map((_, i): DeckKey => {
    const slot = at * room + i;
    const f = w.features.find((x) => x.id === slots[slot]);
    const drop: DeckDo | undefined = v.moving !== undefined ? { do: "drop", slot } : undefined;
    if (!f) {
      // An empty key takes the feature open in the window.
      const put: DeckDo | undefined = open && !slots.includes(open.id) ? { do: "put", id: open.id, slot } : undefined;
      return { face: { t: "empty" }, ...(drop || put ? { tap: drop ?? put } : {}), tip: drop ? "Put it here" : put && open ? `Put ${open.title} here` : "An empty key" };
    }
    const isOpen = f.id === open?.id;
    return featureKey(f, { open: isOpen, picked: v.moving === slot, tap: drop ?? (isOpen ? { do: "page", page: "feature" } : opening(f)), ...(drop ? {} : { hold: { do: "pick", slot } }) });
  });
  return { keys, at, pages };
}

/** One tab of the feature open in the window. */
function tabKey(w: DeckWorld, tab: string, icon: DeckIcon, label: string, o: { sub?: string; badge?: string; dim?: boolean } = {}): DeckKey {
  const r = w.report;
  const on = r?.tab === tab && (r.scope ?? "feature") === "feature";
  return { face: control(icon, label, { ...(o.sub ? { sub: o.sub } : {}), ...(o.badge ? { badge: o.badge } : {}), ...(on ? { on: true as const } : {}), ...(o.dim ? { dim: true as const } : {}) }), ...(o.dim ? {} : { tap: { do: "window", command: `deckTab:${tab}`, show: true } as DeckDo }) };
}

function repoKey(r: DeckRepo): DeckKey {
  const pr = r.pr && r.pr.state !== "CLOSED" ? r.pr : undefined;
  const face: DeckFace = !pr
    ? { t: "repo", name: r.name, pr: "no PR", sub: "", tone: "none" }
    : {
        t: "repo",
        name: r.name,
        pr: `#${pr.number}`,
        ...(pr.state === "MERGED"
          ? { sub: "merged", tone: "merged" as const }
          : pr.checks === "failing"
            ? { sub: "CI fails", tone: "failing" as const }
            : pr.checks === "pending"
              ? { sub: "CI runs", tone: "waiting" as const }
              : { sub: pr.state === "DRAFT" ? "draft" : pr.approved ? "approved" : "open", tone: "open" as const }),
      };
  return { face, tap: { do: "window", command: `deckRepo:${r.name}`, show: true }, ...(pr ? { hold: { do: "url", url: pr.url } } : {}), tip: `${r.name}${pr ? `\nHold: PR #${pr.number} on GitHub` : ""}` };
}

/** A key that must be pressed twice: the second press, within a few seconds, does it. */
function sure(v: DeckView, what: string, ask: string, face: DeckFace, then: DeckDo): DeckKey {
  return v.armed === what ? { face: { t: "text", text: `${ask} Press again`, tone: "sure" }, tap: { do: "arm", what, then } } : { face, tap: { do: "arm", what, then } };
}
const prs = (n: number) => `${n} PR${n === 1 ? "" : "s"}`;
const doing = (what: string, f: DeckFeature, show = false): DeckDo => ({ do: "window", command: `deckDo:${what}:${f.id}`, ...(show ? { show: true as const } : {}) });
const offersFor = (w: DeckWorld, f: DeckFeature): DeckOffers | undefined => (w.report?.offers?.feature === f.id ? w.report.offers : undefined);
const mergeKey = (v: DeckView, f: DeckFeature, n: number, sub?: string): DeckKey =>
  // What is confirmed names how many there are: one more PR cleared in between asks again.
  sure(v, `merge:${f.id}:${n}`, `Merge ${prs(n)}?`, control("git-merge", "Merge", { sub: sub ?? prs(n) }), { do: "window", command: `deckDo:merge${n}:${f.id}` });

function stopKey(f: DeckFeature): DeckKey {
  return f.busy ? { face: control("octagon-x", "Stop agent"), tap: { do: "stop", id: f.id } } : { face: control("octagon-x", "Stop agent", { dim: true }) };
}

function featurePageRows(w: DeckWorld, slots: DeckSlots, v: DeckView, f: DeckFeature): DeckKey[][] {
  const o = offersFor(w, f);
  const self = featureKey(f, { open: true, tap: { do: "page", page: "home" } });
  const terminal: DeckKey = { face: control("terminal", "Terminal"), tap: { do: "window", command: "toggleTerminal", show: true } };
  const keep: DeckKey = slots.includes(f.id) ? { face: control("pin-off", "Take off", { sub: "the deck" }), tap: { do: "takeOff", id: f.id } } : { face: control("plus", "Give a key", { sub: "on the deck" }), tap: { do: "put", id: f.id } };
  if (f.chat) return [[self, tabKey(w, "chat", "message-circle", "Chat"), tabKey(w, "artifacts", "package", "Artifacts")], [terminal, stopKey(f), keep]];
  const n = o?.openPrs ?? 0;
  const autopilot: DeckKey =
    o?.autopilot === "on"
      ? { face: control("plane", "Autopilot", { on: true, sub: "on" }), tap: doing("manual", f) }
      : { face: control("plane", "Autopilot", o?.autopilot ? {} : { dim: true }), ...(o?.autopilot ? { tap: doing("autopilot", f) } : {}) };
  const fight: DeckKey =
    o?.autopilot === "fight"
      ? { face: control("swords", "Fight", { on: true, sub: "on" }), tap: doing("manual", f) }
      : { face: control("swords", "Fight", n && o?.autopilot === "can" ? {} : { dim: true }), ...(n && o?.autopilot === "can" ? { tap: doing("fight", f) } : {}) };
  return [
    [
      self,
      tabKey(w, "chat", "message-circle", "Chat"),
      tabKey(w, "plan", "map", "Plan", o?.plan ? { sub: o.plan } : {}),
      tabKey(w, "todo", "list-checks", "To do", o?.todos ? { badge: String(o.todos) } : {}),
      tabKey(w, "artifacts", "package", "Artifacts", o?.artifacts ? { sub: `${o.artifacts} file${o.artifacts === 1 ? "" : "s"}` } : {}),
      tabKey(w, "run", "play", "Run tab"),
      tabKey(w, "prs", "git-pull-request", "PRs", n ? { badge: String(n) } : {}),
      { ...tabKey(w, "jira", "square-kanban", "Jira", { dim: !o?.jiraTab, ...(o?.jira ? { sub: o.jira } : {}) }) },
    ],
    f.repos.map(repoKey),
    [
      autopilot,
      fight,
      { face: control("wrench", "Fix CI", o?.fix ? { sub: prs(o.fix) } : { dim: true }), ...(o?.fix ? { tap: doing("fix", f, true) } : {}) },
      { face: control("eye", "Ask Copilot", n ? {} : { dim: true }), ...(n ? { tap: doing("copilot", f) } : {}) },
      o?.merge ? mergeKey(v, f, o.merge) : { face: control("git-merge", "Merge", { dim: true }) },
      terminal,
      stopKey(f),
      keep,
    ],
  ];
}

/** A key that dictates while it is held. */
const talkKey = (w: DeckWorld, label = "Talk"): DeckKey => {
  const t = w.report?.talk;
  return {
    face: control("mic", t === "recording" ? "Listening" : t ? "Writing…" : label, t === "recording" ? { hot: "all" } : t ? { dim: true } : { sub: "hold" }),
    tap: { do: "talk", on: true },
    up: { do: "talk", on: false },
    tip: "Hold to dictate into the field you are in, else the message box. Nothing is sent",
  };
};

function answerRows(w: DeckWorld, v: DeckView, f: DeckFeature, l: DeckLayout): { rows: DeckKey[][]; flat?: DeckKey[] } {
  const ask = f.ask;
  const self = featureKey(f, { open: true, tap: { do: "page", page: "home" } });
  const said = (text: string): DeckKey[] => overKeys(text, Math.max(1, Math.min(l.width - 1, 11))).map((t) => ({ face: { t: "text", text: t, tone: "said" as const }, tip: text }));
  const small = Math.floor(l.body.length / l.width) < 2 || l.width < 5;
  const join = (text: string, keys: DeckKey[]) => {
    const spoken = said(text);
    // A small deck has room for the start of the question only; the window shows it whole.
    if (small) return { rows: [], flat: [...spoken.slice(0, 1), ...keys] };
    const rows = [[self, ...spoken]];
    for (let i = 0; i < keys.length; i += l.width) rows.push(keys.slice(i, i + l.width));
    return { rows };
  };
  if (!ask) return { rows: [[self, ...said("Nothing to answer")]] };
  const inWindow: DeckKey = { face: control("eye", "In window"), tap: { do: "open", id: f.id, chat: ask.chat } };
  if (ask.kind === "window") return join(ask.text, [inWindow]);
  if (ask.kind === "permission") {
    // Allowed only while the window shows the request whole: a key has room for a few words of it.
    const seen = w.windowShown && openFeature(w)?.id === f.id && w.report?.chat === ask.chat;
    return join(`${ask.tool}: ${ask.text}`, [
      seen ? { face: { t: "text", text: "Allow", num: 1, tone: "choice" }, tap: { do: "allow", chat: ask.chat, ask: ask.id, allow: true } } : inWindow,
      { face: { t: "text", text: "Deny", num: 2, tone: "choice" }, tap: { do: "allow", chat: ask.chat, ask: ask.id, allow: false } },
    ]);
  }
  const mine = v.chosen?.ask === ask.id ? v.chosen : { ask: ask.id, question: 0, picked: {} };
  const q = ask.questions[mine.question] ?? ask.questions[0];
  if (!q) return join("Answer it in the window", [inWindow]);
  const n = ask.questions.indexOf(q);
  const picked = mine.picked[n] ?? [];
  const options = q.options.map(
    (o, i): DeckKey => ({ face: { t: "text", text: o, num: i + 1, tone: picked.includes(o) ? "chosen" : "choice" }, tap: { do: "choose", ask: ask.id, question: n, option: o }, tip: o }),
  );
  const done: DeckKey[] = q.multi ? [{ face: control("send", n + 1 < ask.questions.length ? "Next one" : "Send", picked.length ? {} : { dim: true }), ...(picked.length ? { tap: { do: "chosen", ask: ask.id, question: n } as DeckDo } : {}) }] : [];
  return join(`${ask.questions.length > 1 ? `${n + 1}/${ask.questions.length}. ` : ""}${q.question}`, [...options, ...done, talkKey(w, "Say it")]);
}
/** The answers once a question was answered: what to send, or the next question. */
export function choose(ask: Extract<DeckAsk, { kind: "question" }>, v: DeckView, question: number, option?: string): { view: DeckView } | { answers: Record<string, string> } {
  const was = v.chosen?.ask === ask.id ? v.chosen : { ask: ask.id, question: 0, picked: {} as Record<number, string[]> };
  const q = ask.questions[question];
  const cur = was.picked[question] ?? [];
  const now = option === undefined ? cur : q.multi ? (cur.includes(option) ? cur.filter((o) => o !== option) : [...cur, option]) : [option];
  const picked = { ...was.picked, [question]: now };
  // One of several: marked, until Send.
  if (option !== undefined && q.multi) return { view: { ...v, chosen: { ask: ask.id, question, picked } } };
  if (question + 1 < ask.questions.length) return { view: { ...v, at: 0, chosen: { ask: ask.id, question: question + 1, picked } } };
  return { answers: Object.fromEntries(ask.questions.map((x, i) => [x.question, (picked[i] ?? []).join(", ")])) };
}

/** The window's screens (the icons over the left pane, and what is under it), as keys. */
const SCREENS: { screen: string; icon: DeckIcon; label: string }[] = [
  { screen: "board", icon: "layout-grid", label: "Board" },
  { screen: "planning", icon: "calendar-check", label: "Planning" },
  { screen: "playbill", icon: "clapperboard", label: "Playbill" },
  { screen: "auditions", icon: "mic", label: "Auditions" },
  { screen: "automations", icon: "clock", label: "Automations" },
  { screen: "coda", icon: "crosshair", label: "Coda" },
  { screen: "tuning", icon: "activity", label: "Tuning" },
  { screen: "todolist", icon: "list-todo", label: "Todo" },
  { screen: "agents", icon: "bot", label: "Agents" },
  { screen: "usage", icon: "chart-column", label: "Usage" },
  { screen: "wishlist", icon: "sparkles", label: "Wishlist" },
  { screen: "repertoire", icon: "archive", label: "Repertoire" },
  { screen: "timeline", icon: "rotate-ccw-clock", label: "Timeline" },
  { screen: "configure", icon: "settings", label: "Configure" },
];
const offDeck = (w: DeckWorld, slots: DeckSlots): DeckFeature[] => w.features.filter((f) => !slots.includes(f.id));

function moreKeys(w: DeckWorld, slots: DeckSlots, l: DeckLayout, m: DeckModel): DeckKey[][] {
  const off = offDeck(w, slots).length;
  const screens = SCREENS.map(({ screen, icon, label }): DeckKey => {
    const n = w.report?.counts?.[screen];
    return { face: control(icon, label, { ...(n ? { badge: String(n) } : {}), ...(w.report?.screen === screen ? { on: true as const } : {}) }), tap: { do: "window", command: `deckScreen:${screen}`, show: true } };
  });
  const has = (id: Control) => l.controls.some((c) => c.id === id) || (id === "talk" && m.dials > 2);
  const pages = homePages(slots, l.body.length);
  const rest: DeckKey[] = [
    { face: control("arrow-left", "Back"), tap: { do: "window", command: "back", show: true } },
    { face: control("arrow-right", "Forward"), tap: { do: "window", command: "forward", show: true } },
    ...(w.halls > 1 ? [{ face: control("building", w.hall ?? "Hall", { sub: "hall" }), tap: { do: "hall" }, tip: "Shows the next hall in the window" } as DeckKey] : []),
    ...(off ? [{ face: control("ellipsis", "Off deck", { badge: String(off) }), tap: { do: "page", page: "off" }, tip: "Live features and chats without a key" } as DeckKey] : []),
    ...Array.from({ length: pages - 1 }, (_, i): DeckKey => ({ face: control("eighth-notes", `Keys ${i + 2}`, { sub: `of ${pages}` }), tap: { do: "page", page: "home", at: i + 1 } })),
    { face: control("sun", "Brightness"), tap: { do: "brightness" } },
  ];
  // The controls this deck has no key for.
  const missing = (["answer", "talk", "changes", "run", "step", "new"] as Control[]).filter((id) => !has(id) && !(id === "changes" && m.dials > 2)).map((id) => controlKey(id, w, slots, { page: "more", at: 0 }, l));
  const row = <T,>(list: T[], n: number): T[][] => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));
  return [...(missing.length ? row(missing, l.width) : []), ...row(screens, l.width), ...row(rest, l.width)];
}

// ---- The control keys ----

/** The one thing to do next with the open feature, as the window's header offers it. */
function stepKey(w: DeckWorld, v: DeckView, f: DeckFeature | undefined): DeckKey {
  const o = f && offersFor(w, f);
  if (f && o?.fix) return { face: control("wrench", "Fix CI", { sub: "next step" }), tap: doing("fix", f, true) };
  if (f && o?.merge) return mergeKey(v, f, o.merge, "next step");
  if (f && o?.create) return { face: control("git-pull-request-create-arrow", o.create === 1 ? "Create PR" : `Create ${prs(o.create)}`, { sub: "next step" }), tap: doing("create", f, true) };
  return { face: control("circle-check", "Next step", { dim: true }), tip: "Nothing to create, fix or merge in the open feature now" };
}

function controlKey(id: Control, w: DeckWorld, slots: DeckSlots, v: DeckView, l: DeckLayout): DeckKey {
  const f = openFeature(w);
  if (id === "next") {
    const list = wanting(w);
    return { face: control("bell", "Next", list.length ? { badge: String(list.length), ...(list[0].state === "needs" || list[0].state === "failing" ? { hot: "badge" as const } : {}) } : { dim: true }), ...(list.length ? { tap: { do: "next" } as DeckDo } : {}), tip: list.length ? `Opens the most urgent: ${list[0].title}` : "Nothing waits for you" };
  }
  if (id === "answer") return f?.ask ? { face: control("hand", "Answer", v.page === "answer" ? { on: true } : { hot: "all" }), tap: v.page === "answer" ? { do: "page", page: "home" } : { do: "page", page: "answer" } } : { face: control("hand", "Answer", { dim: true }) };
  if (id === "talk") return f ? talkKey(w) : { face: control("mic", "Talk", { dim: true }) };
  if (id === "changes") {
    if (!f?.repos.length) return { face: control("git-compare", "Changes", { dim: true }) };
    const on = w.report?.tab === "changes";
    const o = offersFor(w, f);
    return { face: control("git-compare", "Changes", { ...(o?.added || o?.deleted ? { sub: `+${o.added ?? 0} −${o.deleted ?? 0}` } : {}), ...(on ? { on: true as const } : {}) }), tap: { do: "window", command: on ? "showChat" : "showChanges", show: true } };
  }
  if (id === "run") {
    if (!f?.run?.total) return { face: control("play", "Run", { dim: true }) };
    const on = f.run.running > 0;
    return { face: control(on ? "square" : "play", on ? "Stop" : "Run", { sub: `${f.run.running} / ${f.run.total}`, ...(on ? { on: true as const } : {}) }), tap: { do: "run", id: f.id, on: !on }, tip: on ? "Stops the open feature's programs" : "Starts the open feature's programs" };
  }
  if (id === "step") return stepKey(w, v, f);
  if (id === "new") return { face: control("plus", "New", { sub: "hold: wish" }), tap: { do: "window", command: "newFeature", show: true }, hold: { do: "window", command: "addWish", show: true } };
  if (id === "back") return { face: control("arrow-left", "Back"), tap: { do: "window", command: "back", show: true } };
  const pages = homePages(slots, l.body.length);
  if (v.page !== "home") return { face: control("house", "Home"), tap: { do: "page", page: "home" } };
  return { face: control("ellipsis", "More", pages > 1 ? { sub: `${Math.min(v.at, pages - 1) + 1} / ${pages}` } : {}), tap: { do: "page", page: "more" }, ...(pages > 1 ? { hold: { do: "turn", by: 1 } } : {}) };
}

/** What each dial is, from the left. */
const DIALS: Partial<Record<DeckModelId, ("features" | "talk" | "scroll" | "tabs" | "light" | "pages")[]>> = {
  plus: ["features", "talk", "scroll", "pages"],
  "plus-xl": ["features", "talk", "scroll", "tabs", "light", "pages"],
  studio: ["features", "pages"],
};
function dialOf(kind: "features" | "talk" | "scroll" | "tabs" | "light" | "pages", w: DeckWorld, slots: DeckSlots, v: DeckView, l: DeckLayout, pages: number): DeckTurn {
  const f = openFeature(w);
  const as = (k: DeckKey): Pick<DeckTurn, "tap" | "up"> => ({ ...(k.tap ? { tap: k.tap } : {}), ...(k.up ? { up: k.up } : {}) });
  if (kind === "features") {
    const n = wanting(w).length;
    // Turned: along the keys. Pressed: to what wants you, as the Next key.
    return { face: { icon: "bell", label: "Next", ...(f ? { sub: f.label } : {}), ...(n ? { badge: String(n), ...(wanting(w)[0].state === "review" ? {} : { hot: true as const }) } : {}) }, left: { do: "step", by: -1 }, right: { do: "step", by: 1 }, ...as(controlKey("next", w, slots, v, l)) };
  }
  if (kind === "talk") {
    const k = controlKey("talk", w, slots, v, l);
    // Turned: the brightness, on a deck without a dial for it.
    return { face: { icon: "mic", label: k.face.t === "control" ? k.face.label : "Talk", sub: f?.ask ? "or answer" : "hold", ...(w.report?.talk === "recording" ? { hot: true as const } : {}), ...(f ? {} : { dim: true as const }) }, left: { do: "brightness", by: -10 }, right: { do: "brightness", by: 10 }, ...as(k) };
  }
  if (kind === "scroll") {
    const k = controlKey("changes", w, slots, v, l);
    return { face: { icon: "chevrons-up-down", label: "Scroll", sub: w.report?.tab === "changes" ? "press: chat" : "press: changes" }, left: { do: "window", command: "deckScroll:-1" }, right: { do: "window", command: "deckScroll:1" }, ...as(k) };
  }
  if (kind === "tabs") return { face: { icon: "message-circle", label: "Chats", sub: "press: write" }, left: { do: "window", command: "prevChat" }, right: { do: "window", command: "nextChat" }, tap: { do: "window", command: "focusComposer", show: true } };
  if (kind === "light") return { face: { icon: "sun", label: "Brightness" }, left: { do: "brightness", by: -10 }, right: { do: "brightness", by: 10 }, tap: { do: "brightness" } };
  const k = controlKey("more", w, slots, v, l);
  return { face: { icon: v.page === "home" ? "ellipsis" : "house", label: v.page === "home" ? "More" : "Home", ...(pages > 1 ? { sub: `${v.at + 1} / ${pages}` } : {}) }, left: { do: "turn", by: -1 }, right: { do: "turn", by: 1 }, ...as(k) };
}

// ---- A deck as it is now ----

export type DeckNow = {
  keys: DeckKey[];
  dials: DeckTurn[];
  /** The view it shows: a page about a feature no longer open is the home page. */
  view: DeckView;
  /** How many pages the page has. */
  pages: number;
  /** On the Neo's own small screen. */
  line?: string;
};

export function deckNow(w: DeckWorld, slots: DeckSlots, view: DeckView, m: DeckModel): DeckNow {
  const l = deckLayout(m);
  const f = openFeature(w);
  let v = view;
  // The pages about the open feature go when it does, and Answer when there is nothing to answer any more.
  if ((v.page === "feature" && !f) || (v.page === "answer" && !f?.ask)) v = HOME;
  const body = (): { keys: DeckKey[]; at: number; pages: number } => {
    if (v.page === "feature" && f) return rowsOr(featurePageRows(w, slots, v, f), l, v.at);
    if (v.page === "answer" && f) {
      const a = answerRows(w, v, f, l);
      return a.flat ? paged(a.flat, l.body.length, v.at) : rowsOr(a.rows, l, v.at);
    }
    if (v.page === "more") return rowsOr(moreKeys(w, slots, l, m), l, v.at);
    if (v.page === "off") return paged(offDeck(w, slots).map((x) => featureKey(x, { open: x.id === f?.id, tap: opening(x), hold: { do: "put", id: x.id } })), l.body.length, v.at);
    return homeKeys(w, slots, v, l);
  };
  const b = body();
  v = { ...v, at: b.at };
  const keys = Array<DeckKey>(m.cols * m.rows).fill(BLANK);
  l.body.forEach((key, i) => (keys[key] = b.keys[i]));
  for (const c of l.controls) keys[c.key] = controlKey(c.id, w, slots, v, l);
  const dials = (DIALS[m.id] ?? []).map((kind) => dialOf(kind, w, slots, v, l, b.pages));
  const n = wanting(w).length;
  return { keys, dials, view: v, pages: b.pages, ...(m.touchPoints ? { line: `${f ? f.label : "Superconductor"} · ${n ? `${n} for you` : "all quiet"}${b.pages > 1 ? ` · ${b.at + 1}/${b.pages}` : ""}` } : {}) };
}

// ---- Between the main process and the decks' windows ----

/** What a deck shows, as sent to the window that draws it. */
export type DeckFrame = { model: DeckModelId; keys: { face: DeckFace; tip?: string }[]; dials: DeckDial[]; line?: string; brightness: number };
export type DeckInput =
  | { t: "down" | "up"; key: number }
  /** The press became something else (dragged off the key). */
  | { t: "cancel"; key: number }
  | { t: "drag"; from: number; to: number }
  | { t: "dialDown" | "dialUp"; dial: number }
  | { t: "dial"; dial: number; by: number }
  /** A touch point (Neo) or a swipe over the strip. */
  | { t: "page"; by: number };

/** The settings (<data folder>/deck.json). */
export type DeckSettings = {
  /** Take over Stream Decks on USB. */
  usb: boolean;
  /** New features and chats take the first free key. */
  auto: boolean;
  brightness: number;
  /** The deck on screen: its size, and whether it stays in front. */
  model: DeckModelId;
  onTop: boolean;
};
export type DeckStatus = DeckSettings & {
  /** The USB decks connected, and what kept one from being used. */
  decks: { id: string; label: string; problem?: string }[];
  onKeys: number;
  shown: boolean;
  linux: boolean;
};

/** What the preload gives the deck's windows, as `window.deck` (src/preload/deck.ts). */
export type DeckApi = {
  /** The page listens now: its settings may come. */
  ready(): void;
  /** A deck is there: on USB (its serial number, and its model as the library names it), or the one on screen. */
  attach(id: string, usbModel: string, label: string): void;
  detach(id: string): void;
  /** A deck is there, but could not be used. */
  problem(id: string, label: string, text: string): void;
  input(id: string, e: DeckInput): void;
  /** The window of the deck on screen fits its deck. */
  size(w: number, h: number): void;
  set(change: Partial<Pick<DeckSettings, "model" | "onTop">>): void;
  goneDark(): void;
  onFrame(listener: (id: string, frame: DeckFrame) => void): void;
  onSettings(listener: (s: DeckSettings) => void): void;
  /** The app quits: the keys go dark, so they do not show what was. */
  onGoDark(listener: () => void): void;
};
/** The deck on screen's id (the USB ones have their serial number). */
export const SCREEN_DECK = "screen";
