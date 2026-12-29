// Changes to a Stream Deck's setup, as the configurator makes them (renderer/src/DeckSetup.tsx): each gives the setup
// as it is after. A part of the standard becomes the user's own when it is first changed, and only that part.
import { type DeckWorld, deckModel } from "./deck.ts";
import { ownPages, stripViews } from "./deckpages.ts";
import { type DeckDialSetup, type DeckInUse, type DeckItem, type DeckPartSetup, type DeckSetup, type DeckSituation, type DeckViewSetup, hasOwn, inUse, isBuiltinPage } from "./decksetup.ts";

/** The setup with the page in it: what the standard has there, when it was not the user's yet. `sample`: a world with some of everything, so nothing is left out. */
function withPage(s: DeckSetup, page: string, sample: DeckWorld): DeckSetup {
  if (s.pages?.[page]) return s;
  return { ...s, pages: { ...s.pages, ...ownPages(page, deckModel(s.model), s, sample) } };
}
const without = <T,>(o: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));

/** What is on a key of a page (null: nothing). One that is the same everywhere is changed everywhere. */
export function setKey(s: DeckSetup, page: string, key: number, it: DeckItem | null, sample: DeckWorld): DeckSetup {
  const { everywhere } = inUse(deckModel(s.model), s);
  if (everywhere[key]) return it ? { ...s, everywhere: { ...everywhere, [key]: it } } : setKey({ ...s, everywhere: without(everywhere, String(key)) }, page, key, null, sample);
  const own = withPage(s, page, sample);
  const p = own.pages?.[page];
  return p ? { ...own, pages: { ...own.pages, [page]: { ...p, keys: p.keys.map((x, i) => (i === key ? it : x)) } } } : own;
}
/** What is on a key of a page, when it is an item of its own (a page of the app's fills some by itself: then what it begins as). */
export function itemAt(s: DeckSetup | undefined, model: DeckSetup["model"], page: string, key: number, sample: DeckWorld): DeckItem | null {
  const m = deckModel(model);
  const use = inUse(m, s);
  return use.everywhere[key] ?? (use.pages[page] ?? ownPages(page, m, s, sample)[page])?.keys[key] ?? null;
}
/** Two keys change places; each stays on every page, or on this one, by where it is. */
export function swapKeys(s: DeckSetup, page: string, a: number, b: number, sample: DeckWorld): DeckSetup {
  const [x, y] = [itemAt(s, s.model, page, a, sample), itemAt(s, s.model, page, b, sample)];
  const own = withPage(s, page, sample);
  return setKey(setKey(own, page, a, y, sample), page, b, x, sample);
}
/** A key becomes the same on every page, or this page's alone. */
export function setEverywhere(s: DeckSetup, page: string, key: number, on: boolean, sample: DeckWorld): DeckSetup {
  const it = itemAt(s, s.model, page, key, sample);
  const { everywhere } = inUse(deckModel(s.model), s);
  if (on) return it ? { ...s, everywhere: { ...everywhere, [key]: it } } : s;
  return setKey({ ...s, everywhere: without(everywhere, String(key)) }, page, key, it, sample);
}

/** Other dials and another strip in a situation: beginning as they are now, or gone again (then as in "always"). */
export function setOwn(s: DeckSetup, at: DeckSituation, on: boolean): DeckSetup {
  const use = inUse(deckModel(s.model), s);
  return { ...s, dials: { ...s.dials, [at]: on ? use.dials(at) : null }, strip: { ...s.strip, [at]: on ? use.strip(at) : null } };
}
/** What is changed in a situation is changed there alone: from then on it has its own. */
const withOwn = (s: DeckSetup, at: DeckSituation): DeckSetup => (hasOwn(deckModel(s.model), s, at) ? s : setOwn(s, at, true));
export function setDial(s: DeckSetup, at: DeckSituation, i: number, d: DeckDialSetup): DeckSetup {
  const own = withOwn(s, at);
  const now = inUse(deckModel(s.model), own).dials(at);
  return { ...own, dials: { ...own.dials, [at]: now.map((x, k) => (k === i ? d : x)) } };
}
export function setParts(s: DeckSetup, at: DeckSituation, parts: DeckPartSetup[]): DeckSetup {
  const own = withOwn(s, at);
  return { ...own, strip: { ...own.strip, [at]: parts } };
}

/** The view a strip as shown comes from: one laid out by itself may be several ("scripts-2"). */
export const viewOf = (use: DeckInUse, id: string): DeckViewSetup | undefined => use.views.find((v) => v.id === id) ?? use.views.find((v) => v.auto && id.startsWith(`${v.id}-`));
const withViews = (s: DeckSetup, change: (views: DeckViewSetup[], use: DeckInUse) => DeckViewSetup[]): DeckSetup => {
  const use = inUse(deckModel(s.model), s);
  return { ...s, views: change(use.views, use) };
};
/** What is on one of the strip's views. One that lays itself out is fixed from then on, as it is now. */
export function setViewParts(s: DeckSetup, id: string, parts: DeckPartSetup[], now: DeckWorld): DeckSetup {
  return withViews(s, (views, use) => {
    const from = viewOf(use, id);
    return views.flatMap((v): DeckViewSetup[] => {
      if (v !== from) return [v];
      if (!v.auto) return [{ ...v, parts }];
      const laid = stripViews({ ...use, views: [v] }, now);
      return laid.length ? laid.map((x) => ({ ...x, parts: x.id === id ? parts : x.parts })) : [{ id: v.id, name: v.name, parts }];
    });
  });
}
export const addView = (s: DeckSetup, id: string, name: string, auto = false): DeckSetup => withViews(s, (views) => [...views, auto ? { id, name, auto: true } : { id, name, parts: [] }]);
export const renameView = (s: DeckSetup, id: string, name: string): DeckSetup => withViews(s, (views, use) => views.map((v) => (v === viewOf(use, id) ? { ...v, name } : v)));
export const removeView = (s: DeckSetup, id: string): DeckSetup => withViews(s, (views, use) => views.filter((v) => v !== viewOf(use, id)));
/** Two parts beside each other change places. */
export const movePart = (parts: DeckPartSetup[], i: number, by: -1 | 1): DeckPartSetup[] => {
  const j = i + by;
  if (!parts[i] || !parts[j]) return parts;
  return parts.map((p, k) => (k === i ? parts[j] : k === j ? parts[i] : p));
};
/** The strip's views as the standard has them. */
export function standardViews(s: DeckSetup): DeckSetup {
  const { views: _was, ...rest } = s;
  return rest;
}

export function addPage(s: DeckSetup, id: string, name: string): DeckSetup {
  const m = deckModel(s.model);
  return { ...s, pages: { ...s.pages, [id]: { name, keys: Array(m.cols * m.rows).fill(null) } } };
}
export const renamePage = (s: DeckSetup, id: string, name: string): DeckSetup => (s.pages?.[id] ? { ...s, pages: { ...s.pages, [id]: { ...s.pages[id], name } } } : s);
/** A page goes (one of the app's: back to the standard), and with it every key that led to it. */
export function removePage(s: DeckSetup, id: string): DeckSetup {
  const keep = (it: DeckItem | null): DeckItem | null => (!isBuiltinPage(id) && it?.id === "page" && it.opt?.page === id ? null : it);
  // The rest of an app's page on a small deck came with it (ownPages).
  const gone = (k: string) => k === id || (isBuiltinPage(id) && k.startsWith(`${id}-`) && /^\d+$/.test(k.slice(id.length + 1)));
  const pages = Object.entries(s.pages ?? {}).filter(([k]) => !gone(k)).map(([k, p]) => [k, { ...p, keys: p.keys.map(keep) }] as const);
  const { pages: _was, ...rest } = s;
  return {
    ...rest,
    ...(s.everywhere ? { everywhere: Object.fromEntries(Object.entries(s.everywhere).filter(([, it]) => keep(it))) } : {}),
    ...(pages.length ? { pages: Object.fromEntries(pages) } : {}),
  };
}
