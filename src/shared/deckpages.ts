// A Stream Deck as it is now: a setup (decksetup.ts) filled from the catalogue (deckitems.ts) with what is known. The
// same for a deck on USB, the one on screen and the configurator's preview.
import { type DeckDo, type DeckKey, type DeckModel, type DeckSlots, type DeckStripPart, type DeckTurn, type DeckView, type DeckWorld, HOME, openFeature } from "./deck.ts";
import { packInfo } from "./deckinfo.ts";
import { answerKeys, BLANK, DECK_SCREENS, type DeckCtx, deckEntry, homePages, homeRows, keyless, onceOf, optionsOf, placeOf, slideOf } from "./deckitems.ts";
import { BUILTIN_PAGES, type DeckDialSetup, type DeckInUse, type DeckItem, type DeckPartSetup, type DeckSetup, type DeckSituation, DIALS_VIEW, fitParts, inUse, isBuiltinPage, item, NOTHING, partAt, viewRoom } from "./decksetup.ts";

/** One item as a key. */
export function keyOf(it: DeckItem | null | undefined, c: DeckCtx): DeckKey {
  if (!it) return BLANK;
  const e = deckEntry(it.id);
  // From a newer version, or gone in this one.
  if (!e?.key) return { ...BLANK, tip: `Not known here: ${it.id}` };
  const k = e.key(c, optionsOf(e, it));
  if (k.face.t !== "control" || (!it.label && !it.icon)) return k;
  return { ...k, face: { ...k.face, ...(it.label ? { label: it.label } : {}), ...(it.icon ? { icon: it.icon as typeof k.face.icon } : {}) } };
}

/** The items of one of the app's pages that the user has not made their own. By rows; a small deck gets them one after another. */
function standardRows(page: string, c: DeckCtx): (DeckItem | null)[][] {
  const { w, f, m, use, once } = c;
  const width = Math.max(...use.rows.map((r) => r.length), 1);
  const many = (id: string, n: number) => Array.from({ length: n }, () => item(id));
  const tab = (t: string) => item("tab", { tab: t });
  // What this deck has on every page needs no second place.
  const always = Object.values(use.everywhere).map((x) => x.id);
  const others = (ids: string) => ids.split(" ").flatMap((id) => (always.includes(id) ? [] : [item(id)]));
  if (page === "feature" && f?.chat) return [[item("self"), tab("chat"), tab("artifacts")], others("terminal stop keep")];
  if (page === "feature") return [[item("self"), ...["chat", "plan", "todo", "artifacts", "run", "prs", "jira"].map(tab)], many("repo", f?.repos.length ?? 0), others("autopilot fight fix copilot merge terminal stop keep")];
  if (page === "programs") {
    const all = many("program", f?.programs?.length ?? 0);
    return [[item("self"), ...others("run")], ...Array.from({ length: Math.ceil(all.length / width) }, (_, i) => all.slice(i * width, (i + 1) * width))];
  }
  if (page === "answer") {
    const keys = many("option", answerKeys(c).length);
    const say = f?.ask?.kind === "question" ? [item("talk")] : [];
    // A small deck has room for the start of the question only; the window shows it whole.
    if (use.rows.length < 2 || width < 5) return [[...many("said", 1), ...keys, ...say]];
    const rows: (DeckItem | null)[][] = Array.from({ length: Math.ceil(keys.length / width) }, (_, i) => keys.slice(i * width, (i + 1) * width));
    // To say it instead has one place, however many answers there are: at the end of a row.
    const end = rows.at(-1);
    if (say.length && end && end.length < width) end.push(...Array<null>(width - 1 - end.length).fill(null), ...say);
    else if (say.length) rows.push(say);
    return [[item("self"), ...many("said", Math.min(width - 1, 11))], ...rows];
  }
  if (page === "off") return [many("offdeck", keyless(c).length)];
  // More: the controls this deck has no key or dial for, the screens, and the rest.
  const all = [...Object.values(use.everywhere), ...use.dials("always").flatMap((d) => [d.press, d.turn])].map((x) => (x?.id === "nextBack" ? "next" : x?.id));
  const missing = ["next", "answer", "talk", "changes", "run", "step", "pause", "new", "orchestra", "lot", "keep", ...(m.strip ? ["stripView"] : [])].filter((id) => !all.includes(id)).map((id) => item(id));
  const here = Object.values(use.everywhere).flatMap((x) => (x.id === "screen" ? [x.opt?.screen] : []));
  const rest = [
    item("back"),
    item("forward"),
    ...(w.halls > 1 ? [item("hall")] : []),
    ...Array.from({ length: homePages(once.shelf, use) - 1 }, (_, i) => item("page", { page: "home", at: String(i + 1) })),
    ...Object.keys(use.pages).filter((id) => !isBuiltinPage(id)).map((id) => item("page", { page: id })),
    ...(all.includes("brightness") ? [] : [item("brightness")]),
  ];
  const row = (list: DeckItem[]) => Array.from({ length: Math.ceil(list.length / width) }, (_, i) => list.slice(i * width, (i + 1) * width));
  return [...row(missing), ...row(DECK_SCREENS.filter((s) => !here.includes(s.value)).map((s) => item("screen", { screen: s.value }))), ...row(rest)];
}
/** What a row is too long for (the last ones have fewer free keys on some decks) goes to the end of the row above, where that has room for it. */
function settled(rows: (DeckItem | null)[][], use: DeckInUse): (DeckItem | null)[][] {
  const out = rows.map((r) => [...r]);
  for (let i = Math.min(out.length, use.rows.length) - 1; i > 0; i--) {
    const [room, above] = [use.rows[i].length, use.rows[i - 1].length];
    const over = out[i].length - room;
    if (over <= 0 || out[i - 1].length + over > above) continue;
    out[i - 1].push(...Array<null>(above - out[i - 1].length - over).fill(null), ...out[i].splice(room));
  }
  return out;
}
const fits = (rows: unknown[][], use: DeckInUse): boolean => rows.length <= use.rows.length && rows.every((r, i) => r.length <= use.rows[i].length);

type Body = { keys: DeckKey[]; at: number; pages: number };
/** Draws items, the ones that fill in order each with its number. `total`: over several of the deck's pages, all at once. */
function draw(list: { key: number; it: DeckItem | null }[], c: DeckCtx): Body {
  const keys = Array<DeckKey>(c.m.cols * c.m.rows).fill(BLANK);
  const of = new Map<string, number>();
  for (const { it } of list) if (it && deckEntry(it.id)?.flow) of.set(it.id, (of.get(it.id) ?? 0) + 1);
  // Those that do not fit go on over more pages: turned by a key for it, else by the last of them.
  const turner = list.some((x) => x.it?.id === "turn");
  let pages = c.v.page === "home" ? c.pages : 1;
  const per = new Map<string, number>();
  for (const [id, n] of of) {
    const total = deckEntry(id)?.flow?.count?.(c) ?? 0;
    if (total <= n) continue;
    const room = turner || n === 1 ? n : n - 1;
    per.set(id, room);
    pages = Math.max(pages, Math.ceil(total / room));
  }
  const at = ((c.v.at % pages) + pages) % pages;
  const v = { ...c.v, at };
  const home = c.v.page === "home";
  const seen = new Map<string, number>();
  for (const { key, it } of list) {
    const n = it ? (seen.get(it.id) ?? 0) : 0;
    if (it) seen.set(it.id, n + 1);
    const room = it ? per.get(it.id) : undefined;
    const last = room !== undefined && n >= room;
    keys[key] = keyOf(last ? item("turn") : it, { ...c, v, pages, ...(home && it?.id === "feature" ? { place: placeOf(c.use, v, n) } : {}), n: room === undefined ? n : at * room + n, of: (it && of.get(it.id)) ?? 1 });
  }
  return { keys, at, pages };
}
/** One of the app's own pages, as the standard has it. */
function standard(page: string, c: DeckCtx, fixed: { key: number; it: DeckItem }[]): Body {
  const free = c.use.rows.flat();
  if (page === "home") return draw([...free.map((key) => ({ key, it: item("feature") })), ...fixed].sort((a, b) => a.key - b.key), c);
  const plain = standardRows(page, c);
  const rows = settled(plain, c.use);
  if (fits(rows, c.use)) return draw([...rows.flatMap((r, i) => r.map((it, j) => ({ key: c.use.rows[i][j], it }))), ...fixed], c);
  // Not as rows: one after another, over pages. On a small deck, what cannot be pressed now only takes room.
  const flat = plain.flat();
  const kinds = new Map<string, number>();
  const drawn = flat.flatMap((it) => {
    const n = it ? (kinds.get(it.id) ?? 0) : 0;
    if (it) kinds.set(it.id, n + 1);
    const k = keyOf(it, { ...c, n, of: flat.filter((x) => x?.id === it?.id).length });
    return k.face.t === "blank" || (k.face.t === "control" && k.face.dim) ? [] : [k];
  });
  const more = drawn.length > free.length;
  const room = Math.max(1, more ? free.length - 1 : free.length);
  const pages = Math.max(1, Math.ceil(drawn.length / room));
  const at = ((c.v.at % pages) + pages) % pages;
  const out = draw(fixed, { ...c, pages, v: { ...c.v, at } });
  drawn.slice(at * room, (at + 1) * room).forEach((k, i) => (out.keys[free[i]] = k));
  if (more) out.keys[free[free.length - 1]] = keyOf(item("turn"), { ...c, pages, v: { ...c.v, at } });
  return { keys: out.keys, at, pages };
}

/** What a dial is: its turn and its press, under one name. */
export function dialOf(s: DeckDialSetup, c: DeckCtx): DeckTurn {
  const te = s.turn && deckEntry(s.turn.id);
  const turn = s.turn && te?.turn ? te.turn(c, optionsOf(te, s.turn)) : undefined;
  const press = s.press ? keyOf(s.press, c) : undefined;
  const face = press?.face.t === "control" ? press.face : undefined;
  const words = face ? face.label : press?.face.t === "text" ? press.face.text : press?.face.t === "feature" ? press.face.label : undefined;
  const does: Pick<DeckTurn, "tap" | "up" | "left" | "right"> = { ...(turn ? { left: turn.left, right: turn.right } : {}), ...(press?.tap ? { tap: press.tap } : {}), ...(press?.up ? { up: press.up } : {}) };
  const calls = { ...(face?.badge ? { badge: face.badge } : {}), ...(face?.hot ? { hot: true as const } : {}) };
  const turnName = s.turn?.label ?? turn?.label;
  if (turn && s.named !== "press")
    return { face: { icon: (s.turn?.icon as typeof turn.icon | undefined) ?? turn.icon, label: turnName ?? "", ...(turn.sub ? { sub: turn.sub } : words && press?.tap ? { sub: `press: ${words.toLowerCase()}` } : {}), ...calls, ...(turn.dim ? { dim: true as const } : {}) }, ...does };
  if (press && words !== undefined)
    return { face: { icon: face?.icon ?? "circle-check", label: words, ...(turn ? { sub: turn.sub ?? `turn: ${(turnName ?? "").toLowerCase()}` } : face?.sub ? { sub: face.sub } : {}), ...calls, ...(!press.tap ? { dim: true as const } : {}) }, ...does };
  return { face: { icon: "chevrons-up-down", label: "", dim: true }, ...does };
}

export type DeckNow = {
  keys: DeckKey[];
  dials: DeckTurn[];
  strip: DeckStripPart[];
  /** The view it shows: a page about a feature no longer open is the home page. */
  view: DeckView;
  /** How many pages the page has. */
  pages: number;
  situation: DeckSituation;
  /** Home's features as the page has them (DeckOnce): what the pages and the way to the side count. */
  shelf: DeckSlots;
  /** Everything that answers what is asked, in order: a dial goes through them. */
  answers: DeckKey[];
  /** What the strip can show, and which of it it does (its id). */
  views: string[];
  stripView: string;
};

/** What the strip can show beside the dials' names: a setup's views, those laid out by themselves over as many as they take. */
export function stripViews(use: DeckInUse, w: DeckWorld): { id: string; name: string; parts: DeckPartSetup[] }[] {
  const room = viewRoom(use.model);
  return use.views.flatMap((v) => {
    if (!v.auto) return [{ id: v.id, name: v.name, parts: fitParts(v.parts, room, NOTHING) }];
    const blocks = (w.info ?? []).filter((b) => !w.orchestra || !b.orchestra || b.orchestra === w.orchestra);
    return packInfo(blocks, room).map((some, i, all) => ({
      id: i ? `${v.id}-${i + 1}` : v.id,
      name: all.length > 1 ? `${v.name} ${i + 1}` : v.name,
      parts: fitParts(some.map(({ block, wide }) => ({ item: item("script", { block: block.id }), wide })), room, NOTHING),
    }));
  });
}

/** What is being done, as far as the dials and the strip go. */
export const situationOf = (w: DeckWorld, v: DeckView): DeckSituation => (v.page === "answer" ? "answer" : openFeature(w) && w.report?.tab === "changes" ? "changes" : "always");

const leads = (d: DeckDo | undefined): boolean => d?.do === "page" || d?.do === "back";
/** `strip`: which of its views the strip shows (the dials' names, when it has none by that name). */
export function deckNow(w: DeckWorld, slots: DeckSlots, view: DeckView, m: DeckModel, own?: DeckSetup, strip: string = DIALS_VIEW): DeckNow {
  const use = inUse(m, own);
  const f = openFeature(w);
  let v = view;
  // The pages about the open feature go when it does, and Answer when there is nothing to answer any more; so does a page that was removed.
  if (((v.page === "feature" || v.page === "programs") && !f) || (v.page === "answer" && !f?.ask) || (!isBuiltinPage(v.page) && !use.pages[v.page])) v = HOME;
  // Another feature was opened meanwhile, with nothing to run.
  if (v.page === "programs" && !f?.programs?.length) v = { ...v, page: "feature", at: 0 };
  const situation = situationOf(w, v);
  const views = stripViews(use, w);
  // What is asked is read on the strip while it is answered (Allow counts on it), whatever else it shows.
  const news = situation === "answer" ? undefined : views.find((x) => x.id === strip);
  const bad = new Set(w.info?.filter((b) => b.tone === "bad").map((b) => b.id));
  const all = [
    { id: DIALS_VIEW, name: m.dials ? "Dials" : "In short", bad: 0 },
    ...views.map((x) => ({ id: x.id, name: x.name, bad: x.parts.filter((p) => p.item.id === "script" && bad.has(p.item.opt?.block ?? "")).length })),
  ];
  const fixed = Object.entries(use.everywhere).map(([k, it]) => ({ key: Number(k), it }));
  const page = use.pages[v.page];
  const placed = page?.keys.map((it, key) => ({ key, it: use.everywhere[key] ?? it }));
  const once = onceOf(w, slots, (placed ?? fixed).map((x) => x.it));
  const { shelf } = once;
  const c: DeckCtx = { w, slots, once, v, use, m, ...(f ? { f } : {}), n: 0, of: 1, pages: v.page === "home" ? homePages(shelf, use) : 1, ...(m.strip ? { strip: { views: all, at: news ? all.findIndex((x) => x.id === news.id) : 0 } } : {}) };
  if (v.page === "home") {
    const { slide, ...still } = v;
    const at = Math.min(v.at, c.pages - 1);
    const by = Math.min(slide ?? 0, slideOf(use, shelf, { ...still, at }).max);
    c.v = v = { ...still, at, ...(by > 0 ? { slide: by } : {}) };
  }
  const body = placed ? draw(placed, c) : standard(v.page, c, fixed);
  v = { ...v, at: body.at };
  const now: DeckCtx = { ...c, v, pages: body.pages };
  const dials = use.dials(situation).map((d) => dialOf(d, now));
  // However it is set up, no page is a trap: with no way off it, the last key goes home.
  if (v.page !== "home" && ![...body.keys, ...dials].some((k) => leads(k.tap) || leads((k as DeckKey).hold))) body.keys[body.keys.length - 1] = keyOf(item("more"), now);
  const parts = news?.parts ?? use.strip(situation);
  const shown = parts.map((p, i): DeckStripPart => {
    const e = deckEntry(p.item.id);
    const s = e?.strip?.(now, optionsOf(e, p.item));
    if (s) return { face: s.face, wide: p.wide, ...(s.tap ? { tap: s.tap } : {}) };
    const d = dials[news ? Math.floor(partAt(parts, i) / 2) : partAt(parts, i)];
    return { face: d ? { t: "dial", ...d.face } : { t: "read", text: "" }, wide: p.wide };
  });
  return { keys: body.keys, dials, strip: shown, view: v, pages: body.pages, shelf, situation, answers: v.page === "answer" ? answerKeys(now) : [], views: all.map((x) => x.id), stripView: news?.id ?? DIALS_VIEW };
}

/** Home moved to the side by some columns (none: back to its first): on through its pages as one row. */
export function slideBy(v: DeckView, use: DeckInUse, shelf: DeckSlots, by?: number): DeckView {
  const { slide = 0, ...still } = v;
  if (!by) return { ...still, at: 0 };
  // From a page of its own, back over the one before it.
  const rows = homeRows(use).map((r) => r.n);
  const wide = Math.max(1, ...rows);
  let [at, to] = [v.at, slide + by];
  while (to < 0 && at > 0) [at, to] = [at - 1, to + wide];
  // A whole deck further is the next page (where the rows are as long as each other: else that would jump).
  if (rows.every((n) => n === wide)) while (to >= wide && at + 1 < homePages(shelf, use)) [at, to] = [at + 1, to - wide];
  to = Math.max(0, Math.min(to, slideOf(use, shelf, { ...still, at }).max));
  return { ...still, at, ...(to ? { slide: to } : {}) };
}

/** Where a turn through the pages goes: along the page's own pages; from home and from the user's pages, on through them all. */
export function turnPage(now: Pick<DeckNow, "view" | "pages" | "shelf">, use: DeckInUse, by: number): { page: string; at: number } {
  const { page, at } = now.view;
  const mine = Object.keys(use.pages).filter((id) => !isBuiltinPage(id));
  if (page !== "home" && !mine.includes(page)) return { page, at: (((at + by) % now.pages) + now.pages) % now.pages };
  if (page !== "home" && at + by >= 0 && at + by < now.pages) return { page, at: at + by };
  const stops = [...Array.from({ length: homePages(now.shelf, use) }, (_, i) => ({ page: "home", at: i })), ...mine.map((id) => ({ page: id, at: 0 }))];
  const here = stops.findIndex((s) => s.page === page && (page !== "home" || s.at === at));
  return stops[(((here + by) % stops.length) + stops.length) % stops.length];
}

// ---- For the configurator ----

/** One of the app's pages as items to begin from, with room for what comes: on a small deck, over more pages that lead to each other. */
export function ownPages(page: string, m: DeckModel, own: DeckSetup | undefined, w: DeckWorld): Record<string, { name?: string; keys: (DeckItem | null)[] }> {
  const use = inUse(m, own);
  const size = m.cols * m.rows;
  const empty = (): (DeckItem | null)[] => Array(size).fill(null);
  const free = use.rows.flat();
  const put = (list: { key: number; it: DeckItem | null }[]) => {
    const keys = empty();
    for (const { key, it } of list) keys[key] = it;
    return keys;
  };
  if (page === "home" || page === "off") return { [page]: { keys: put(free.map((key) => ({ key, it: item(page === "home" ? "feature" : "offdeck") }))) } };
  const f = openFeature(w);
  // As if none had a key: More then leads to those that have none, also when there are none today.
  const c: DeckCtx = { w, slots: [], once: onceOf(w, [], []), v: { page, at: 0 }, use, m, ...(f ? { f } : {}), n: 0, of: 1, pages: 1 };
  const width = Math.max(...use.rows.map((r) => r.length), 1);
  // What fills in order gets the room its row has left: there may be more of it another time.
  const filled = (list: (DeckItem | null)[][]) =>
    list.map((r, i) => {
      if (r.some((x) => x?.id === "program")) return Array.from({ length: width }, () => item("program"));
      if (r.some((x) => x?.id === "repo")) return Array.from({ length: Math.max(r.length, use.rows[i]?.length ?? width) }, (_, k) => r[k] ?? item("repo"));
      return page === "answer" && r.every((x) => x?.id === "option" || x?.id === "talk") ? [...Array.from({ length: width - 1 }, () => item("option")), item("talk")] : r;
    });
  const plain = standardRows(page, c);
  const placed = filled(settled(plain, use));
  const rows = fits(placed, use) ? placed : filled(plain);
  if (fits(rows, use)) return { [page]: { keys: put(rows.flatMap((r, i) => r.map((it, j) => ({ key: use.rows[i][j], it })))) } };
  const seen = new Set<string>();
  const flat = rows.flat().filter((it): it is DeckItem => {
    if (!it) return false;
    // What fills in order turns its own pages: a few keys are enough.
    if (!deckEntry(it.id)?.flow) return true;
    const first = !seen.has(it.id);
    seen.add(it.id);
    return first || it.id === "option";
  });
  if (page === "answer") return { answer: { keys: put(free.map((key, i) => ({ key, it: i === 0 ? item("said") : i === free.length - 1 && free.length > 3 ? item("talk") : item("option") }))) } };
  if (page === "programs") return { programs: { keys: put(free.map((key, i) => ({ key, it: rows[0][i] ?? item("program") }))) } };
  const out: Record<string, { name?: string; keys: (DeckItem | null)[] }> = {};
  const room = Math.max(1, free.length - 1);
  const label = BUILTIN_PAGES.find((p) => p.id === page)?.label ?? "Page";
  const n = Math.ceil(flat.length / room);
  const id = (i: number) => (i === 0 ? page : `${page}-${i + 1}`);
  for (let i = 0; i < n; i++) {
    const some = flat.slice(i * room, (i + 1) * room);
    out[id(i)] = { ...(i ? { name: `${label} ${i + 1}` } : {}), keys: put([...some.map((it, j) => ({ key: free[j], it })), ...(i + 1 < n ? [{ key: free[free.length - 1], it: item("page", { page: id(i + 1) }) }] : [])]) };
  }
  return out;
}
