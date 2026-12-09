// The tooltip on a tab's attention dot: which chats there want the user, and why.

export type Attention = "needs" | "done";

/**
 * Names the chats behind a dot. Chats waiting for an answer come first (they make the dot red);
 * chats that only finished unseen follow. Undefined when nothing wants the user.
 */
export function attentionTitle(chats: { title: string; state: Attention | undefined }[]): string | undefined {
  const names = (s: Attention) => chats.filter((c) => c.state === s).map((c) => c.title.trim() || "Untitled chat");
  const needs = names("needs");
  const done = names("done");
  const lines: string[] = [];
  if (needs.length) lines.push(`${needs.length === 1 ? "Needs you" : `${needs.length} chats need you`}: ${needs.join(", ")}`);
  if (done.length) lines.push(`Finished while you were away: ${done.join(", ")}`);
  return lines.length ? lines.join("\n") : undefined;
}
