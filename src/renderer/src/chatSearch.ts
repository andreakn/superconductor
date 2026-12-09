// Find in a chat (Cmd+F): the pure parts. Which shown items are searched, where the query matches
// in their text, and stepping through the matches. The chat panel reads each item's rendered text
// (what the user sees, not the markdown source) and highlights the matches it gets back.
import type { ChatItem, HiddenSteps } from "../../shared/chat.ts";

/**
 * The kinds searched: what the user wrote, the agent's replies, errors and a continued chat's marker.
 * Thinking and tool steps only reach here when the chat's Show setting shows them (`visibleItems`),
 * and a collapsed turn ("hidden") is left closed, so its steps are not searched.
 */
const SEARCHED = new Set<ChatItem["kind"]>(["user", "continued", "text", "error", "thinking", "tool"]);

/** The key of a shown item that is searched (as the panel marks it: `data-find`), in transcript order. */
export const findKey = (item: { kind: string; id: string }) => `${item.kind}:${item.id}`;

/** The keys of the shown items that are searched, in transcript order. */
export function searchedKeys(shown: readonly (ChatItem | HiddenSteps)[]): string[] {
  return shown.flatMap((i) => (i.kind !== "hidden" && SEARCHED.has(i.kind) ? [findKey(i)] : []));
}

export type FindMatch = { itemId: string; start: number; end: number };

/** Every place `query` occurs in `text`, case-insensitively, without overlaps. Offsets are into `text` itself. */
export function findInText(text: string, query: string): { start: number; end: number }[] {
  if (!query.trim()) return [];
  const re = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
  return [...text.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
}

/** The matches in each source's text, in the sources' order and then by position. An empty or blank query matches nothing. */
export function findMatches(sources: readonly { id: string; text: string }[], query: string): FindMatch[] {
  return sources.flatMap((s) => findInText(s.text, query).map((m) => ({ itemId: s.id, ...m })));
}

/** The next (dir 1) or previous (dir -1) match, wrapping round at either end; 0 when there are none. */
export function step(index: number, count: number, dir: 1 | -1): number {
  if (count <= 0) return 0;
  return (((index + dir) % count) + count) % count;
}

/**
 * Where an offset into text made of joined pieces falls: the piece and the offset within it.
 * A start at a piece's end belongs to the next piece; an end at a piece's end stays in it.
 */
export function locate(lengths: readonly number[], offset: number, isEnd: boolean): { piece: number; at: number } {
  let before = 0;
  for (let i = 0; i < lengths.length; i++) {
    const len = lengths[i];
    if (isEnd ? offset <= before + len : offset < before + len) return { piece: i, at: offset - before };
    before += len;
  }
  const last = lengths.length - 1;
  return { piece: last, at: last < 0 ? 0 : lengths[last] };
}
