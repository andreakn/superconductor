// The user's decisions about text others wrote on GitHub (docs/DECISIONS.md 334): Bless passes a comment on to
// the agents (as the user's own and Copilot's comments are), Dismiss never does. A decision is for the text as the
// user saw it: it is remembered per comment (its URL) with the hash of its whole text, so a comment edited after
// being blessed is someone else's again until it is blessed anew. Kept on this machine, in the app's data folder.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export type BlessState = "blessed" | "dismissed";
type Entry = { hash: string; state: BlessState; at: string };

export class Blessings {
  private file: string;
  private now: () => Date;
  private map: Record<string, Entry> | undefined;

  constructor(file: string, now: () => Date = () => new Date()) {
    this.file = file;
    this.now = now;
  }

  private load(): Record<string, Entry> {
    if (this.map) return this.map;
    const out: Record<string, Entry> = {};
    try {
      if (existsSync(this.file)) {
        const raw = JSON.parse(readFileSync(this.file, "utf8")) as Record<string, Partial<Entry>>;
        for (const [url, e] of Object.entries(raw)) if (e && typeof e.hash === "string" && (e.state === "blessed" || e.state === "dismissed")) out[url] = { hash: e.hash, state: e.state, at: String(e.at ?? "") };
      }
    } catch {
      // A damaged file blesses nothing (fail closed).
    }
    return (this.map = out);
  }

  /** What the user decided about this comment as it reads now (its hash); nothing when it was never decided or has changed since. */
  stateOf(url: string, hash: string): BlessState | undefined {
    const e = this.load()[url];
    return e && e.hash === hash ? e.state : undefined;
  }

  /** Remembers a decision about the comment at `url` as it reads with `hash`. */
  set(url: string, hash: string, state: BlessState): void {
    if (!url || !hash) throw new Error("A blessing needs the comment's URL and the hash of its text.");
    const map = this.load();
    map[url] = { hash, state, at: this.now().toISOString() };
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(map, null, 2)}\n`);
    renameSync(tmp, this.file);
  }
}
