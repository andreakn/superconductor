// Where Offstage's phone layout is: one screen at a time, kept in the browser's history, so its back button (and the
// swipe) goes back. The address stays the same; what is shown is in history.state.
import { useSyncExternalStore } from "react";

export type Place = { at: "home" } | { at: "feature"; id: string } | { at: "chat"; id: string } | { at: "wish"; key: string } | { at: "wishlist" } | { at: "newFeature" };

const HOME: Place = { at: "home" };

/** A place read from history.state (anything else, an older page's included: home). */
export function placeOf(state: unknown): Place {
  const p = (state as { place?: unknown } | null)?.place as Partial<Record<string, unknown>> | undefined;
  if ((p?.at === "feature" || p?.at === "chat") && typeof p.id === "string") return { at: p.at, id: p.id };
  if (p?.at === "wish" && typeof p.key === "string") return { at: "wish", key: p.key };
  if (p?.at === "wishlist" || p?.at === "newFeature") return { at: p.at };
  return HOME;
}

/** The chat a pager's link opens (#chat=<id>), or null. */
export const linkedChat = (hash: string): string | null => /[#&]chat=([A-Za-z0-9_-]{1,100})/.exec(hash)?.[1] ?? null;

/** How deep in: 0 at home. Kept with the place, so ‹ on a screen opened as the first one leads home, not out of the page. */
const depthOf = (state: unknown): number => Number((state as { depth?: unknown } | null)?.depth) || 0;

let place: Place = HOME;
const listeners = new Set<() => void>();
const show = (p: Place) => {
  place = p;
  for (const l of [...listeners]) l();
};

/** Reads the address once, as the page starts: a link to one chat opens it with home behind it. */
export function startNav(): void {
  const chat = linkedChat(location.hash);
  if (chat) {
    history.replaceState({ place: HOME, depth: 0 }, "", location.pathname);
    history.pushState({ place: { at: "chat", id: chat }, depth: 1 }, "");
  } else if (location.search || location.hash) history.replaceState(history.state, "", location.pathname);
  place = placeOf(history.state);
  window.addEventListener("popstate", (e) => show(placeOf(e.state)));
  // A pager's link opened on the page as it stands: only the #fragment changes.
  window.addEventListener("hashchange", () => {
    const id = linkedChat(location.hash);
    if (!id) return;
    history.replaceState({ place: HOME, depth: 0 }, "", location.pathname);
    go({ at: "chat", id });
  });
}

export function go(p: Place): void {
  history.pushState({ place: p, depth: depthOf(history.state) + 1 }, "");
  show(p);
}
/** Shows another place instead of this one: back leads to the one before. */
export function goInstead(p: Place): void {
  history.replaceState({ place: p, depth: depthOf(history.state) }, "");
  show(p);
}
export function back(): void {
  if (depthOf(history.state) > 0) history.back();
  else goInstead(HOME);
}

export const usePlace = (): Place =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => place,
  );
