// The left pane's tabs: Music (features), Chats (standalone chats) and, when some orchestra works its
// wishlist unsupervised, Wishes (the features made from wishes). Pure, shared by the window and the tests.
import { type Feature, isChat, type RepoEntry } from "./types.ts";

export type Pane = "features" | "chats" | "wishes";

/**
 * Whether any repo's wishes are worked unsupervised: it is on an orchestra that works its wishlist
 * unsupervised, and its own wishes are not turned off (the rule `wishRepoChoices` uses).
 */
export function anyAutoHandled(repos: Pick<RepoEntry, "line" | "wishes">[], lines: Record<string, { unsupervised?: { enabled?: boolean } }> | undefined): boolean {
  return repos.some((r) => Boolean(r.line && lines?.[r.line]?.unsupervised?.enabled && !r.wishes?.off));
}

/** The tab a feature is listed in: chats in Chats, wish features in Wishes (when that tab is shown), the rest in Music. */
export function paneOf(f: Pick<Feature, "kind" | "wish">, wishesTab: boolean): Pane {
  if (isChat(f)) return "chats";
  return wishesTab && f.wish ? "wishes" : "features";
}

/**
 * The state without Coda runs (`Feature.codaFor`), auditions (`Feature.auditionFor`) and their chats: they work in the
 * background and are never listed (the Coda and Auditions views show them).
 */
export function withoutCodaRuns<S extends { features: { id: string; codaFor?: unknown; auditionFor?: unknown }[]; chats: { featureId: string }[] }>(s: S): S {
  if (!s.features.some((f) => f.codaFor || f.auditionFor)) return s;
  const hidden = new Set(s.features.filter((f) => f.codaFor || f.auditionFor).map((f) => f.id));
  return { ...s, features: s.features.filter((f) => !hidden.has(f.id)), chats: s.chats.filter((c) => !hidden.has(c.featureId)) };
}
