// Telling a Jira key (or a link to an issue) from free text, where the user may type either.
import type { Feature } from "./types.ts";

/** Whether the user holds an issue's status (manual Jira status), in any live feature that has it: then nothing moves it. */
export const jiraHeld = (features: readonly Pick<Feature, "archived" | "jiraTrack">[], key: string): boolean => features.some((f) => !f.archived && Boolean(f.jiraTrack?.[key]?.held));

/** "ABC-123" or ".../browse/ABC-123" as the whole input: the key; anything else (a summary that mentions a key too): null. */
export function parseKeyLike(text: string): string | null {
  const t = text.trim();
  const whole = /^([A-Za-z][A-Za-z0-9_]+-\d+)$/.exec(t)?.[1];
  if (whole) return whole.toUpperCase();
  const link = /^https?:\/\/\S+\/browse\/([A-Za-z][A-Za-z0-9_]+-\d+)\S*$/.exec(t)?.[1];
  return link ? link.toUpperCase() : null;
}

/** The Jira key a text starts with ("SHOP-8259 Feature toggle…", "SHOP-8259: …"), or null. */
export function leadingKey(text: string): string | null {
  return /^\s*([A-Za-z][A-Za-z0-9_]+-\d+)(?=$|[\s:.,)\]-])/.exec(text)?.[1]?.toUpperCase() ?? null;
}

/**
 * A Jira summary made short for the sidebar: without its own key or [tags] in front ("[FE] SHOP-1: Cart
 * lock retry" → "Cart lock retry"); the row cuts it off where it no longer fits.
 */
export function shortSummary(summary: string, key: string): string {
  let s = summary.trim();
  for (let i = 0; i < 4; i++) {
    const next = s
      .replace(new RegExp(`^${key.replace(/[-]/g, "\\-")}\\b[\\s:–—-]*`, "i"), "")
      .replace(/^\[[^\]]{1,20}\]\s*/, "")
      .replace(/^\([^)]{1,20}\)\s*/, "");
    if (next === s) break;
    s = next;
  }
  return s || summary.trim();
}
