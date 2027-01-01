// The catalogue of the Stream Deck (docs/DECISIONS.md, 407): everything that can be on a key, be done by a dial's turn
// or press, or be shown on the strip. One entry per thing, with what it can be told (its options) and how it looks and
// acts now. The configurator lists these, the standard layout is made of them, and nothing else is ever on a deck:
// a new function for the deck is a new entry here.
import {
  type DeckAsk,
  type DeckDo,
  type DeckFace,
  type DeckFeature,
  type DeckInfoFace,
  type DeckKey,
  type DeckModel,
  type DeckOffers,
  type DeckProgram,
  type DeckRepo,
  type DeckSign,
  type DeckSlots,
  type DeckStripFace,
  type DeckView,
  type DeckWorld,
  hiddenWants,
  inView,
  openFeature,
  overKeys,
  parkedHere,
  wanting,
} from "./deck.ts";
import type { FadingScreen } from "./deckfresh.ts";
import { infoLabel, planForecast } from "./deckinfo.ts";
import { tintColor } from "./instruments.ts";
import { BUILTIN_PAGES, type DeckInUse, type DeckItem, item, stripRoom } from "./decksetup.ts";

/** What an entry knows when it is drawn. */
export type DeckCtx = {
  w: DeckWorld;
  /** Every feature's place, also of those the page shows on another key. */
  slots: DeckSlots;
  /** Which feature is on which kind of the page's keys. */
  once: DeckOnce;
  v: DeckView;
  use: DeckInUse;
  m: DeckModel;
  /** The feature open in the window. */
  f?: DeckFeature;
  /** Of keys that fill in order (features, repos, answers…): which one this is, and how many the page has. */
  n: number;
  of: number;
  /** How many pages the page has now. */
  pages: number;
  /** The place on the page's shelf (DeckOnce) this key shows, on home. */
  place?: number;
  /** The strip's views (the dials' names first), which one it shows, and how many blocks of each say that something is bad. */
  strip?: { views: { id: string; name: string; bad: number }[]; at: number };
};
export type DeckOption = {
  id: string;
  label: string;
  kind: "choice" | "text" | "long" | "page" | "script";
  choices?: readonly { value: string; label: string }[];
  /** Used when nothing is chosen. */
  standard?: string;
  hint?: string;
};
export type DeckTurned = { icon: DeckSign; label: string; sub?: string; dim?: true; left: DeckDo; right: DeckDo };
export type DeckStripped = { face: DeckStripFace; tap?: DeckDo };
export type DeckEntry = {
  id: string;
  group: DeckGroup;
  label: string;
  icon: DeckSign;
  hint: string;
  opts?: readonly DeckOption[];
  /** Keys of this kind fill in order. How many there are to show, where they go on over more pages when they do not fit. */
  flow?: { count?(c: DeckCtx): number };
  key?(c: DeckCtx, o: Record<string, string>): DeckKey;
  turn?(c: DeckCtx, o: Record<string, string>): DeckTurned;
  strip?(c: DeckCtx, o: Record<string, string>): DeckStripped;
};
export const DECK_GROUPS = ["Features", "The open feature", "Its work", "Answering", "Your own", "The window", "The deck", "To read"] as const;
export type DeckGroup = (typeof DECK_GROUPS)[number];

export const BLANK: DeckKey = { face: { t: "blank" } };
type ControlFace = Extract<DeckFace, { t: "control" }>;
const control = (icon: DeckSign, label: string, o: Omit<ControlFace, "t" | "icon" | "label"> = {}): DeckFace => ({ t: "control", icon, label, ...o });
const dim = (icon: DeckSign, label: string, tip?: string): DeckKey => ({ face: control(icon, label, { dim: true }), ...(tip ? { tip } : {}) });
/** Pulses this long after it began to ask. */
export const PULSE_MS = 10_000;

export function featureKey(f: DeckFeature, o: { open?: boolean; on?: boolean; picked?: boolean; tap?: DeckDo; hold?: DeckDo }): DeckKey {
  return {
    face: {
      t: "feature",
      icon: f.icon,
      hue: f.hue,
      ...(f.chat ? { chat: true as const } : {}),
      label: f.label,
      state: f.state,
      ...(f.busy ? { busy: true as const } : f.held ? { held: true as const } : {}),
      ...(f.state === "needs" ? { pulse: f.since + PULSE_MS } : {}),
      ...(f.chat ? {} : { stage: f.stage ?? 0 }),
      ...(o.open ? { open: true as const } : {}),
      ...(o.on ? { on: true as const } : {}),
      ...(o.picked ? { picked: true as const } : {}),
    },
    ...(o.tap ? { tap: o.tap } : {}),
    ...(o.hold ? { hold: o.hold } : {}),
    tip: `${f.title}${f.held ? "\npaused: resume it on its page" : ""}${f.waitingFor ? `\nwaiting for: ${f.waitingFor}` : ""}`,
  };
}
/** Opening a feature shows the chat that wants you, else its central one. */
const opening = (f: DeckFeature): DeckDo => ({ do: "open", id: f.id, ...(f.wantsChat ? { chat: f.wantsChat } : {}) });
/** A key for a feature wherever it is listed: opens it, or its page when it is open. */
const listed = (c: DeckCtx, f: DeckFeature | undefined, hold?: DeckDo): DeckKey => (f ? featureKey(f, { open: f.id === c.f?.id, tap: f.id === c.f?.id ? { do: "page", page: "feature" } : opening(f), ...(hold ? { hold } : {}) }) : BLANK);

/** How many places for features the home page has, and so how many pages of them. */
export const homeRoom = (use: DeckInUse): number => {
  const own = use.pages.home;
  const all = own ? own.keys.map((k, i) => use.everywhere[i] ?? k) : [...Object.values(use.everywhere), ...use.rows.flat().map(() => item("feature"))];
  return all.filter((k) => k?.id === "feature").length;
};
export const homePages = (slots: DeckSlots, use: DeckInUse): number => Math.max(1, Math.ceil(slots.length / Math.max(1, homeRoom(use))));
/** Those without a key: the parked ones, then the others (a wish worked unsupervised, say). */
export const offDeck = (w: DeckWorld, slots: DeckSlots): DeckFeature[] => [...parkedHere(w), ...inView(w)].filter((f) => !slots.includes(f.id));

/** A page's features, each on one key: those that want you first, then those at work, the rest in their places. */
export type DeckOnce = {
  wants: DeckFeature[];
  working: DeckFeature[];
  /** The places without those two, closed up; a place the user left empty stays so. */
  shelf: DeckSlots;
  /** Which place (DeckSlots) each of the shelf is. */
  places: number[];
};
/** One that was paused at work stays among those at work. `items`: all of the page's keys. One that such a key has no room for is on the next kind, so none is left out. */
export function onceOf(w: DeckWorld, slots: DeckSlots, items: readonly (DeckItem | null)[]): DeckOnce {
  const room = (id: string) => items.filter((x) => x?.id === id).length;
  const wants = wanting(w).slice(0, room("wants"));
  const working = inView(w).filter((f) => (f.busy || f.held) && !wants.includes(f)).slice(0, room("working"));
  const taken = new Set([...wants, ...working].map((f) => f.id));
  const left = slots.flatMap((id, place) => (id && taken.has(id) ? [] : [{ id, place }]));
  return { wants, working, shelf: left.slice(0, left.findLastIndex((x) => x.id) + 1).map((x) => x.id), places: left.map((x) => x.place) };
}
/** The place behind one of the shelf's; past its end, the free ones after all places. */
const placeBehind = (c: DeckCtx, n: number): number => c.once.places[n] ?? c.slots.length + n - c.once.places.length;
const elsewhere = (c: DeckCtx, f: DeckFeature): boolean => c.once.wants.includes(f) || c.once.working.includes(f);
/** Those without a key of any kind on this page. */
export const keyless = (c: DeckCtx): DeckFeature[] => offDeck(c.w, c.slots).filter((f) => !elsewhere(c, f));

/** Home's keys for features, by the row of the deck they are in: how many each has, and which of them all its first one is. */
export const homeRows = (use: DeckInUse): { from: number; n: number }[] => {
  const own = use.pages.home;
  const cols = use.model.cols;
  const rows = Array.from({ length: use.model.rows }, (_, r) =>
    Array.from({ length: cols }, (_, i) => r * cols + i).filter((k) => {
      const all = use.everywhere[k];
      return all ? all.id === "feature" : own ? own.keys[k]?.id === "feature" : true;
    }).length,
  );
  return rows.map((n, r) => ({ from: rows.slice(0, r).reduce((a, b) => a + b, 0), n })).filter((r) => r.n > 0);
};
/**
 * The place the n-th of home's feature keys shows. Each row of keys is a window on a row that goes on to the right,
 * home's pages one beside the other: a dial moves it by a column, the pages by a whole deck.
 */
export function placeOf(use: DeckInUse, v: DeckView, n: number): number {
  const rows = homeRows(use);
  const row = rows.find((r) => n < r.from + r.n);
  if (!row) return n;
  const col = v.at * row.n + (n - row.from) + (v.slide ?? 0);
  return Math.floor(col / row.n) * homeRoom(use) + row.from + (col % row.n);
}
/** How far home's keys can go to the side, from page `at`; and the features out of view, on either side. */
export function slideOf(use: DeckInUse, slots: DeckSlots, v: DeckView): { max: number; left: number; right: number } {
  const rows = homeRows(use);
  const room = homeRoom(use);
  const out = { max: 0, left: 0, right: 0 };
  slots.forEach((id, i) => {
    const row = rows.find((r) => i % room >= r.from && i % room < r.from + r.n);
    if (!id || !row) return;
    const col = (Math.floor(i / room) - v.at) * row.n + (i % room) - row.from;
    out.max = Math.max(out.max, col - row.n + 1);
    if (col < (v.slide ?? 0)) out.left++;
    else if (col >= (v.slide ?? 0) + row.n) out.right++;
  });
  return out;
}

// ---- The open feature ----

const prs = (n: number) => `${n} PR${n === 1 ? "" : "s"}`;
const doing = (what: string, f: DeckFeature, show = false): DeckDo => ({ do: "window", command: `deckDo:${what}:${f.id}`, ...(show ? { show: true as const } : {}) });
const offersOf = (c: DeckCtx): DeckOffers | undefined => (c.f && c.w.report?.offers?.feature === c.f.id ? c.w.report.offers : undefined);
/** A key that must be pressed twice: the second press, within a few seconds, does it. */
const sure = (v: DeckView, what: string, ask: string, face: DeckFace, then: DeckDo): DeckKey => (v.armed === what ? { face: { t: "text", text: `${ask} Press again`, tone: "sure" }, tap: { do: "arm", what, then } } : { face, tap: { do: "arm", what, then } });
const mergeKey = (c: DeckCtx, f: DeckFeature, n: number, sub?: string): DeckKey =>
  // What is confirmed names how many there are: one more PR cleared in between asks again.
  sure(c.v, `merge:${f.id}:${n}`, `Merge ${prs(n)}?`, control("git-merge", "Merge", { sub: sub ?? prs(n) }), { do: "window", command: `deckDo:merge${n}:${f.id}` });
/** The one thing to do next with the open feature, as the window's header offers it. */
function stepKey(c: DeckCtx): DeckKey {
  const o = offersOf(c);
  if (c.f && o?.fix) return { face: control("wrench", "Fix CI", { sub: "next step" }), tap: doing("fix", c.f, true) };
  if (c.f && o?.merge) return mergeKey(c, c.f, o.merge, "next step");
  if (c.f && o?.create) return { face: control("git-pull-request-create-arrow", o.create === 1 ? "Create PR" : `Create ${prs(o.create)}`, { sub: "next step" }), tap: doing("create", c.f, true) };
  return dim("circle-check", "Next step", "Nothing to create, fix or merge in the open feature now");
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
/** The open feature's tabs, and what is told of each on its key. */
const TABS: { value: string; label: string; icon: DeckSign; chat?: true; say?(o: DeckOffers): Omit<ControlFace, "t" | "icon" | "label"> }[] = [
  { value: "chat", label: "Chat", icon: "message-circle", chat: true },
  { value: "plan", label: "Plan", icon: "map", say: (o) => (o.plan ? { sub: o.plan } : {}) },
  { value: "todo", label: "To do", icon: "list-checks", say: (o) => (o.todos ? { badge: String(o.todos) } : {}) },
  { value: "artifacts", label: "Artifacts", icon: "package", chat: true, say: (o) => (o.artifacts ? { sub: `${o.artifacts} file${o.artifacts === 1 ? "" : "s"}` } : {}) },
  { value: "run", label: "Run tab", icon: "play" },
  { value: "prs", label: "PRs", icon: "git-pull-request", say: (o) => (o.openPrs ? { badge: String(o.openPrs) } : {}) },
  { value: "jira", label: "Jira", icon: "square-kanban", say: (o) => (o.jiraTab ? (o.jira ? { sub: o.jira } : {}) : { dim: true }) },
];
function tabKey(c: DeckCtx, tab: string): DeckKey {
  const t = TABS.find((x) => x.value === tab) ?? TABS[0];
  const o = offersOf(c);
  const said = t.say?.(o ?? { feature: "" }) ?? {};
  if (!c.f || (c.f.chat && !t.chat) || said.dim) return dim(t.icon, t.label);
  const on = c.w.report?.tab === t.value && (c.w.report.scope ?? "feature") === "feature";
  // Its programs have keys of their own, on a page further in (which shows the tab too).
  if (t.value === "run" && c.f.programs?.length) return { face: control(t.icon, t.label, { sub: `${c.f.programs.filter((p) => p.state === "running").length} / ${c.f.programs.length}`, ...(on ? { on: true as const } : {}) }), tap: { do: "page", page: "programs" } };
  return { face: control(t.icon, t.label, { ...said, ...(on ? { on: true as const } : {}) }), tap: { do: "window", command: `deckTab:${t.value}`, show: true } };
}
/** One of the open feature's programs: a press starts it, or stops it. */
function programKey(c: DeckCtx, p: DeckProgram): DeckKey {
  const f = c.f as DeckFeature;
  // A repo's only program is just called "run".
  const name = p.label === "run" ? p.repo : p.label;
  const tip = `${p.repo}: ${p.label}`;
  if (p.state === "stopping") return { face: control("square", name, { sub: "stopping…" }), tip };
  const tap: DeckDo = { do: "program", id: f.id, repo: p.repo, script: p.script, on: p.state !== "running" };
  if (p.state === "running") return { face: control("square", name, { sub: "running", on: true }), tap, tip: `Stops ${tip}` };
  if (p.state === "failed") return { face: control("play", name, { sub: `ended (${p.code})`, badge: "!", hot: "badge" }), tap, tip: `Starts ${tip} again` };
  return { face: control("play", name, { sub: name === p.repo ? "stopped" : p.repo }), tap, tip: `Starts ${tip}` };
}
/** Something the window offers for the open feature, or not. */
const offered = (c: DeckCtx, icon: DeckSign, label: string, what: string, n: number | undefined, show = false): DeckKey => (c.f && n ? { face: control(icon, label, { sub: prs(n) }), tap: doing(what, c.f, show) } : dim(icon, label));

/** A key that dictates while it is held. */
function talkKey(c: DeckCtx, label = "Talk"): DeckKey {
  if (!c.f) return dim("mic", label);
  const t = c.w.report?.talk;
  return {
    face: control("mic", t === "recording" ? "Listening" : t ? "Writing…" : label, t === "recording" ? { hot: "all" } : t ? { dim: true } : { sub: "hold" }),
    tap: { do: "talk", on: true },
    up: { do: "talk", on: false },
    tip: "Hold to dictate into the field you are in, else the message box. Nothing is sent",
  };
}

// ---- Answering ----

/** What it asks, in words. */
const askWords = (a: DeckAsk, v: DeckView): string => {
  if (a.kind === "permission") return `${a.tool}: ${a.text}`;
  if (a.kind === "window") return a.text;
  const n = v.chosen?.ask === a.id ? v.chosen.question : 0;
  return `${a.questions.length > 1 ? `${n + 1}/${a.questions.length}. ` : ""}${a.questions[n]?.question ?? ""}`;
};
const wideOf = (c: string): number => (/[A-Zmw@%&—]/.test(c) ? 1 : 0.65);
/** Letters of the strip at their smallest, on a strip 100 high; and how many lines of them there are. */
export const READ = { px: 20, lines: 3, side: 16 };
/** Whether a text can surely be read whole on a part of the strip: reckoned with letters wider than they are, so never wrongly yes. */
export function wholeOnStrip(text: string, wide: number): boolean {
  if (!/^[\x20-\x7e]+$/.test(text) || / {2}|^ | $/.test(text)) return false;
  const room = wide - 2 * READ.side;
  let lines = 1;
  let at = 0;
  for (const w of text.split(" ")) {
    const px = [...w].reduce((n, c) => n + wideOf(c), 0) * READ.px;
    if (px > room) return false;
    const next = at ? at + 0.65 * READ.px + px : px;
    if (next > room) lines++;
    at = next > room ? px : next;
  }
  return lines <= READ.lines;
}
/** The request can be read whole on this deck's strip. */
function onStrip(c: DeckCtx, a: DeckAsk): boolean {
  const s = c.m.strip;
  if (!s || a.kind !== "permission" || !a.whole || c.v.page !== "answer") return false;
  const part = c.use.strip("answer").find((p) => p.item.id === "ask");
  return Boolean(part && wholeOnStrip(askWords(a, c.v), ((s.w * part.wide) / stripRoom(c.m)) * (100 / s.h)));
}
/** What can be pressed to answer, in order. */
export function answerKeys(c: DeckCtx): DeckKey[] {
  const f = c.f;
  const ask = f?.ask;
  if (!f || !ask) return [];
  const inWindow: DeckKey = { face: control("eye", "In window"), tap: { do: "open", id: f.id, chat: ask.chat } };
  if (ask.kind === "window") return [inWindow];
  if (ask.kind === "permission") {
    // Allowed only where it can be read whole: in the window, or a short one on the strip. A key has room for a few words of it.
    const seen = (c.w.windowShown && c.w.report?.chat === ask.chat) || onStrip(c, ask);
    return [
      seen ? { face: { t: "text", text: "Allow", num: 1, tone: "choice" }, tap: { do: "allow", chat: ask.chat, ask: ask.id, allow: true } } : inWindow,
      { face: { t: "text", text: "Deny", num: 2, tone: "choice" }, tap: { do: "allow", chat: ask.chat, ask: ask.id, allow: false } },
    ];
  }
  const mine = c.v.chosen?.ask === ask.id ? c.v.chosen : { ask: ask.id, question: 0, picked: {} };
  const q = ask.questions[mine.question] ?? ask.questions[0];
  if (!q) return [inWindow];
  const n = ask.questions.indexOf(q);
  const picked = mine.picked[n] ?? [];
  const options = q.options.map((o, i): DeckKey => ({ face: { t: "text", text: o, num: i + 1, tone: picked.includes(o) ? "chosen" : "choice" }, tap: { do: "choose", ask: ask.id, question: n, option: o }, tip: o }));
  if (!q.multi) return options;
  return [...options, picked.length ? { face: control("send", n + 1 < ask.questions.length ? "Next one" : "Send"), tap: { do: "chosen", ask: ask.id, question: n } } : dim("send", n + 1 < ask.questions.length ? "Next one" : "Send")];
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
  if (question + 1 < ask.questions.length) return { view: { ...v, at: 0, cursor: undefined, chosen: { ask: ask.id, question: question + 1, picked } } };
  return { answers: Object.fromEntries(ask.questions.map((x, i) => [x.question, (picked[i] ?? []).join(", ")])) };
}

// ---- The window ----

/** The window's screens (the icons over the left pane, and what is under it). */
export const DECK_SCREENS: { value: string; icon: DeckSign; label: string }[] = [
  { value: "board", icon: "layout-grid", label: "Board" },
  { value: "planning", icon: "calendar-check", label: "Planning" },
  { value: "playbill", icon: "clapperboard", label: "Playbill" },
  { value: "auditions", icon: "mic", label: "Auditions" },
  { value: "automations", icon: "clock", label: "Automations" },
  { value: "coda", icon: "crosshair", label: "Coda" },
  { value: "tuning", icon: "activity", label: "Tuning" },
  { value: "todolist", icon: "list-todo", label: "Todo" },
  { value: "agents", icon: "bot", label: "Agents" },
  { value: "usage", icon: "chart-column", label: "Usage" },
  { value: "wishlist", icon: "sparkles", label: "Wishlist" },
  { value: "repertoire", icon: "archive", label: "Repertoire" },
  { value: "timeline", icon: "rotate-ccw-clock", label: "Timeline" },
  { value: "configure", icon: "settings", label: "Configure" },
  { value: "deck", icon: "p:keyboard", label: "Deck setup" },
];
const command = (c: string, show = true): DeckDo => ({ do: "window", command: c, ...(show ? { show: true as const } : {}) });
const simple = (id: string, group: DeckGroup, label: string, icon: DeckSign, hint: string, tap: DeckDo): DeckEntry => ({ id, group, label, icon, hint, key: () => ({ face: control(icon, label), tap }) });
/** One that acts on the open feature: dark while none is. */
const onOpen = (id: string, group: DeckGroup, label: string, icon: DeckSign, hint: string, tap: (f: DeckFeature) => DeckDo): DeckEntry => ({ id, group, label, icon, hint, key: (c) => (c.f ? { face: control(icon, label), tap: tap(c.f) } : dim(icon, label)) });
const steps = (id: string, group: DeckGroup, label: string, icon: DeckSign, hint: string, what: string): DeckEntry => ({ id, group, label, icon, hint, turn: () => ({ icon, label, left: command(`${what}:-1`, false), right: command(`${what}:1`, false) }) });

const pageName = (use: DeckInUse, id: string): string => use.pages[id]?.name ?? BUILTIN_PAGES.find((p) => p.id === id)?.label ?? "Page";

/** The parking lot's key, wherever it leads there. */
function lotKey(c: DeckCtx): DeckKey {
  const [parked, all] = [parkedHere(c.w), offDeck(c.w, c.slots)];
  if (c.v.page === "off") return { face: control("square-parking", "Parking lot", { on: true, sub: "home" }), tap: { do: "page", page: "home" } };
  if (!all.length) return dim("square-parking", "Parking lot", "Nothing is parked");
  const waits = parked.filter((f) => f.wants);
  const hot = waits.some((f) => f.state === "needs" || f.state === "failing");
  return {
    face: control("square-parking", "Parking lot", { sub: parked.length ? `${parked.length} parked` : `${all.length} without a key`, ...(waits.length ? { badge: String(waits.length), ...(hot ? { hot: "badge" as const } : {}) } : {}) }),
    tap: { do: "page", page: "off" },
    tip: parked.length ? `Parked: ${parked.map((f) => f.label).join(", ")}` : "Live features and chats without a key",
  };
}

const atWork = (n: number): string => (n ? `${n} at work` : "none at work");
/** Two presses stop everything; one lets it all carry on. */
function pauseKey(c: DeckCtx): DeckKey {
  const p = c.w.pause;
  const all: DeckDo = { do: "pause", on: true };
  if (!p) return { ...sure(c.v, "pause", "Pause all?", control("pause", "Pause all", { sub: atWork(c.w.agents ?? c.w.features.filter((f) => f.busy).length) }), all), tip: "Stops every agent until you resume it: a feature at a time, or all with this key" };
  return {
    face: control("play", "Resume all", { on: true, sub: `${p.stopped} paused` }),
    tap: { do: "pause", on: false },
    hold: all,
    tip: `Everything is paused${p.going ? `, but for ${p.going} you resumed; held down, those are paused too` : ""}`,
  };
}

/** News: the same on a key as on the strip. */
const news = (id: string, label: string, icon: DeckSign, hint: string, say: (c: DeckCtx, o: Record<string, string>) => { face: Omit<DeckInfoFace, "t">; tap?: DeckDo; tip?: string }, opts?: readonly DeckOption[]): DeckEntry => {
  const of = (c: DeckCtx, o: Record<string, string>) => {
    const s = say(c, o);
    return { ...s, face: { t: "info" as const, ...s.face } };
  };
  return { id, group: "To read", label, icon, hint, ...(opts ? { opts } : {}), key: of, strip: (c, o) => { const { face, tap } = of(c, o); return { face, ...(tap ? { tap } : {}) }; } };
};
const LIMITS = [
  { value: "five_hour", label: "Claude, 5 hours" },
  { value: "seven_day", label: "Claude, the week" },
  { value: "seven_day_opus", label: "Claude, the week for Opus" },
  { value: "seven_day_sonnet", label: "Claude, the week for Sonnet" },
  { value: "extra_usage", label: "Claude, extra usage" },
  { value: "copilot", label: "Copilot, the month" },
];
/** "14:30" today, else "Thu 09:00", or the day when that is far off. */
export function whenShort(at: number, now = Date.now()): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === new Date(now).toDateString()) return time;
  return at - now < 6.5 * 86_400_000 ? `${d.toLocaleDateString("en-GB", { weekday: "short" })} ${time}` : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function nextKey(c: DeckCtx): DeckKey {
  const list = wanting(c.w);
  return list.length ? { face: control("bell", "Next", { badge: String(list.length), ...(list[0].state === "needs" || list[0].state === "failing" ? { hot: "badge" as const } : {}) }), tap: { do: "next" }, tip: `Opens the most urgent: ${list[0].title}` } : dim("bell", "Next", "Nothing waits for you");
}

export const DECK_ENTRIES: readonly DeckEntry[] = [
  // Features
  {
    id: "feature",
    group: "Features",
    label: "A feature",
    icon: "p:rocket",
    hint: "The next of your features and chats, in the places you gave them, without those a key for one that wants you or is at work shows on the same page. Fills in order, over more pages when there are more",
    flow: {},
    key(c) {
      const n = c.place ?? c.n;
      const slot = placeBehind(c, n);
      const f = c.w.features.find((x) => x.id === c.once.shelf[n]);
      const drop: DeckDo | undefined = c.v.moving !== undefined ? { do: "drop", slot } : undefined;
      if (!f) {
        // An empty key takes the feature open in the window.
        const put: DeckDo | undefined = c.f && !c.slots.includes(c.f.id) && !elsewhere(c, c.f) ? { do: "put", id: c.f.id, slot } : undefined;
        return { face: { t: "empty" }, slot, ...(drop || put ? { tap: drop ?? put } : {}), tip: drop ? "Put it here" : put && c.f ? `Put ${c.f.title} here` : "An empty key" };
      }
      const open = f.id === c.f?.id;
      return { ...featureKey(f, { open, picked: c.v.moving === slot, tap: drop ?? (open ? { do: "page", page: "feature" } : opening(f)), ...(drop ? {} : { hold: { do: "pick", slot } }) }), slot };
    },
  },
  { id: "wants", group: "Features", label: "One that wants you", icon: "bell", hint: "The most urgent one now, then the next: these keys change by themselves. It has no second key on the page", flow: {}, key: (c) => listed(c, c.once.wants[c.n]) },
  { id: "working", group: "Features", label: "One at work", icon: "bot", hint: "A feature an agent works on now, unless a key shows it as one that wants you. These keys change by themselves", flow: {}, key: (c) => listed(c, c.once.working[c.n]) },
  { id: "offdeck", group: "Features", label: "One without a key", icon: "ellipsis", hint: "Features and chats that have no place of their own; hold one to give it a place", flow: { count: (c) => keyless(c).length }, key: (c) => { const f = keyless(c)[c.n]; return listed(c, f, f && { do: "put", id: f.id }); } },
  {
    id: "next",
    group: "Features",
    label: "Next",
    icon: "bell",
    hint: "Opens the most urgent of those waiting for you, with how many there are",
    key: nextKey,
  },
  {
    id: "nextBack",
    group: "Features",
    label: "Next, and back",
    icon: "bell",
    hint: "As Next; on a feature's page it goes back to where you were before you opened it, and from its programs to its page",
    key(c) {
      const next = nextKey(c);
      if (c.v.page !== "feature" && c.v.page !== "programs") return next;
      const calls = next.face.t === "control" && next.face.badge ? { badge: next.face.badge, ...(next.face.hot ? { hot: next.face.hot } : {}) } : {};
      return { face: control("arrow-left", "Back", calls), tap: { do: "back" }, tip: "Back to where you were" };
    },
  },
  {
    id: "orchestra",
    group: "Features",
    label: "Orchestra",
    icon: "clef-treble",
    hint: "Which orchestra the deck shows: each press the next, then all of them. Its badge counts what waits for you in the others",
    key(c) {
      if (!c.w.orchestras?.length) return dim("clef-treble", "Orchestra", "Nothing live is in an orchestra");
      const waits = hiddenWants(c.w);
      const look = c.w.looks?.find((l) => l.name === c.w.orchestra);
      const tint = tintColor(look);
      const hot = waits.some((f) => f.state === "needs" || f.state === "failing");
      return {
        face: control(look ? `i:${look.instrument}` : "clef-treble", c.w.orchestra ?? "All", { sub: "orchestra", ...(tint ? { tint } : {}), ...(waits.length ? { badge: String(waits.length), ...(hot ? { hot: "badge" as const } : {}) } : {}) }),
        tap: { do: "orchestra" },
        tip: waits.length ? `Waiting in other orchestras: ${waits.map((f) => f.label).join(", ")}` : c.w.orchestra ? "Shows the next orchestra" : "Every orchestra is shown; a press shows one at a time",
      };
    },
  },
  {
    id: "lot",
    group: "Features",
    label: "Parking lot",
    icon: "square-parking",
    hint: "Shows what you parked, in the orchestra the deck is on; pressed there, home. Its badge counts those that wait for you",
    key: lotKey,
  },
  {
    id: "slide",
    group: "Features",
    label: "Sideways",
    icon: "chevrons-left-right",
    hint: "Turned: home's features move to the side, a column at a time, when there are more than fit. Pressed: back to the first",
    key: (c) => (c.v.page === "home" && (c.v.slide || c.v.at) ? { face: control("arrow-left-to-line", "The first"), tap: { do: "slide" } } : dim("arrow-left-to-line", "The first", "Home shows its first features")),
    turn(c) {
      const s = slideOf(c.use, c.once.shelf, c.v);
      const [left, right]: DeckDo[] = [{ do: "slide", by: -1 }, { do: "slide", by: 1 }];
      const more = c.v.page === "home" && s.left + s.right > 0;
      return { icon: "chevrons-left-right", label: "Sideways", sub: more ? `${s.left ? `← ${s.left}` : ""}${s.left && s.right ? "  ·  " : ""}${s.right ? `${s.right} →` : ""}` : c.v.page === "home" ? "all in view" : "on Home", ...(more ? {} : { dim: true as const }), left, right };
    },
  },
  { id: "features", group: "Features", label: "Through the features", icon: "bell", hint: "Opens the one before or after, in the order of the keys", turn: (c) => ({ icon: "bell", label: c.f?.label ?? "Features", left: { do: "step", by: -1 }, right: { do: "step", by: 1 } }) },
  { id: "new", group: "Features", label: "New", icon: "plus", hint: "A new feature; held, a wish", key: () => ({ face: control("plus", "New", { sub: "hold: wish" }), tap: command("newFeature"), hold: command("addWish") }) },
  simple("wish", "Features", "Wish", "sparkles", "Adds a wish", command("addWish")),
  // The open feature
  { id: "self", group: "The open feature", label: "The open feature", icon: "p:compass", hint: "Its key: lit while its page is shown, and then a press goes back to where you were; from another page, to its page", key: (c) => (c.f ? featureKey(c.f, { open: true, on: c.v.page === "feature", tap: c.v.page === "feature" ? { do: "back" } : { do: "page", page: "feature" } }) : BLANK) },
  { id: "tab", group: "The open feature", label: "One of its tabs", icon: "message-circle", hint: "Shows the tab", opts: [{ id: "tab", label: "Tab", kind: "choice", choices: TABS, standard: "chat" }], key: (c, o) => tabKey(c, o.tab) },
  { id: "repo", group: "The open feature", label: "One of its repos", icon: "layers", hint: "Its PR and CI; opens the repo, held its PR on GitHub. Fills in order", flow: { count: (c) => c.f?.repos.length ?? 0 }, key: (c) => { const r = c.f?.repos[c.n]; return r ? repoKey(r) : BLANK; } },
  {
    id: "changes",
    group: "The open feature",
    label: "Changes",
    icon: "git-compare",
    hint: "Shows the changes, and the chat again",
    key(c) {
      if (!c.f?.repos.length) return dim("git-compare", "Changes");
      const on = c.w.report?.tab === "changes";
      const o = offersOf(c);
      return { face: control("git-compare", "Changes", { ...(o?.added || o?.deleted ? { sub: `+${o.added ?? 0} −${o.deleted ?? 0}` } : {}), ...(on ? { on: true as const } : {}) }), tap: command(on ? "showChat" : "showChanges") };
    },
  },
  onOpen("terminal", "The open feature", "Terminal", "terminal", "Opens and closes the terminal drawer", () => command("toggleTerminal")),
  {
    id: "keep",
    group: "The open feature",
    label: "Park",
    icon: "circle-parking",
    hint: "Sends the open feature to the parking lot: off the deck, and not among those that call for you. Pressed for a parked one, it is back on the keys",
    key(c) {
      if (!c.f) return dim("circle-parking", "Park");
      if (c.w.parked?.includes(c.f.id)) return { face: control("circle-parking-off", "Unpark", { sub: "back on the keys" }), tap: { do: "put", id: c.f.id } };
      if (!c.slots.includes(c.f.id)) return { face: control("plus", "Give a key", { sub: "hold: park" }), tap: { do: "put", id: c.f.id }, hold: { do: "takeOff", id: c.f.id } };
      return { face: control("circle-parking", "Park", { sub: c.f.label }), tap: { do: "takeOff", id: c.f.id }, tip: `Parks ${c.f.title}` };
    },
  },
  // Its work
  { id: "step", group: "Its work", label: "Next step", icon: "circle-check", hint: "What its header offers now: Create PRs, Fix CI or Merge (pressed twice)", key: stepKey },
  { id: "create", group: "Its work", label: "Create PRs", icon: "git-pull-request-create-arrow", hint: "Creates the PRs there are to create", key: (c) => offered(c, "git-pull-request-create-arrow", "Create PRs", "create", offersOf(c)?.create, true) },
  { id: "fix", group: "Its work", label: "Fix CI", icon: "wrench", hint: "Has the agents fix what fails", key: (c) => offered(c, "wrench", "Fix CI", "fix", offersOf(c)?.fix, true) },
  { id: "merge", group: "Its work", label: "Merge", icon: "git-merge", hint: "Merges the PRs that may be; always asks for a second press", key: (c) => { const n = offersOf(c)?.merge; return c.f && n ? mergeKey(c, c.f, n) : dim("git-merge", "Merge"); } },
  { id: "copilot", group: "Its work", label: "Ask Copilot", icon: "eye", hint: "Asks Copilot to review the open PRs", key: (c) => (c.f && offersOf(c)?.openPrs ? { face: control("eye", "Ask Copilot"), tap: doing("copilot", c.f) } : dim("eye", "Ask Copilot")) },
  {
    id: "autopilot",
    group: "Its work",
    label: "Autopilot",
    icon: "plane",
    hint: "Turns Autopilot on and off",
    key(c) {
      const a = offersOf(c)?.autopilot;
      if (!c.f || !a) return dim("plane", "Autopilot");
      return a === "on" ? { face: control("plane", "Autopilot", { on: true, sub: "on" }), tap: doing("manual", c.f) } : { face: control("plane", "Autopilot"), tap: doing("autopilot", c.f) };
    },
  },
  {
    id: "fight",
    group: "Its work",
    label: "Fight",
    icon: "swords",
    hint: "Starts a fight over the open PRs, and stops it",
    key(c) {
      const o = offersOf(c);
      if (c.f && o?.autopilot === "fight") return { face: control("swords", "Fight", { on: true, sub: "on" }), tap: doing("manual", c.f) };
      return c.f && o?.openPrs && o.autopilot === "can" ? { face: control("swords", "Fight"), tap: doing("fight", c.f) } : dim("swords", "Fight");
    },
  },
  {
    id: "run",
    group: "Its work",
    label: "Run",
    icon: "play",
    hint: "Starts the feature's programs, and stops them",
    key(c) {
      const f = c.f;
      if (!f?.run?.total) return dim("play", "Run");
      const on = f.run.running > 0;
      return { face: control(on ? "square" : "play", on ? "Stop" : "Run", { sub: `${f.run.running} / ${f.run.total}`, ...(on ? { on: true as const } : {}) }), tap: { do: "run", id: f.id, on: !on }, tip: on ? "Stops the open feature's programs" : "Starts the open feature's programs" };
    },
  },
  { id: "program", group: "Its work", label: "One of its programs", icon: "play", hint: "Starts it, and stops it. Fills in order: each repo's", flow: { count: (c) => c.f?.programs?.length ?? 0 }, key: (c) => { const p = c.f?.programs?.[c.n]; return p ? programKey(c, p) : BLANK; } },
  { id: "stop", group: "Its work", label: "Stop agent", icon: "octagon-x", hint: "Stops the agents working on the open feature; while everything is paused, lets this one carry on", key: (c) => (c.f?.held ? { face: control("play", "Resume", { sub: "this one", tint: "#ffc65c" }), tap: { do: "resume", id: c.f.id }, tip: "Lets this feature carry on; the rest stays paused" } : c.f?.busy ? { face: control("octagon-x", "Stop agent"), tap: { do: "stop", id: c.f.id } } : dim("octagon-x", "Stop agent")) },
  { id: "pause", group: "Its work", label: "Pause everything", icon: "pause", hint: "Stops every agent, in every hall, and starts none (wishes, automations, autopilot), to save usage. Pressed again, all carry on; one at a time with “Stop agent” on its page", key: pauseKey },
  // Answering
  {
    id: "answer",
    group: "Answering",
    label: "Answer",
    icon: "hand",
    hint: "Red when the open feature asks something: shows the Answer page",
    key: (c) => (c.f?.ask ? { face: control("hand", "Answer", c.v.page === "answer" ? { on: true } : { hot: "all" }), tap: c.v.page === "answer" ? { do: "page", page: "home" } : { do: "page", page: "answer" } } : dim("hand", "Answer")),
  },
  { id: "option", group: "Answering", label: "An answer", icon: "circle-check", hint: "The options of the question, or Allow and Deny. Fills in order", flow: { count: (c) => answerKeys(c).length }, key: (c) => { const k = answerKeys(c)[c.n]; return k ? { ...k, answer: c.n, ...(k.face.t === "text" && c.v.cursor === c.n ? { face: { ...k.face, cur: true as const } } : {}) } : BLANK; } },
  { id: "said", group: "Answering", label: "The question's words", icon: "message-circle", hint: "What is asked, over as many of these keys as there are", flow: {}, key: (c) => { const text = c.f?.ask ? askWords(c.f.ask, c.v) : c.v.page === "answer" ? "Nothing to answer" : ""; const t = overKeys(text, c.of)[c.n]; return t ? { face: { t: "text", text: t, tone: "said" }, tip: text } : BLANK; } },
  { id: "options", group: "Answering", label: "Through the answers", icon: "circle-check", hint: "Puts a frame on an answer; press with “The framed answer”", turn: (c) => { const on = c.v.cursor === undefined ? undefined : answerKeys(c)[c.v.cursor]?.face; return { icon: "circle-check", label: on?.t === "text" ? on.text : on?.t === "control" ? on.label : "Pick", left: { do: "cursor", by: -1 }, right: { do: "cursor", by: 1 } }; } },
  { id: "pick", group: "Answering", label: "The framed answer", icon: "circle-check", hint: "Gives the answer the dial has put its frame on", key: (c) => (c.v.cursor === undefined || !answerKeys(c)[c.v.cursor] ? dim("circle-check", "Answer") : { face: control("circle-check", "Answer"), tap: { do: "cursorPress" } }) },
  { id: "talk", group: "Answering", label: "Talk", icon: "mic", hint: "Dictates while it is held, into the message box or the field you are in. Nothing is sent", key: (c) => talkKey(c, c.v.page === "answer" && c.f?.ask?.kind === "question" ? "Say it" : "Talk") },
  // Your own
  {
    id: "prompt",
    group: "Your own",
    label: "A prompt",
    icon: "send",
    hint: "Your own words to the agent of the open chat: written in the message box, or sent at once",
    opts: [
      { id: "text", label: "What to say", kind: "long" },
      { id: "how", label: "On a press", kind: "choice", choices: [{ value: "write", label: "Write it in the message box" }, { value: "send", label: "Send it (pressed twice)" }], standard: "write" },
    ],
    key(c, o) {
      if (!o.text?.trim()) return dim("send", "Prompt", "No words given yet");
      const first = o.text.trim().split(/\s+/).slice(0, 2).join(" ");
      const name = first.length > 14 ? "Prompt" : first;
      if (!c.f) return dim("send", name, o.text);
      const say = command(`deckPrompt:${o.how === "send" ? "send" : "write"}:${c.f.id}:${o.text}`);
      return { ...(o.how === "send" ? sure(c.v, `prompt:${c.f.id}:${o.text}`, "Send it?", control("send", name, { sub: "send" }), say) : { face: control("send", name), tap: say }), tip: o.text };
    },
  },
  {
    id: "link",
    group: "Your own",
    label: "A web page",
    icon: "p:globe",
    hint: "Opens an address in your browser",
    opts: [{ id: "url", label: "Address", kind: "text", hint: "https://…" }],
    key(_c, o) {
      const host = /^https:\/\/(?:www\.)?([^/?#\s]+)/.exec(o.url ?? "")?.[1];
      return host ? { face: control("p:globe", host.split(".").at(-2) ?? host), tap: { do: "url", url: o.url }, tip: o.url } : dim("p:globe", "Web page", "It needs an address that begins with https://");
    },
  },
  // The window
  {
    id: "screen",
    group: "The window",
    label: "A screen",
    icon: "layout-grid",
    hint: "Shows the screen, and pressed again the feature. With its count; when that goes up for Planning, Auditions or Tuning, the key is in a colour that fades",
    opts: [{ id: "screen", label: "Screen", kind: "choice", choices: DECK_SCREENS, standard: "board" }],
    key(c, o) {
      const s = DECK_SCREENS.find((x) => x.value === o.screen) ?? DECK_SCREENS[0];
      const n = c.w.report?.counts?.[s.value];
      const on = c.w.report?.screen === s.value;
      const fresh = n ? c.w.fresh?.[s.value as FadingScreen] : undefined;
      return {
        face: control(s.icon, s.label, { ...(n ? { badge: String(n) } : {}), ...(on ? { on: true as const } : fresh ? { sub: `${fresh.by} new`, glow: fresh.glow } : {}) }),
        tap: command(`deckScreen:${s.value}`),
      };
    },
  },
  simple("back", "The window", "Back", "arrow-left", "Where you were before", command("back")),
  simple("forward", "The window", "Forward", "arrow-right", "Forward again", command("forward")),
  { id: "history", group: "The window", label: "Back and forward", icon: "rotate-ccw-clock", hint: "Through the places you have been", turn: () => ({ icon: "rotate-ccw-clock", label: "Back", left: command("back"), right: command("forward") }) },
  simple("write", "The window", "Write", "message-circle", "Puts the cursor in the message box", command("focusComposer")),
  simple("newChat", "The window", "New chat", "message-circle", "Another chat in the open feature", command("newChat")),
  { id: "scroll", group: "The window", label: "Scroll", icon: "chevrons-up-down", hint: "The chat, the changes or the list on screen", turn: () => ({ icon: "chevrons-up-down", label: "Scroll", left: command("deckScroll:-1", false), right: command("deckScroll:1", false) }) },
  { id: "chats", group: "The window", label: "Through the chats", icon: "message-circle", hint: "The open feature's chat before or after", turn: () => ({ icon: "message-circle", label: "Chats", left: command("prevChat", false), right: command("nextChat", false) }) },
  steps("message", "The window", "Your messages", "p:scroll-text", "The message of yours before or after, in the chat", "deckMessage"),
  steps("file", "The window", "File by file", "p:file-text", "In Changes: the file before or after", "deckFile"),
  steps("change", "The window", "Change by change", "git-compare", "In Changes: the change before or after, in the file", "deckChange"),
  { id: "hall", group: "The window", label: "Next hall", icon: "building", hint: "Shows the next hall in the window", key: (c) => (c.w.halls > 1 ? { face: control("building", c.w.hall ?? "Hall", { sub: "hall" }), tap: { do: "hall" }, tip: "Shows the next hall in the window" } : dim("building", "Hall")) },
  // The deck
  {
    id: "more",
    group: "The deck",
    label: "More / Home",
    icon: "ellipsis",
    hint: "The page with every screen; from any other page, home. Held: the next page",
    key(c) {
      if (c.v.page !== "home") return { face: control("house", "Home"), tap: { do: "page", page: "home" } };
      return { face: control("ellipsis", "More", c.pages > 1 ? { sub: `${c.v.at + 1} / ${c.pages}` } : {}), tap: { do: "page", page: "more" }, ...(c.pages > 1 ? { hold: { do: "turn", by: 1 } } : {}) };
    },
  },
  {
    id: "page",
    group: "The deck",
    label: "Go to a page",
    icon: "layers",
    hint: "Another page of the deck, yours or one of the app's; pressed there again, home",
    opts: [{ id: "page", label: "Page", kind: "page", standard: "home" }],
    key(c, o) {
      const at = Number(o.at) || 0;
      if (o.page === "off") return lotKey(c);
      if (at) return { face: control("eighth-notes", `Keys ${at + 1}`), tap: { do: "page", page: "home", at } };
      if (o.page === "home") return { face: control("house", "Home"), tap: { do: "page", page: "home" } };
      const here = c.v.page === o.page;
      return { face: control("layers", pageName(c.use, o.page), here ? { on: true } : {}), tap: { do: "page", page: here ? "home" : o.page } };
    },
  },
  { id: "turn", group: "The deck", label: "More keys", icon: "chevron-right", hint: "The rest of a page that does not fit on one", key: (c) => (c.pages > 1 ? { face: control("chevron-right", "More keys", { sub: `${c.v.at + 1} / ${c.pages}` }), tap: { do: "turn", by: 1 } } : BLANK) },
  { id: "pages", group: "The deck", label: "Through the pages", icon: "layers", hint: "Home's pages, then your own", turn: (c) => ({ icon: "layers", label: "Pages", ...(c.pages > 1 ? { sub: `${c.v.at + 1} / ${c.pages}` } : {}), left: { do: "turn", by: -1 }, right: { do: "turn", by: 1 } }) },
  {
    id: "stripView",
    group: "The deck",
    label: "The touch-screen",
    icon: "panel-bottom",
    hint: "What the strip shows: what the dials do, how Superconductor does, your own scripts. Its badge counts blocks that say something is wrong in a view you do not see",
    key(c) {
      const s = c.strip;
      if (!s || s.views.length < 2) return dim("panel-bottom", "Strip", c.m.strip ? "It has one view" : "This deck has no touch-screen");
      const bad = s.views.reduce((n, v, i) => n + (i === s.at ? 0 : v.bad), 0);
      return { face: control("panel-bottom", s.views[s.at].name, { sub: `strip ${s.at + 1} / ${s.views.length}`, ...(bad ? { badge: String(bad), hot: "badge" as const } : {}) }), tap: { do: "stripView", by: 1 }, hold: { do: "stripView", to: s.views[0].id }, tip: `The strip shows: ${s.views[s.at].name}. A press shows ${s.views[(s.at + 1) % s.views.length].name}, held the dials` };
    },
    turn: (c) => ({ icon: "panel-bottom", label: c.strip?.views[c.strip.at]?.name ?? "Strip", left: { do: "stripView", by: -1 }, right: { do: "stripView", by: 1 } }),
  },
  { id: "brightness", group: "The deck", label: "Brightness", icon: "sun", hint: "Brighter and darker", key: () => ({ face: control("sun", "Brightness"), tap: { do: "brightness" } }), turn: () => ({ icon: "sun", label: "Brightness", left: { do: "brightness", by: -10 }, right: { do: "brightness", by: 10 } }) },
  // To read
  { id: "dial", group: "To read", label: "What the dial does", icon: "chevrons-up-down", hint: "The names of the dial under it; touched, the dial is pressed" },
  {
    id: "ask",
    group: "To read",
    label: "What is asked",
    icon: "hand",
    hint: "The open feature's question or request, whole when it is short enough. Allow is then there also without the window",
    strip: (c) => (c.f?.ask ? { face: { t: "read", text: askWords(c.f.ask, c.v), tone: "ask" }, tap: { do: "page", page: "answer" } } : { face: { t: "read", text: "Nothing to answer", tone: "dim" } }),
  },
  {
    id: "reading",
    group: "To read",
    label: "Where in the changes",
    icon: "p:file-text",
    hint: "The file on screen, which one it is, and the change you are at",
    strip(c) {
      const r = c.w.report?.tab === "changes" ? c.w.report.reading : undefined;
      if (!r) return { face: { t: "read", text: "No changes on screen", tone: "dim" } };
      const cut = r.file.lastIndexOf("/");
      return { face: { t: "read", text: r.file.slice(cut + 1), sub: `File ${r.at} / ${r.of}${r.changes ? ` · change ${r.change ?? 0} / ${r.changes}` : ""}${cut > 0 ? ` · ${r.file.slice(0, cut)}` : ""}`, at: r.of ? r.at / r.of : 0 } };
    },
  },
  {
    id: "feed",
    group: "To read",
    label: "What is going on",
    icon: "activity",
    hint: "The most urgent thing waiting for you, else who is at work; touched, it opens",
    strip(c) {
      const list = wanting(c.w);
      const f = list[0];
      if (f) return { face: { t: "read", text: `${f.label}: ${f.waitingFor ?? "wants you"}`, ...(list.length > 1 ? { sub: `and ${list.length - 1} more` } : {}), ...(f.state === "needs" ? { tone: "ask" as const } : {}) }, tap: opening(f) };
      const busy = inView(c.w).filter((x) => x.busy);
      return { face: busy.length ? { t: "read", text: busy.map((x) => x.label).join(", "), sub: `${busy.length} at work${c.w.pause ? ", the rest is paused" : ""}` } : c.w.pause ? { t: "read", text: "Everything is paused", sub: `${c.w.pause.stopped} to carry on` } : { t: "read", text: "All quiet", tone: "dim" } };
    },
  },
  news("agents", "Agents at work", "bot", "How many chats an agent works in now; touched, the Agents screen", (c) => {
    const busy = c.w.features.filter((f) => f.busy);
    const n = c.w.agents ?? busy.length;
    return { face: { label: "Agents at work", value: String(n), ...(busy.length ? { sub: busy.map((f) => f.label).join(", ") } : { sub: c.w.pause ? "everything is paused" : "all quiet", tone: "off" as const }) }, tap: command("deckScreen:agents") };
  }),
  news("waiting", "Waiting for you", "bell", "How many features wait for you, in the orchestra the deck is on; touched, the most urgent opens", (c) => {
    const list = wanting(c.w);
    if (!list.length) return { face: { label: "Waiting for you", value: "0", sub: "nothing", tone: "off" } };
    return { face: { label: "Waiting for you", value: String(list.length), sub: list.map((f) => f.label).join(", "), tone: list[0].state === "needs" || list[0].state === "failing" ? "bad" : "warn" }, tap: { do: "next" } };
  }),
  news(
    "quota",
    "What is used of your plan",
    "gauge",
    "How much of a limit of your Claude or Copilot plan is used, and what it comes to at this pace: green when under 75 % at the end of its window, yellow up to 100, red when it runs out before; touched, the Usage screen",
    (c, o) => {
      const which = LIMITS.find((l) => l.value === o.which) ?? LIMITS[0];
      const u = c.w.usage?.(which.value === "copilot" ? "copilot" : "claude");
      const l = u?.limits.find((x) => x.id === which.value);
      const label = which.label.replace("Claude, the week for ", "Week, ");
      const tap = command("deckScreen:usage");
      if (!l) return { face: { label, value: "–", sub: !u ? "asking…" : u.failed ? "no answer, asks again" : u.login ? "run: claude auth login" : u.none ? "your login does not tell" : "no such limit", tone: "off" }, tap, ...(u?.why ? { tip: u.why } : {}) };
      const will = planForecast(l);
      // Without a window to look ahead in (what is bought beside the plan): by what is used.
      const tone = will?.tone ?? (l.used >= 90 ? "bad" : l.used >= 75 ? "warn" : undefined);
      const until = l.resets ? whenShort(l.resets) : undefined;
      const sub = !until ? "used" : l.used >= 100 ? `used up, until ${until}` : will?.out ? `runs out ${whenShort(will.out)}` : will && l.used > 0 ? `→ ${Math.round(will.end)} % at ${until}` : `used, until ${until}`;
      const tip = until && will && l.used > 0 && l.used < 100 ? `At the pace so far ${will.out ? `it is used up ${whenShort(will.out)}` : `${Math.round(will.end)} % is used in the end`}. It begins again ${until}` : undefined;
      return { face: { label, value: `${Math.round(l.used)} %`, sub, at: l.used / 100, ...(tone ? { tone, lit: true as const } : {}) }, tap, ...(tip ? { tip } : {}) };
    },
    [{ id: "which", label: "Which limit", kind: "choice", choices: LIMITS, standard: "five_hour" }],
  ),
  news(
    "script",
    "From one of your scripts",
    "scroll-text",
    "What a script of yours found (Configure → Stream Deck says how to make one). Touched, the page it names opens, else it runs again",
    (c, o) => {
      const b = c.w.info?.find((x) => x.id === o.block);
      if (!b) return { face: { label: o.block ? infoLabel(o.block) : "A script", value: "–", sub: o.block ? "nothing by that name now" : "choose which", tone: "off" } };
      return { face: { label: b.label, value: b.value, ...(b.sub ? { sub: b.sub } : {}), ...(b.tone ? { tone: b.tone } : {}), ...(b.at === undefined ? {} : { at: b.at }) }, tap: b.url ? { do: "url", url: b.url } : { do: "info", script: b.script }, tip: b.url ?? `Runs ${b.script} again` };
    },
    [{ id: "block", label: "Which block", kind: "script" }],
  ),
  { id: "blank", group: "To read", label: "Nothing", icon: "square", hint: "An empty part of the strip", strip: () => ({ face: { t: "read", text: "" } }) },
  { id: "title", group: "To read", label: "The open feature", icon: "p:compass", hint: "Its whole title, and what it waits for", strip: (c) => (c.f ? { face: { t: "read", text: c.f.title, ...(c.f.waitingFor ? { sub: `waiting for: ${c.f.waitingFor}` } : {}) }, tap: { do: "page", page: "feature" } } : { face: { t: "read", text: "No feature open", tone: "dim" } }) },
  {
    id: "status",
    group: "To read",
    label: "In a few words",
    icon: "bell",
    hint: "The open feature, how many wait for you, and the page",
    strip(c) {
      const n = wanting(c.w).length;
      return { face: { t: "read", text: `${c.f ? c.f.label : "Superconductor"} · ${n ? `${n} for you` : "all quiet"}${c.pages > 1 ? ` · ${c.v.at + 1}/${c.pages}` : ""}` } };
    },
  },
];
const BY_ID = new Map(DECK_ENTRIES.map((e) => [e.id, e]));
export const deckEntry = (id: string): DeckEntry | undefined => BY_ID.get(id);
/** An item's options, with what is meant where nothing was chosen. */
export const optionsOf = (e: DeckEntry, it: DeckItem): Record<string, string> => ({ ...Object.fromEntries((e.opts ?? []).flatMap((o) => (o.standard ? [[o.id, o.standard]] : []))), ...it.opt });
/** An item in words, for a list: "A screen: Board". */
export function itemName(it: DeckItem, use: DeckInUse): string {
  const e = deckEntry(it.id);
  if (!e) return `Unknown (${it.id})`;
  if (it.label) return it.label;
  const o = optionsOf(e, it);
  const first = e.opts?.[0];
  const chosen = first?.kind === "choice" ? first.choices?.find((c) => c.value === o[first.id])?.label : first?.kind === "page" ? pageName(use, o[first.id]) : o[first?.id ?? ""];
  return chosen ? `${e.label}: ${chosen.length > 30 ? `${chosen.slice(0, 29)}…` : chosen}` : e.label;
}
