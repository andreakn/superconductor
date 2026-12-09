// Back/forward through a feature's views (its tabs, a repo's tabs, the file
// shown in Changes), like a browser's history: the mouse's back and forward
// buttons, Alt+←/→ (Windows, Linux) and Cmd+[ / Cmd+] (macOS).
import { useEffect, useRef } from "react";

export type ViewHistory<T> = { entries: T[]; index: number };

const CAP = 50;

/** Adds the view after the current one (dropping what was forward of it); a repeat of the current one is not added. */
export function pushView<T>(h: ViewHistory<T>, view: T, same: (a: T, b: T) => boolean, cap = CAP): ViewHistory<T> {
  const cur = h.entries[h.index];
  if (cur !== undefined && same(cur, view)) return h;
  const entries = [...h.entries.slice(0, h.index + 1), view].slice(-cap);
  return { entries, index: entries.length - 1 };
}

/** One step back (-1) or forward (+1); null when there is nowhere to go. */
export function stepView<T>(h: ViewHistory<T>, by: -1 | 1): { history: ViewHistory<T>; view: T } | null {
  const index = h.index + by;
  if (index < 0 || index >= h.entries.length) return null;
  return { history: { ...h, index }, view: h.entries[index]! };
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
 * Records `view` whenever it changes (by `same`) and steps through what was
 * recorded on the mouse's back/forward buttons and the back/forward keys,
 * handing the view to `restore`, which sets it without it being recorded again.
 */
export function useViewHistory<T>(view: T, same: (a: T, b: T) => boolean, restore: (v: T) => void): void {
  const history = useRef<ViewHistory<T>>({ entries: [], index: -1 });
  // The view being restored: when the state reaches it, it is not recorded.
  const restoring = useRef<T | null>(null);
  const latest = useRef({ same, restore });
  latest.current = { same, restore };

  useEffect(() => {
    if (restoring.current !== null && same(restoring.current, view)) {
      restoring.current = null;
      return;
    }
    restoring.current = null;
    history.current = pushView(history.current, view, same);
  });

  useEffect(() => {
    const go = (by: -1 | 1) => {
      const step = stepView(history.current, by);
      if (!step) return;
      history.current = step.history;
      restoring.current = step.view;
      latest.current.restore(step.view);
    };
    // Mouse buttons 3 and 4 are back and forward in Chromium on every OS.
    const onMouse = (e: MouseEvent) => {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      if (e.type === "mouseup") go(e.button === 3 ? -1 : 1);
    };
    const mac = navigator.platform.toLowerCase().includes("mac");
    const onKey = (e: KeyboardEvent) => {
      const by = historyKey(e, mac);
      if (!by || typingIn(document.activeElement)) return;
      e.preventDefault();
      go(by);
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
