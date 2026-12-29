// How a Stream Deck is set up: what is on its keys, its dials and its strip, as plain data (docs/DECISIONS.md, 407). A
// setup holds only what the user changed; the rest is the app's standard for that model, so a better standard reaches
// everybody who did not choose otherwise. What an item is and does is the catalogue's (deckitems.ts).
import { type DeckModel, type DeckModelId, deckModel, isDeckModel } from "./deck.ts";

/** Something on a key, or what a dial does: an entry of the catalogue, with its options. */
export type DeckItem = {
  id: string;
  opt?: Record<string, string>;
  /** The user's own words and sign for it. */
  label?: string;
  icon?: string;
};
export type DeckDialSetup = {
  turn?: DeckItem;
  press?: DeckItem;
  /** Which of the two the strip names first (the turn, when nothing is said). */
  named?: "press";
};
/** A part of the strip, over so many dials. */
export type DeckPartSetup = { item: DeckItem; wide: number };
/**
 * What the strip can show instead of the dials' names, a key goes through them: parts in half dials, so that news can
 * be narrow. `auto`: the blocks of the user's scripts, laid out by the widths they ask for, over as many views as that takes.
 */
export type DeckViewSetup = { id: string; name: string } & ({ parts: DeckPartSetup[]; auto?: undefined } | { auto: true; parts?: undefined });
/** The view with the dials' names. */
export const DIALS_VIEW = "dials";
/** The dials and the strip may be others while you do certain things. */
export const SITUATIONS = [
  { id: "always", label: "Always", hint: "Unless one of the others says otherwise" },
  { id: "changes", label: "In Changes", hint: "While the window shows a repo's changes" },
  { id: "answer", label: "Answering", hint: "On the deck's Answer page" },
] as const;
export type DeckSituation = (typeof SITUATIONS)[number]["id"];

/** The app's own pages. `home` is where the deck starts and returns to. */
export const BUILTIN_PAGES = [
  { id: "home", label: "Home", hint: "Your features and chats" },
  { id: "feature", label: "A feature", hint: "The open feature: shown when it is opened from the deck" },
  { id: "programs", label: "Programs", hint: "What the open feature can run: each started and stopped by its key" },
  { id: "answer", label: "Answer", hint: "What the open feature asks" },
  { id: "more", label: "More", hint: "Every screen, and the pages there are" },
  { id: "off", label: "Parking lot", hint: "What you parked, and the other features and chats without a key" },
] as const;
export const isBuiltinPage = (id: string): boolean => BUILTIN_PAGES.some((p) => p.id === id);

export type DeckPageSetup = {
  /** For a page of the user's own. */
  name?: string;
  /** One per key of the deck, in reading order. Those that are the same on every page (`everywhere`) go before. */
  keys: (DeckItem | null)[];
};
/** Null: as in "always", also where the standard has others. */
export type DeckSetup = {
  id: string;
  name: string;
  model: DeckModelId;
  /** The keys that are the same on every page, by the key's number. */
  everywhere?: Record<string, DeckItem>;
  pages?: Record<string, DeckPageSetup>;
  dials?: Partial<Record<DeckSituation, DeckDialSetup[] | null>>;
  strip?: Partial<Record<DeckSituation, DeckPartSetup[] | null>>;
  /** The strip's other views, all of them. */
  views?: DeckViewSetup[];
};
export type DeckSetups = {
  list: DeckSetup[];
  /** Which one each model uses; the standard when none is named. */
  use: Partial<Record<DeckModelId, string>>;
};
export const NO_SETUPS: DeckSetups = { list: [], use: {} };
/** The setup a model uses, if it is one of the user's. */
export const setupFor = (s: DeckSetups, model: DeckModelId): DeckSetup | undefined => s.list.find((x) => x.model === model && x.id === s.use[model]);

export const item = (id: string, opt?: Record<string, string>): DeckItem => ({ id, ...(opt ? { opt } : {}) });
/** "screen:tuning" is the entry with its option of the same name. */
const items = (ids: string): DeckItem[] =>
  ids.split(" ").map((x) => {
    const [id, opt] = x.split(":");
    return item(id, opt ? { [id]: opt } : undefined);
  });
const d = (turn: string, press?: DeckItem | string, named?: "press"): DeckDialSetup => ({ turn: item(turn), ...(press ? { press: typeof press === "string" ? item(press) : press } : {}), ...(named ? { named } : {}) });
const label = (n = 1): DeckPartSetup[] => Array.from({ length: n }, () => ({ item: item("dial"), wide: 1 }));
const part = (id: string, wide: number): DeckPartSetup => ({ item: item(id), wide });

// ---- The standard ----

type Standard = { everywhere: Record<string, DeckItem>; dials: Partial<Record<DeckSituation, DeckDialSetup[]>>; strip: Partial<Record<DeckSituation, DeckPartSetup[]>> };
/** The keys that are the same on every page: the last ones, in this order. */
const LAST: Record<DeckModelId, string> = {
  mini: "next more",
  neo: "next more",
  // The dials have Next, Talk and More: every key is a feature.
  plus: "",
  mk2: "next answer talk step more",
  xl: "next answer talk changes run step new more",
  "plus-xl": "screen:planning screen:playbill screen:auditions screen:coda screen:tuning orchestra lot keep answer changes run step new stripView",
  studio: "",
};
const last = (m: DeckModel): Record<string, DeckItem> => {
  // The Studio is two long rows: its control keys are a block at the right.
  if (m.id === "studio") return Object.fromEntries(items("next answer talk changes run step new more").map((x, i) => [(Math.floor(i / 4) + 1) * m.cols - 4 + (i % 4), x]));
  const list = LAST[m.id] ? items(LAST[m.id]) : [];
  return Object.fromEntries(list.map((x, i) => [m.cols * m.rows - list.length + i, x]));
};
const DIALS: Partial<Record<DeckModelId, Pick<Standard, "dials" | "strip">>> = {
  plus: {
    dials: {
      always: [d("features", "nextBack"), d("scroll", "talk", "press"), d("slide", "slide"), d("pages", "more", "press")],
      changes: [d("features", "nextBack"), d("file", "talk"), d("change", "changes"), d("pages", "more", "press")],
      answer: [d("options", "pick"), d("scroll", "talk", "press"), d("brightness"), d("pages", "more", "press")],
    },
    strip: { always: label(4), changes: [...label(), part("reading", 2), ...label()], answer: [...label(), part("ask", 2), ...label()] },
  },
  "plus-xl": {
    dials: {
      always: [d("features", "nextBack"), d("scroll", "talk", "press"), d("slide", "slide"), d("chats", "write"), d("history", item("screen", { screen: "board" })), d("pages", "more", "press")],
      changes: [d("features", "nextBack"), d("file", "talk"), d("change"), d("scroll", "changes"), d("history", item("screen", { screen: "board" })), d("pages", "more", "press")],
      answer: [d("options", "pick"), d("scroll", "talk", "press"), d("brightness"), d("chats", "write"), d("history"), d("pages", "more", "press")],
    },
    strip: { always: label(6), changes: [...label(), part("reading", 2), ...label(3)], answer: [...label(), part("ask", 4), ...label()] },
  },
  studio: { dials: { always: [d("features", "nextBack"), d("pages", "more", "press")], answer: [d("options", "pick"), d("pages", "more", "press")] }, strip: {} },
  neo: { dials: {}, strip: { always: [part("status", 1)] } },
};
const quota = (which: string): DeckPartSetup => ({ item: item("quota", { which }), wide: 2 });
/** The strip's other views, on every deck that has one: how Superconductor itself does, then the user's scripts. */
const viewsOf = (m: DeckModel): DeckViewSetup[] => [
  { id: "app", name: "Superconductor", parts: m.dials ? [part("agents", 2), part("waiting", 2), quota("five_hour"), quota("seven_day"), ...(m.dials > 4 ? [part("feed", 4)] : [])] : [part("agents", 1), { ...quota("five_hour"), wide: 1 }] },
  { id: "scripts", name: "Scripts", auto: true },
];

// ---- A setup in use ----

export type DeckInUse = {
  model: DeckModel;
  everywhere: Record<string, DeckItem>;
  /** The keys left for a page, by the row they are in. */
  rows: number[][];
  pages: Record<string, DeckPageSetup>;
  dials(s: DeckSituation): DeckDialSetup[];
  strip(s: DeckSituation): DeckPartSetup[];
  views: DeckViewSetup[];
};
/** How wide a view of news is: twice as many parts as dials. */
export const viewRoom = (m: DeckModel): number => stripRoom(m) * 2;
export const NOTHING: DeckItem = item("blank");
/** How many parts a strip has room for: one over each dial, or the whole of it. */
export const stripRoom = (m: DeckModel): number => (m.strip ? m.dials || 1 : 0);

export function inUse(m: DeckModel, own?: DeckSetup): DeckInUse {
  const std = DIALS[m.id] ?? { dials: {}, strip: {} };
  const everywhere = own?.everywhere ?? last(m);
  const pick = <T,>(mine: Partial<Record<DeckSituation, T[] | null>> | undefined, app: Partial<Record<DeckSituation, T[]>>, s: DeckSituation): T[] => {
    const here = mine?.[s];
    if (here) return here;
    if (here === undefined && s !== "always" && app[s]) return app[s];
    return mine?.always ?? app.always ?? [];
  };
  return {
    model: m,
    everywhere,
    rows: Array.from({ length: m.rows }, (_, r) => Array.from({ length: m.cols }, (_, c) => r * m.cols + c).filter((k) => !everywhere[k])).filter((r) => r.length),
    pages: own?.pages ?? {},
    dials: (s) => Array.from({ length: m.dials }, (_, i) => pick(own?.dials, std.dials, s)[i] ?? {}),
    strip: (s) => fitParts(pick(own?.strip, std.strip, s), stripRoom(m)),
    views: m.strip ? (own?.views ?? viewsOf(m)) : [],
  };
}
/** Whether something here differs from the "always" of it, by the user's choice or the standard's. */
export function hasOwn(m: DeckModel, own: DeckSetup | undefined, s: DeckSituation): boolean {
  if (s === "always") return true;
  const mine = own?.dials?.[s];
  return mine !== undefined ? mine !== null : Boolean(DIALS[m.id]?.dials[s]);
}

/** Parts that fill the strip exactly: cut where they are too many; where they are too few the dials' labels, or what `filler` is. */
export function fitParts(parts: DeckPartSetup[], room: number, filler: DeckItem = item(room === 1 ? "status" : "dial")): DeckPartSetup[] {
  const out: DeckPartSetup[] = [];
  let left = room;
  for (const p of parts) {
    if (left <= 0) break;
    const wide = Math.min(Math.max(1, Math.round(p.wide)), left);
    out.push({ ...p, wide });
    left -= wide;
  }
  // Room for nothing is one gap; each dial has its own label.
  if (filler.id === NOTHING.id && left > 0) out.push({ item: filler, wide: left });
  else while (left-- > 0) out.push({ item: filler, wide: 1 });
  return out;
}

// ---- Changing one ----

/** The first dial a part is over. */
export const partAt = (parts: readonly { wide: number }[], i: number): number => parts.slice(0, i).reduce((n, p) => n + p.wide, 0);
/** A part made wider or narrower: its neighbours after it give way, and what comes free names its dials (or is `filler`). */
export function resizePart(parts: DeckPartSetup[], i: number, wide: number, room: number, filler?: DeckItem): DeckPartSetup[] {
  // Empty room further on is taken before a neighbour is made narrower.
  if (filler && wide > parts[i].wide) {
    let need = Math.min(wide, room) - parts[i].wide;
    parts = parts.flatMap((p, k) => {
      if (k <= i || p.item.id !== filler.id || need <= 0) return [p];
      const less = Math.min(need, p.wide);
      need -= less;
      return less === p.wide ? [] : [{ ...p, wide: p.wide - less }];
    });
    const had = wide - Math.max(0, need);
    parts = parts.map((p, k) => (k === i ? { ...p, wide: had } : p));
  }
  const from = partAt(parts, i);
  const to = Math.min(from + Math.max(1, wide), room);
  const out = [...parts.slice(0, i), { ...parts[i], wide: to - from }];
  let at = from + parts[i].wide;
  // Only the freed room, or what is left of the parts after it.
  if (filler && to < at) out.push({ item: filler, wide: at - to });
  else for (let k = to; k < at; k++) out.push(...label());
  for (const p of parts.slice(i + 1)) {
    const end = at + p.wide;
    const rest = end - Math.max(at, to);
    if (rest > 0) out.push({ ...p, wide: rest });
    at = end;
  }
  return fitParts(out, room, filler);
}

const TEXT_MAX = 4_000;
const word = (x: unknown, max = 60): string | undefined => (typeof x === "string" && x.trim() ? x.slice(0, max) : undefined);
function readItem(x: unknown): DeckItem | undefined {
  const o = (x && typeof x === "object" ? x : {}) as Partial<DeckItem>;
  const id = word(o.id);
  if (!id) return undefined;
  const opt = o.opt && typeof o.opt === "object" ? Object.entries(o.opt).flatMap(([k, v]) => (typeof v === "string" && v ? [[k.slice(0, 40), v.slice(0, TEXT_MAX)] as const] : [])) : [];
  const [name, icon] = [word(o.label, 40), word(o.icon)];
  return { id, ...(opt.length ? { opt: Object.fromEntries(opt) } : {}), ...(name ? { label: name } : {}), ...(icon ? { icon } : {}) };
}
const isSituation = (x: string): x is DeckSituation => SITUATIONS.some((s) => s.id === x);
/** A setup as it should be, whatever is in it (a file, or one pasted). An item this version does not know is kept: it shows as an empty key. */
export function readSetup(raw: unknown): DeckSetup | undefined {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const id = word(o.id);
  if (!id || !isDeckModel(o.model)) return undefined;
  const m = deckModel(o.model);
  const entries = (x: unknown): [string, unknown][] => (x && typeof x === "object" && !Array.isArray(x) ? Object.entries(x) : []);
  const everywhere = entries(o.everywhere).flatMap(([k, v]) => {
    const it = readItem(v);
    return /^\d+$/.test(k) && Number(k) < m.cols * m.rows && it ? [[String(Number(k)), it] as const] : [];
  });
  const pages = entries(o.pages)
    .slice(0, 60)
    .flatMap(([k, v]) => {
      const p = (v ?? {}) as Partial<DeckPageSetup>;
      if (!/^[\w-]{1,40}$/.test(k) || k === "__proto__" || !Array.isArray(p.keys)) return [];
      const name = word(p.name, 40);
      return [[k, { ...(name ? { name } : isBuiltinPage(k) ? {} : { name: "Page" }), keys: Array.from({ length: m.cols * m.rows }, (_, i) => readItem(p.keys?.[i]) ?? null) }] as const];
    });
  const sets = <T,>(x: unknown, read: (y: unknown) => T, max: number) => entries(x).flatMap(([k, v]) => (isSituation(k) && (v === null || Array.isArray(v)) ? [[k, v === null ? null : v.slice(0, max).map(read)] as const] : []));
  const dials = sets(o.dials, (y): DeckDialSetup => {
    const z = (y ?? {}) as Partial<DeckDialSetup>;
    const [turn, press] = [readItem(z.turn), readItem(z.press)];
    return { ...(turn ? { turn } : {}), ...(press ? { press } : {}), ...(z.named === "press" ? { named: "press" as const } : {}) };
  }, m.dials);
  const readPart = (y: unknown, none: DeckItem): DeckPartSetup => {
    const z = (y ?? {}) as Partial<DeckPartSetup>;
    return { item: readItem(z.item) ?? none, wide: typeof z.wide === "number" && z.wide >= 1 ? Math.min(Math.round(z.wide), 100) : 1 };
  };
  const strip = sets(o.strip, (y) => readPart(y, item("dial")), stripRoom(m));
  const seen = new Set<string>([DIALS_VIEW]);
  const views = (Array.isArray(o.views) ? o.views : []).slice(0, 30).flatMap((x): DeckViewSetup[] => {
    const v = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const key = typeof v.id === "string" && /^[\w-]{1,40}$/.test(v.id) && !seen.has(v.id) ? v.id : undefined;
    if (!key || (!v.auto && !Array.isArray(v.parts))) return [];
    seen.add(key);
    const named = { id: key, name: word(v.name, 40) ?? "View" };
    return [v.auto ? { ...named, auto: true } : { ...named, parts: (v.parts as unknown[]).slice(0, viewRoom(m)).map((y) => readPart(y, NOTHING)) }];
  });
  return {
    id,
    name: word(o.name) ?? "Setup",
    model: m.id,
    ...(o.everywhere && typeof o.everywhere === "object" ? { everywhere: Object.fromEntries(everywhere) } : {}),
    ...(pages.length ? { pages: Object.fromEntries(pages) } : {}),
    ...(dials.length ? { dials: Object.fromEntries(dials) } : {}),
    ...(strip.length ? { strip: Object.fromEntries(strip) } : {}),
    ...(Array.isArray(o.views) && m.strip ? { views } : {}),
  };
}
export function readSetups(raw: unknown): DeckSetups {
  const o = (raw && typeof raw === "object" ? raw : {}) as Partial<DeckSetups>;
  const seen = new Set<string>();
  const list = (Array.isArray(o.list) ? o.list : []).slice(0, 100).flatMap((x) => {
    const s = readSetup(x);
    return s && !seen.has(s.id) ? (seen.add(s.id), [s]) : [];
  });
  const use = Object.entries(o.use ?? {}).filter(([m, id]) => list.some((s) => s.model === m && s.id === id));
  return { list, use: Object.fromEntries(use) };
}
