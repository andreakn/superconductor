// Find in a chat (Cmd+F): the pure parts. Which shown items are searched, where the query matches
// in their text, and stepping through the matches. The chat panel reads each item's rendered text
// (what the user sees, not the markdown source) and highlights the matches it gets back.
import { Fragment, isValidElement, type ReactElement, type ReactNode } from "react";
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

/**
 * The text the element marked `data-find={key}` in `node` renders (its text nodes, joined), without rendering it: the
 * components on the way are called as functions. Only for components without hooks (Item's searched kinds, Markdown).
 * Lets find search the items a virtualised transcript has not mounted, with the same text as when they are.
 */
export function findText(node: ReactNode, key: string): string {
  const el = findMarked(node, key);
  return el === undefined ? "" : nodeText(el.props.children);
}

type Props = { children?: ReactNode; "data-find"?: string };

/** A component element as what it renders (function, memo or forwardRef); undefined for anything else. */
function expand(el: ReactElement<Props>): ReactNode | undefined {
  const t = el.type as unknown;
  if (typeof t === "function") return (t as (p: unknown) => ReactNode)(el.props);
  if (t && typeof t === "object") {
    const o = t as { type?: unknown; render?: unknown };
    if (typeof o.type === "function") return expand({ ...el, type: o.type } as ReactElement<Props>);
    if (typeof o.render === "function") return (o.render as (p: unknown, r: null) => ReactNode)(el.props, null);
  }
  return undefined;
}

function findMarked(node: ReactNode, key: string): ReactElement<Props> | undefined {
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findMarked(n, key);
      if (f) return f;
    }
    return undefined;
  }
  if (!isValidElement<Props>(node)) return undefined;
  if (node.props["data-find"] === key) return node;
  if (typeof node.type === "string" || node.type === Fragment) return findMarked(node.props.children, key);
  return findMarked(expand(node), key);
}

/** The text a React node renders. */
export function nodeText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join("");
  if (!isValidElement<Props>(node)) return "";
  if (typeof node.type === "string" || node.type === Fragment) return nodeText(node.props.children);
  return nodeText(expand(node));
}
