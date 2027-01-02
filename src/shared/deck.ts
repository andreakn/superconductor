// The Stream Deck (docs/DECISIONS.md, 406): what is on each key of a deck of any size, and what a press does. Pure:
// the main process feeds it what it knows (core/deck.ts) and the deck's windows draw the faces (renderer/src/deck/).
// Here: the decks, the words both sides use, and which feature is where. What can be on a key, a dial or the strip is
// the catalogue (deckitems.ts), what is where a setup (decksetup.ts), and the two together a deck (deckpages.ts).
//
// The plate on a key says which feature it is (its picture, always the same), what is around the plate says how it is
// (attention.ts). A page is the body (features, or a page about one) and the control keys, which stay on every page and
// act on the feature open in the window.
import { type AttentionState } from "./attention.ts";
import type { DeckIcon } from "./deck-icons.ts";
import type { DeckGlow, FadingScreen, Fresh, Tallies } from "./deckfresh.ts";
import type { InfoBlock, InfoTone, PlanUsage } from "./deckinfo.ts";
import { type OrchestraLook, tintColor } from "./instruments.ts";
import { servesLine } from "./lines.ts";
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

// ---- What is on a key ----

/** A feature's state on its key: the five of attention.ts, and "asleep" (paused, or waiting for a deploy). */
export type DeckState = AttentionState | "asleep";
/** A sign on a key: one of the deck's own, a feature's pictogram ("p:rocket", pictures.ts), or an instrument ("i:violin", instruments.ts). */
export type DeckSign = DeckIcon | `p:${string}` | `i:${string}`;
/** A piece of news: a number or a word, what it is of, and how it goes. */
export type DeckInfoFace = { t: "info"; label: string; value: string; sub?: string; tone?: InfoTone; /** The value itself is in the tone's colour. */ lit?: true; /** How far, or how full (0..1). */ at?: number };
export type DeckFace =
  | DeckInfoFace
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
      /** Stopped with everything else, until it is resumed. */
      held?: true;
      /** Pulses until then (epoch ms): it asked just now. */
      pulse?: number;
      /** How far it has come: 0 no PR, 1 PR open, 2 merged, 3 in test, 4 in prod. Absent for a chat. */
      stage?: number;
      /** Open in the window. */
      open?: true;
      /** Its page is the one shown: the whole key is lit, and a press goes home. */
      on?: true;
      /** Picked up, to be put on another key. */
      picked?: true;
    }
  | { t: "control"; icon: DeckSign; label: string; sub?: string; badge?: string; /** The badge (or, "all", the key) calls for you. */ hot?: "badge" | "all"; on?: true; dim?: true; /** The sign's own colour. */ tint?: string; /** Its count just went up. */ glow?: DeckGlow }
  | { t: "text"; text: string; num?: number; tone: "said" | "choice" | "chosen" | "sure"; /** The dial stands on it. */ cur?: true }
  | { t: "repo"; name: string; pr: string; sub: string; tone: "none" | "open" | "waiting" | "failing" | "merged" };
/** What is on a part of the strip: what the dial under it does, or something to read. */
export type DeckStripFace = DeckInfoFace | ({ t: "dial" } & DeckDial) | { t: "read"; text: string; sub?: string; /** How far through it one is (0..1). */ at?: number; tone?: "ask" | "dim" };
export type DeckDial = { icon: DeckSign; label: string; sub?: string; badge?: string; hot?: true; dim?: true };

/** What a press, a hold or a turn does. The first group is the deck's own (its page), the rest is done by the app. */
export type DeckDo =
  | { do: "page"; page: DeckPage; at?: number }
  /** Out of a feature's page: to where it was opened from; from its programs, to its page. */
  | { do: "back" }
  | { do: "turn"; by: number }
  | { do: "pick"; slot: number }
  | { do: "drop"; slot: number }
  | { do: "arm"; what: string; then: DeckDo }
  | { do: "choose"; ask: string; question: number; option: string }
  | { do: "chosen"; ask: string; question: number }
  | { do: "put"; id: string; slot?: number }
  | { do: "takeOff"; id: string }
  | { do: "brightness"; by?: number }
  /** The next of the orchestras, and all of them again. */
  | { do: "orchestra" }
  /** The features on home's keys, so many columns to the side; by none, back to the first. */
  | { do: "slide"; by?: number }
  /** What the touch-screen shows: the next of its views, or one. */
  | { do: "stripView"; by?: number; to?: string }
  | { do: "open"; id: string; chat?: string }
  | { do: "step"; by: number }
  | { do: "next" }
  | { do: "talk"; on: boolean }
  /** A command for the window (renderer/src/commands.ts). `show`: it shows something there, so the window comes forward. */
  | { do: "window"; command: string; show?: true }
  | { do: "allow"; chat: string; ask: string; allow: boolean }
  | { do: "answer"; chat: string; ask: string; answers: Record<string, string> }
  | { do: "run"; id: string; on: boolean }
  /** Starts or stops one of its programs. */
  | { do: "program"; id: string; repo: string; script: string; on: boolean }
  | { do: "stop"; id: string }
  /** Everything paused, or resumed; and one feature resumed while the rest stays paused. */
  | { do: "pause"; on: boolean }
  | { do: "resume"; id: string }
  | { do: "url"; url: string }
  /** Runs a script of the info blocks again. */
  | { do: "info"; script: string }
  | { do: "hall" }
  /** The dial over the answers: to the next one, and pressing the one it stands on. */
  | { do: "cursor"; by: number }
  | { do: "cursorPress" };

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
  /** Whose key it is: a feature's place (DeckSlots), or an answer's number. */
  slot?: number;
  answer?: number;
};
export type DeckTurn = { face: DeckDial; left?: DeckDo; right?: DeckDo; tap?: DeckDo; up?: DeckDo };
/** A part of the strip, over `wide` dials (the whole, on a strip without any). */
export type DeckStripPart = { face: DeckStripFace; wide: number; tap?: DeckDo };

// ---- What the deck knows ----

export type DeckRepo = { name: string; pr?: { number: number; url: string; state: "OPEN" | "DRAFT" | "MERGED" | "CLOSED"; checks: "none" | "passing" | "pending" | "failing"; approved?: boolean } };
export type DeckAsk = { chat: string; id: string } & (
  | { kind: "permission"; tool: string; text: string; /** The text is all of it: nothing else was asked for. */ whole?: true }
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
  /** Its orchestra; none: it belongs to every one. */
  line?: string;
  /** A wish worked unsupervised: gets no key by itself. */
  wish?: true;
  state: DeckState;
  busy?: true;
  /** Everything is paused, and something in it waits to carry on. */
  held?: true;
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
  /** What there is to run, repo by repo. */
  programs?: DeckProgram[];
};
/** `failed`: it ended by itself, with this code. */
export type DeckProgram = { repo: string; script: string; label: string; state: "stopped" | "running" | "stopping" | "failed"; code?: number };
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
  /** What the counts of the screens that call for you are made of (deckfresh.ts). */
  tallies?: Tallies;
  offers?: DeckOffers;
  talk?: "starting" | "recording" | "transcribing";
  /** The file shown in Changes: which of how many, and the change in it one is at. */
  reading?: { file: string; at: number; of: number; change?: number; changes?: number };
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
  /** The orchestras with something live in them, and the one the deck is on (none: all of them). */
  orchestras?: readonly string[];
  orchestra?: string;
  /** Each orchestra's instrument and tint. */
  looks?: readonly OrchestraLook[];
  /** The features in the parking lot: on no key, and not among those that call for you. */
  parked?: readonly string[];
  /** The screens whose count went up not long ago. */
  fresh?: Partial<Record<FadingScreen, Fresh>>;
  /** Chats an agent works in now. */
  agents?: number;
  /** Everything is paused: how many features were stopped, and how many carry on all the same. */
  pause?: { stopped: number; going: number };
  /** What the user's scripts found (deckinfo.ts). */
  info?: readonly InfoBlock[];
  /** What is used of the agent's plan. Asked for only when something shows it. */
  usage?(agent: "claude" | "copilot"): PlanUsage | undefined;
};

/** The app's own pages, or one of the user's (decksetup.ts). */
export type DeckPage = string;
export type DeckView = {
  page: DeckPage;
  /** The page's own page, where it does not fit on one. */
  at: number;
  /** On home: so many columns to the side. */
  slide?: number;
  /** The slot whose feature is picked up. */
  moving?: number;
  /** The answer the dial stands on (none until it is turned). */
  cursor?: number;
  /** What was pressed once and is done when pressed again. */
  armed?: string;
  /** The answers chosen so far, to the ask they are for. */
  chosen?: { ask: string; question: number; picked: Record<number, string[]> };
  /** On the pages about a feature: where the deck was before them. */
  from?: { page: DeckPage; at: number; slide?: number };
};
export const HOME: DeckView = { page: "home", at: 0 };
/** The pages one is on for a feature, each a step further in. */
const ABOUT: readonly DeckPage[] = ["feature", "programs", "answer"];
/** Where the deck was before it went into a feature: kept while it goes from one of those pages to another. */
export function placeBefore(v: DeckView): NonNullable<DeckView["from"]> {
  if (ABOUT.includes(v.page)) return v.from ?? { page: "home", at: 0 };
  return { page: v.page, at: v.at, ...(v.slide ? { slide: v.slide } : {}) };
}
/** Another page, knowing the way back where it is about a feature. */
export const goTo = (v: DeckView, page: DeckPage, at = 0): DeckView => ({ page, at, ...(ABOUT.includes(page) ? { from: placeBefore(v) } : {}) });
/** One step out. */
export const goBack = (v: DeckView): DeckView => (v.page === "programs" ? goTo(v, "feature") : { ...placeBefore(v) });

/** The keys' ground says which page it is, faintly: black at home, lighter with each step into a feature. */
const GROUND: Record<string, string> = { home: "#000000", feature: "#2b2d31", programs: "#373a40", answer: "#2c0f16", more: "#0e1b30", off: "#2b2008" };
/** How much of an orchestra's tint is in it, on the pages that have no colour of their own: less where the ground is light already. */
const TINTED: Record<string, number> = { home: 0.11, feature: 0.06, programs: 0.06 };
export function pageGround(page: DeckPage, tint?: string): string {
  const ground = GROUND[page] ?? "#0d2619";
  const much = TINTED[page];
  if (!tint || !much) return ground;
  const part = (hex: string, i: number) => Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(part(ground, i) * (1 - much) + part(tint, i) * much).toString(16).padStart(2, "0")).join("")}`;
}
/** The tint of the orchestra the deck is on; none on all of them. */
export const tintOf = (w: DeckWorld): string | undefined => (w.orchestra === undefined ? undefined : tintColor(w.looks?.find((l) => l.name === w.orchestra)));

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

/** In the orchestra the deck is on; one of no orchestra is in all of them. */
const inOrchestra = (w: DeckWorld, f: DeckFeature): boolean => servesLine(f, w.orchestra);
const isParked = (w: DeckWorld, f: DeckFeature): boolean => w.parked?.includes(f.id) ?? false;
/** What the deck is about now: the orchestra's features, without the parked ones. */
export const inView = (w: DeckWorld): DeckFeature[] => w.features.filter((f) => inOrchestra(w, f) && !isParked(w, f));
/** The orchestra's parking lot. */
export const parkedHere = (w: DeckWorld): DeckFeature[] => w.features.filter((f) => inOrchestra(w, f) && isParked(w, f));
/** Those that want you in an orchestra the deck is not on. */
export const hiddenWants = (w: DeckWorld): DeckFeature[] => w.features.filter((f) => f.wants && !inOrchestra(w, f) && !isParked(w, f));

const URGENT: Record<DeckState, number> = { needs: 0, failing: 1, review: 2, working: 3, done: 4, asleep: 5 };
/** The features that want you, the most urgent first, then the one waiting longest. */
export const wanting = (w: DeckWorld): DeckFeature[] => inView(w).filter((f) => f.wants).sort((a, b) => URGENT[a.state] - URGENT[b.state] || a.since - b.since || a.id.localeCompare(b.id));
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

// ---- Between the main process and the decks' windows ----

/** What a deck shows, as sent to the window that draws it. */
export type DeckFrame = { model: DeckModelId; /** The keys' ground (pageGround). */ ground: string; keys: { face: DeckFace; tip?: string }[]; dials: DeckDial[]; strip: { face: DeckStripFace; wide: number }[]; brightness: number };
export type DeckInput =
  | { t: "down" | "up"; key: number }
  /** The press became something else (dragged off the key). */
  | { t: "cancel"; key: number }
  | { t: "drag"; from: number; to: number }
  | { t: "dialDown" | "dialUp"; dial: number }
  | { t: "dial"; dial: number; by: number }
  /** The strip touched, so far from its left end (0..1). */
  | { t: "strip"; at: number }
  /** A touch point (Neo). */
  | { t: "page"; by: number }
  /** A swipe over the strip. */
  | { t: "swipe"; by: number };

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
  /** Each orchestra's instrument and tint, as given out or chosen. */
  looks: OrchestraLook[];
};
export type DeckStatus = DeckSettings & {
  /** The orchestra shown, on the decks and in the window's left pane (none: all of them). */
  orchestra?: string;
  /** The USB decks connected, and what kept one from being used. */
  decks: { id: string; label: string; model?: DeckModelId; problem?: string }[];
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
