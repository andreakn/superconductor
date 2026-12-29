// Back and forward through the places the window has shown, like a browser's
// history: which screen, which feature or chat, its tab or repo tab, the chat
// open there and the file shown in Changes. One history for the whole window,
// across features and screens: the ‹ › buttons at the top of the sidebar, the
// mouse's back and forward buttons, Alt+←/→ (Windows, Linux), Cmd+[ / Cmd+]
// (macOS) and View › Back / Forward. Going somewhere new drops what was forward.
//
// No component holds the whole place: App knows the screen and the feature,
// FeatureView its tabs, ChatArea the chat on screen. Each tells its part
// (useReportPlace); once the parts have been still for a moment they are one
// place, recorded. Going back hands the place to every part (useRestorePlace),
// including the parts that only mount because of it.
import { useEffect, useRef, useSyncExternalStore } from "react";

export type ViewHistory<T> = { entries: T[]; index: number };

const CAP = 50;
/** How long the parts are still before the place counts as shown: a jump (to a feature, then its chat) is one place. */
const SETTLE_MS = 300;

/** Adds the view after the current one (dropping what was forward of it); a repeat of the current one is not added. */
export function pushView<T>(h: ViewHistory<T>, view: T, same: (a: T, b: T) => boolean, cap = CAP): ViewHistory<T> {
  const cur = h.entries[h.index];
  if (cur !== undefined && same(cur, view)) return h;
  const entries = [...h.entries.slice(0, h.index + 1), view].slice(-cap);
  return { entries, index: entries.length - 1 };
}

/** One step back (-1) or forward (+1), past views `ok` refuses (a feature since archived); null when there is nowhere to go. */
export function stepView<T>(h: ViewHistory<T>, by: -1 | 1, ok: (v: T) => boolean = () => true): { history: ViewHistory<T>; view: T } | null {
  for (let index = h.index + by; index >= 0 && index < h.entries.length; index += by) {
    const view = h.entries[index]!;
    if (ok(view)) return { history: { ...h, index }, view };
  }
  return null;
}

/** Whether a key press means back (-1), forward (+1), or neither. */
export function historyKey(e: { key: string; code?: string; altKey: boolean; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }, mac: boolean): -1 | 1 | 0 {
  if (e.shiftKey || e.ctrlKey) return 0;
  if (mac) {
    if (!e.metaKey || e.altKey) return 0;
    if (e.code === "BracketLeft" || e.key === "[") return -1;
    if (e.code === "BracketRight" || e.key === "]") return 1;
    return 0;
  }
  if (!e.altKey || e.metaKey) return 0;
  return e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
}

/** Typing there: inputs, text areas, editable text and terminals (xterm). */
export function typingIn(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if ((el as HTMLElement).isContentEditable) return true;
  return Boolean(el.closest(".xterm, .xterm-host"));
}

/**
 * A place the window showed. `detail` is what a screen shows of its own (the
 * ended feature in Archived, the note in Liner notes); `scope` is "feature" or
 * a repo, `tab` that level's tab, `file` the file in Changes, `chat` the chat
 * on screen.
 */
export type Place = { screen: string; detail?: string; feature?: string; scope?: string; tab?: string; file?: string; chat?: string };

/** What each component tells of the place: App the screen and the feature, FeatureView its tabs, ChatArea its chat. */
export type PlaceParts = {
  app?: { screen: string; detail?: string; feature?: string };
  view?: { feature: string; scope: string; tab: string; file?: string };
  chat?: { feature: string; chat: string };
};

/** The place the parts make: only what is on screen (a feature's tabs while it is shown, its chat while its chat tab is). */
export function composePlace(parts: PlaceParts): Place | null {
  const a = parts.app;
  if (!a) return null;
  if (a.screen !== "feature") return a.detail ? { screen: a.screen, detail: a.detail } : { screen: a.screen };
  if (!a.feature) return { screen: a.screen };
  const p: Place = { screen: a.screen, feature: a.feature };
  const v = parts.view?.feature === a.feature ? parts.view : undefined;
  if (v) {
    p.scope = v.scope;
    p.tab = v.tab;
    if (v.tab === "changes" && v.file) p.file = v.file;
  }
  // A standalone chat has no tabs: its chat is all there is.
  const c = parts.chat?.feature === a.feature ? parts.chat : undefined;
  if (c && (!v || v.tab === "chat")) p.chat = c.chat;
  return p;
}

const FIELDS = ["screen", "detail", "feature", "scope", "tab", "file", "chat"] as const;
export const samePlace = (a: Place, b: Place): boolean => FIELDS.every((k) => a[k] === b[k]);
/** `b` is `a` with more of it known (a feature's chat that loaded after it was shown): the same place, not a new one. */
export const fillsIn = (a: Place, b: Place): boolean => FIELDS.every((k) => a[k] === undefined || a[k] === b[k]);

/** The window's history and the parts of the place on screen, outside React: every component reads and tells it. */
export function createNavigator(settleMs = SETTLE_MS) {
  let history: ViewHistory<Place> = { entries: [], index: -1 };
  const parts: PlaceParts = {};
  const owners = new Map<keyof PlaceParts, object>();
  /** The place being gone back or forward to, until the parts settle on it: parts that mount meanwhile take it too. */
  let pending: Place | null = null;
  let ok: (p: Place) => boolean = () => true;
  const restorers = new Set<(p: Place) => void>();
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let snapshot = "00";

  const changed = () => {
    const next = `${stepView(history, -1, ok) ? 1 : 0}${stepView(history, 1, ok) ? 1 : 0}`;
    if (next === snapshot) return;
    snapshot = next;
    for (const l of listeners) l();
  };
  /** The parts have been still: what they show is the place. After going back, it takes the place of the entry gone to (it is what is shown, should part of it be gone). */
  const settle = () => {
    timer = undefined;
    const place = composePlace(parts);
    const cur = history.entries[history.index];
    const replace = (p: Place) => ({ ...history, entries: history.entries.map((e, i) => (i === history.index ? p : e)) });
    if (pending) {
      pending = null;
      if (place) history = replace(place);
    } else if (place && cur && fillsIn(cur, place)) history = replace(place);
    else if (place) history = pushView(history, place, samePlace);
    changed();
  };
  const toldTo = new Set<(p: Place | null) => void>();
  const schedule = () => {
    for (const l of toldTo) l(composePlace(parts));
    clearTimeout(timer);
    timer = setTimeout(settle, settleMs);
  };

  return {
    tell<K extends keyof PlaceParts>(slot: K, owner: object, value: NonNullable<PlaceParts[K]>): void {
      owners.set(slot, owner);
      parts[slot] = value;
      schedule();
    },
    /** A part leaves the screen; only the part that told it last can take it back (another chat area may have told since). */
    retract(slot: keyof PlaceParts, owner: object): void {
      if (owners.get(slot) !== owner) return;
      owners.delete(slot);
      delete parts[slot];
      schedule();
    },
    go(by: -1 | 1): boolean {
      // A step taken before the parts settled: what is on screen counts first, so back leaves it rather than skipping it.
      if (timer !== undefined && !pending) {
        clearTimeout(timer);
        settle();
      }
      const step = stepView(history, by, ok);
      if (!step) return false;
      history = step.history;
      pending = step.view;
      for (const r of [...restorers]) r(step.view);
      // Settles even when nothing on screen changes.
      schedule();
      changed();
      return true;
    },
    /** Which places can still be gone to (App: the feature is still there). */
    setCheck(check: (p: Place) => boolean): void {
      ok = check;
      changed();
    },
    restorer(fn: (p: Place) => void): () => void {
      restorers.add(fn);
      if (pending) fn(pending);
      return () => restorers.delete(fn);
    },
    /** What is on screen, at every change, before it has settled into a place of the history (the Stream Deck). */
    onPlace(fn: (p: Place | null) => void): () => void {
      toldTo.add(fn);
      return () => toldTo.delete(fn);
    },
    subscribe(fn: () => void): () => void {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** "back forward" as two digits, 1 where a step is possible. */
    snapshot: () => snapshot,
    history: () => history,
  };
}

export type Navigator = ReturnType<typeof createNavigator>;

export const places = createNavigator();

/** Tells the window's history this component's part of the place on screen; null while it shows none. */
export function useReportPlace<K extends keyof PlaceParts>(slot: K, value: NonNullable<PlaceParts[K]> | null): void {
  const owner = useRef({});
  const key = value ? JSON.stringify(value) : "";
  useEffect(() => {
    if (value) places.tell(slot, owner.current, value);
    else places.retract(slot, owner.current);
  }, [key]);
  useEffect(() => () => places.retract(slot, owner.current), []);
}

/** Calls `restore` with the place gone back or forward to, also when this component mounts on the way there. */
export function useRestorePlace(restore: (p: Place) => void): void {
  const latest = useRef(restore);
  latest.current = restore;
  useEffect(() => places.restorer((p) => latest.current(p)), []);
}

/** Whether back and forward can go anywhere (the buttons). */
export function useCanGo(): { back: boolean; forward: boolean } {
  const s = useSyncExternalStore(places.subscribe, places.snapshot);
  return { back: s[0] === "1", forward: s[1] === "1" };
}

/** The mouse's back and forward buttons and the back/forward keys, never while typing. Mounted once (App). */
export function useHistoryInput(): void {
  useEffect(() => {
    // Mouse buttons 3 and 4 are back and forward in Chromium on every OS.
    const onMouse = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      if (e.type === "mouseup") places.go(e.button === 3 ? -1 : 1);
    };
    const mac = window.navigator.platform.toLowerCase().includes("mac");
    const onKey = (e: KeyboardEvent) => {
      const by = historyKey(e, mac);
      if (!by || typingIn(document.activeElement)) return;
      e.preventDefault();
      places.go(by);
    };
    window.addEventListener("mousedown", onMouse);
    window.addEventListener("mouseup", onMouse);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onMouse);
      window.removeEventListener("mouseup", onMouse);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
}
