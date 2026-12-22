// Stable props for memoised components (React.memo): callbacks that keep their identity while calling the latest
// closure, and arrays that stay the same object while they hold the same items.
import { useRef } from "react";
import { sameItems } from "./store.ts";

type Fns = Record<string, (...args: never[]) => unknown>;

/**
 * The same object on every render, whose functions call the ones passed this render: handlers made inline in a
 * component, handed to memoised children without making them render again.
 */
export function useStable<T extends Fns>(fns: T): T {
  const latest = useRef(fns);
  latest.current = fns;
  const stable = useRef<T | null>(null);
  if (!stable.current) {
    const out = {} as Fns;
    for (const k of Object.keys(fns)) out[k] = (...args: never[]) => latest.current[k](...args);
    stable.current = out as T;
  }
  return stable.current;
}

/** `list`, or the array returned last time when it holds the same items in the same order. */
export function useSameItems<T>(list: T[]): T[] {
  const last = useRef(list);
  if (!sameItems(last.current, list)) last.current = list;
  return last.current;
}
