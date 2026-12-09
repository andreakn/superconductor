// Looking time: how long each feature was on screen while the user was at
// the computer. The window reports the feature it shows (null: none, hidden,
// or not focused); a span stops when the system has been idle for five
// minutes. Spans are appended to <data>/watch/<featureId>.jsonl (flushed
// every minute and on quit), not kept in the store (its every change is
// broadcast to the window). Archiving copies the file into the archive folder
// as watch.jsonl (retire.ts); the liner notes read it. Electron-free: the
// idle time and the clock are passed in.
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { WatchSpan } from "../../shared/linernotes.ts";

/** Idle longer than this (seconds) and the user is not looking. */
export const IDLE_SECONDS = 300;

export type WatchingDeps = {
  /** The folder the spans go in: one, or per feature (its hall's). */
  dir: string | ((featureId: string) => string);
  /** Seconds since the user last touched the keyboard or mouse (Electron's powerMonitor.getSystemIdleTime). */
  idleSeconds: () => number;
  now?: () => number;
};

export class Watching {
  private d: WatchingDeps;
  /** The feature on screen, as the window last said. */
  private shown: string | null = null;
  /** The span being counted (none while nothing is shown, or the user is away). */
  private open?: { featureId: string; from: number };
  private pending = new Map<string, WatchSpan[]>();

  constructor(d: WatchingDeps) {
    this.d = d;
  }

  private now(): number {
    return (this.d.now ?? Date.now)();
  }

  /** The window shows this feature (visible and focused), or none. */
  report(featureId: string | null): void {
    if (featureId === this.shown) return;
    this.close(this.now());
    this.shown = featureId;
    if (featureId && this.d.idleSeconds() < IDLE_SECONDS) this.open = { featureId, from: this.now() };
  }

  /**
   * Called every minute or so: a span stops when the user went idle (at the moment they did), starts
   * again when they are back, and the spans so far are written.
   */
  tick(): void {
    const now = this.now();
    const idle = this.d.idleSeconds();
    if (this.open && idle >= IDLE_SECONDS) this.close(Math.max(this.open.from, now - idle * 1000));
    else if (!this.open && this.shown && idle < IDLE_SECONDS) this.open = { featureId: this.shown, from: now };
    else if (this.open) {
      // Written as it goes, so a crash loses a minute at most.
      const id = this.open.featureId;
      this.close(now);
      this.open = { featureId: id, from: now };
    }
    this.flush();
  }

  private close(at: number): void {
    const o = this.open;
    this.open = undefined;
    if (!o || at - o.from < 1000) return;
    const list = this.pending.get(o.featureId) ?? [];
    // Back-to-back pieces (the minute ticks) join into one span.
    const last = list.at(-1);
    if (last && Date.parse(last.to) === o.from) last.to = new Date(at).toISOString();
    else list.push({ from: new Date(o.from).toISOString(), to: new Date(at).toISOString() });
    this.pending.set(o.featureId, list);
  }

  /** Writes the spans gathered so far (the open one stays open). */
  flush(): void {
    if (!this.pending.size) return;
    for (const [id, spans] of this.pending) {
      try {
        mkdirSync(this.dirOf(id), { recursive: true });
        appendFileSync(this.file(id), spans.map((s) => JSON.stringify(s)).join("\n") + "\n");
      } catch (e) {
        console.error(`watching: could not write ${id}: ${(e as Error).message}`);
      }
    }
    this.pending.clear();
  }

  /** Closes the open span and writes everything (on quit, and before a feature is archived). */
  stop(): void {
    const id = this.open?.featureId;
    this.close(this.now());
    this.flush();
    if (id && this.shown === id) this.shown = null;
  }

  /** Everything written for a feature up to now, the open span closed first. */
  spans(featureId: string): WatchSpan[] {
    if (this.open?.featureId === featureId) {
      const now = this.now();
      this.close(now);
      this.open = { featureId, from: now };
    }
    this.flush();
    return readWatch(this.file(featureId));
  }

  file(featureId: string): string {
    return join(this.dirOf(featureId), `${featureId.replace(/[^\w-]/g, "_")}.jsonl`);
  }

  private dirOf(featureId: string): string {
    return typeof this.d.dir === "function" ? this.d.dir(featureId) : this.d.dir;
  }

  /** The feature is gone (archived: its spans were copied; deleted): its file goes. */
  forget(featureId: string): void {
    if (this.open?.featureId === featureId) this.open = undefined;
    if (this.shown === featureId) this.shown = null;
    this.pending.delete(featureId);
    rmSync(this.file(featureId), { force: true });
  }
}

/** The spans in a watch file (none when it is missing; bad lines skipped). */
export function readWatch(file: string): WatchSpan[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .flatMap((l) => {
      try {
        const s = JSON.parse(l) as WatchSpan;
        return typeof s.from === "string" && typeof s.to === "string" ? [s] : [];
      } catch {
        return [];
      }
    });
}
