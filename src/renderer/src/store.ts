// The app state the window shows, as a store components read slices of (the pattern of overviewCache.ts and
// viewHistory.ts: useSyncExternalStore, no library). Every state:changed push is a fresh copy of the whole state;
// `share` keeps each part that did not change (a feature, a chat, a wish run…) the very object it was, so a
// selector picking it returns the same object and its component is not rendered again.
import { useRef, useSyncExternalStore } from "react";
import { EMPTY_SIDEBAR, type State } from "../../shared/types.ts";
import { withoutCodaRuns } from "../../shared/panes.ts";

/**
 * `next`, with every part deep-equal to the same part of `prev` replaced by prev's own object. Arrays of objects
 * with an `id` (or `key`) are matched by it, so a feature keeps its identity when another one is added before it;
 * other arrays by index. Returns `prev` itself when nothing changed.
 */
export function share<T>(prev: T, next: T): T {
  if (Object.is(prev, next)) return prev;
  if (typeof prev !== "object" || typeof next !== "object" || prev === null || next === null) return next;
  if (Array.isArray(prev) !== Array.isArray(next)) return next;
  if (Array.isArray(prev)) return shareArray(prev, next as unknown[]) as T;
  const p = prev as Record<string, unknown>;
  const n = next as Record<string, unknown>;
  const keys = Object.keys(n);
  let same = keys.length === Object.keys(p).length;
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const v = k in p ? share(p[k], n[k]) : n[k];
    if (!(k in p) || v !== p[k]) same = false;
    out[k] = v;
  }
  return same ? prev : (out as T);
}

const identity = (x: unknown): string | undefined => {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return undefined;
  const o = x as { id?: unknown; key?: unknown };
  return typeof o.id === "string" ? `id:${o.id}` : typeof o.key === "string" ? `key:${o.key}` : undefined;
};

function shareArray(prev: unknown[], next: unknown[]): unknown[] {
  const byId = new Map<string, unknown>();
  for (const x of prev) {
    const id = identity(x);
    if (id !== undefined) byId.set(id, x);
  }
  let same = prev.length === next.length;
  const out = next.map((x, i) => {
    const id = identity(x);
    const before = id !== undefined && byId.has(id) ? byId.get(id) : id === undefined ? prev[i] : undefined;
    const v = before === undefined ? x : share(before, x);
    if (v !== prev[i]) same = false;
    return v;
  });
  return same ? prev : out;
}

/** A value to read, set and subscribe to. */
export type Store<T> = { get(): T; set(next: T): void; subscribe(listener: () => void): () => void };

/** A store whose `set` keeps the unchanged parts of the value it had (`share`); no change, no listener called. */
export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      const shared = share(value, next);
      if (shared === value) return;
      value = shared;
      for (const l of [...listeners]) l();
    },
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

/** Two values that are deep-equal (as JSON would see them). */
export const deepEqual = <T,>(a: T, b: T): boolean => share(a, b) === a;

/** Two arrays with the same items (by identity) in the same order: for selectors that filter. */
export function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
}

/** Two plain objects with the same keys and values (by identity). */
export function shallowEqual<T extends object>(a: T, b: T): boolean {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/**
 * A selection kept as long as it is `equal` to the last one: the store pushing or the caller rendering again with a
 * new selector (an inline arrow) gives the same object back, so React does not render for nothing. Pure, for tests.
 */
export function selection<T, S>(equal: (a: S, b: S) => boolean = Object.is) {
  let last: { value: T; selector: (v: T) => S; picked: S } | null = null;
  return (value: T, selector: (v: T) => S): S => {
    if (last && last.value === value && last.selector === selector) return last.picked;
    const picked = selector(value);
    if (last && equal(last.picked, picked)) {
      last = { value, selector, picked: last.picked };
      return last.picked;
    }
    last = { value, selector, picked };
    return picked;
  };
}

/** A slice of a store; the caller renders again only when the slice changes (by `equal`, identity by default). */
export function useStore<T, S>(store: Pick<Store<T>, "get" | "subscribe">, selector: (v: T) => S, equal?: (a: S, b: S) => boolean): S {
  const pick = useRef<ReturnType<typeof selection<T, S>> | null>(null);
  pick.current ??= selection<T, S>(equal);
  const select = pick.current;
  return useSyncExternalStore(store.subscribe, () => select(store.get(), selector));
}

export const EMPTY_STATE: State = { features: [], chats: [], comments: [], visits: [], sidebar: EMPTY_SIDEBAR };

/** The state of the instance shown, as main pushes it (Coda runs and auditions included). */
export const rawState = createStore<State>(EMPTY_STATE);
/** The state as the window lists it: Coda runs and auditions work in the background, their features and chats are never listed. */
export const shownState = createStore<State>(EMPTY_STATE);

/** The window has the instance's state (a push, a fetch, the instance switched): every reader of a changed slice renders. */
export function setAppState(s: State): void {
  rawState.set(s);
  // Filtered from the shared raw state: unchanged features and chats are the same objects there, and so here.
  shownState.set(withoutCodaRuns(rawState.get()));
}

/** The state as it is now, for callbacks (never subscribes). */
export const appState = (): State => shownState.get();

/** A slice of the shown state (without Coda runs and auditions). */
export const useAppState = <S,>(selector: (s: State) => S, equal?: (a: S, b: S) => boolean): S => useStore(shownState, selector, equal);
/** A slice of the raw state (Coda runs and auditions included). */
export const useRawState = <S,>(selector: (s: State) => S, equal?: (a: S, b: S) => boolean): S => useStore(rawState, selector, equal);
