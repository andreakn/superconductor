// The PR's open review threads in the Changes view: where each sits in a file's diff, and which may be sent to a chat.
// Only Copilot's, the user's own and the ones the user blessed may reach an agent (docs/DECISIONS.md 334); anyone
// else's wait for the user's blessing, and dismissed ones never go.
import { type PrDetails, type PrThread, threadTrust } from "./github.ts";
import type { Result } from "./types.ts";

/** Whether a thread may be sent to a chat: Copilot's, the user's own, or blessed. */
export const sendableThread = (t: PrThread): boolean => {
  const trust = threadTrust(t);
  return trust === "copilot" || trust === "me" || trust === "blessed";
};

/**
 * A file's threads: those GitHub still places at a line, keyed `${side}:${line}` as the diff's lines are (a thread
 * without a side is on the new one), and the rest (outdated, or without a line), listed under the file.
 */
export function threadsForFile(threads: PrThread[], path: string): { anchored: { key: string; thread: PrThread }[]; loose: PrThread[] } {
  const anchored: { key: string; thread: PrThread }[] = [];
  const loose: PrThread[] = [];
  for (const t of threads) {
    if (t.path !== path) continue;
    if (!t.outdated && t.line) anchored.push({ key: `${t.side ?? "new"}:${t.line}`, thread: t });
    else loose.push(t);
  }
  return { anchored, loose };
}

/**
 * The threads to send: those with the given URLs (all, without), of the PR as read now. Refused when a URL is not an open
 * thread of the PR or names one that may not be sent, and when nothing is left.
 */
export function threadsToSend(pr: Pick<PrDetails, "threads">, urls?: string[]): Result<PrThread[]> {
  if (urls) {
    const picked: PrThread[] = [];
    for (const url of new Set(urls)) {
      const t = pr.threads.find((x) => x.url === url);
      if (!t) return { ok: false, error: "That thread is not open on the PR any more." };
      if (!sendableThread(t)) return { ok: false, error: `${t.author || "Someone"}'s comment is not yours: bless it first (✋) to send it to an agent.` };
      picked.push(t);
    }
    return picked.length ? { ok: true, value: picked } : { ok: false, error: "No threads to send." };
  }
  const all = pr.threads.filter(sendableThread);
  return all.length ? { ok: true, value: all } : { ok: false, error: "No open threads on the PR may be sent: others' comments need your blessing (✋) first." };
}
