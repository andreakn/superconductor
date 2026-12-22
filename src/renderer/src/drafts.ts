// What the user has started in a chat's cards (a question's picks and "Other…" text, a repo suggestion's ticks and
// additions) before answering, kept by chat and item outside the cards: the transcript is virtualised, so a card is
// unmounted when it scrolls out of view, and the whole chat when its tab is hidden; its draft must outlive both.
import { useCallback, useState } from "react";

export type Drafts = {
  /** The draft under `key`, or `init()` (not stored) when there is none. */
  get<T>(key: string, init: () => T): T;
  set<T>(key: string, value: T): void;
  /** Forgets the draft (the card was answered). */
  clear(key: string): void;
  has(key: string): boolean;
};

export function createDrafts(): Drafts {
  const map = new Map<string, unknown>();
  return {
    get: <T,>(key: string, init: () => T) => (map.has(key) ? (map.get(key) as T) : init()),
    set: (key, value) => void map.set(key, value),
    clear: (key) => void map.delete(key),
    has: (key) => map.has(key),
  };
}

/** The window's drafts, for as long as it is open. */
export const drafts = createDrafts();

/** A card's draft field: a chat item's id and the field name make it its own. */
export const cardDraftKey = (chatId: string, itemId: string, field: string) => `${chatId}\u0000${itemId}\u0000${field}`;

/** useState kept in `store` under `key`: a card mounted again (scrolled back, its tab shown again) starts where it was. */
export function useDraft<T>(key: string, init: () => T, store: Drafts = drafts): [T, (next: T | ((was: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => store.get(key, init));
  const set = useCallback(
    (next: T | ((was: T) => T)) =>
      setValue((was) => {
        const now = typeof next === "function" ? (next as (was: T) => T)(was) : next;
        store.set(key, now);
        return now;
      }),
    [key, store],
  );
  return [value, set];
}
