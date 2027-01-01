// Resuming chats the agent's usage limit stopped (Claude's 5-hour window…), once it resets. Each feature has a
// budget of such resumes (Feature.quotaResumes, none by default): one reset resumes all its stopped chats and
// uses one. Without budget a stopped chat only waits: the chat offers to resume it (shared/quota.ts). Electron-free.
import type { Chat } from "../../shared/chat.ts";
import { QUOTA_RESUME_TEXT, resumeAt } from "../../shared/quota.ts";
import type { Feature, Result } from "../../shared/types.ts";

/** A timer is never set further ahead than this (setTimeout's limit is ~24 days); it plans again when it fires. */
const LONGEST_WAIT_MS = 24 * 3600_000;

export type QuotaResumeDeps = {
  state(): { features: Feature[]; chats: Chat[] };
  send(chatId: string, text: string): Result<void>;
  /** Everything is paused, this feature too (core/pause.ts): the reset does not resume it. */
  held?(featureId: string): boolean;
  /** Sets a feature's budget left. */
  setBudget(featureId: string, n: number): void;
  log(featureId: string, text: string): void;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
};

export class QuotaResumer {
  private timers = new Map<string, { at: number; handle: unknown }>();
  private now: () => number;
  private setTimer: (fn: () => void, ms: number) => unknown;
  private clearTimer: (handle: unknown) => void;
  private d: QuotaResumeDeps;

  constructor(d: QuotaResumeDeps) {
    this.d = d;
    this.now = d.now ?? Date.now;
    this.setTimer = d.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = d.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  }

  /** A feature's chats waiting on the limit. */
  stopped(featureId: string): Chat[] {
    return this.d.state().chats.filter((c) => c.featureId === featureId && c.quotaStop);
  }

  /** When each feature with budget left resumes its stopped chats (the latest reset among them: they share the limit). */
  due(): Map<string, number> {
    const { features, chats } = this.d.state();
    const out = new Map<string, number>();
    for (const c of chats) {
      if (!c.quotaStop) continue;
      const f = features.find((x) => x.id === c.featureId);
      if (!f || f.archived || this.d.held?.(f.id) || !(f.quotaResumes && f.quotaResumes > 0)) continue;
      out.set(f.id, Math.max(out.get(f.id) ?? 0, resumeAt(c.quotaStop)));
    }
    return out;
  }

  /** Sets the timers anew after anything that changes them: a stop, a budget, a restart. */
  plan(): void {
    const due = this.due();
    for (const [id, t] of this.timers) {
      if (due.get(id) === t.at) continue;
      this.clearTimer(t.handle);
      this.timers.delete(id);
    }
    for (const [id, at] of due) {
      if (this.timers.has(id)) continue;
      const wait = Math.min(Math.max(0, at - this.now()), LONGEST_WAIT_MS);
      this.timers.set(id, { at, handle: this.setTimer(() => this.fire(id), wait) });
    }
  }

  /** The limit has reset for a feature: its stopped chats carry on, and its budget is one less. */
  private fire(featureId: string): void {
    this.timers.delete(featureId);
    const at = this.due().get(featureId);
    if (at === undefined) return;
    if (at > this.now() + 1000) return this.plan(); // a longer wait than one timer, or a later stop meanwhile
    const f = this.d.state().features.find((x) => x.id === featureId);
    const left = f?.quotaResumes ?? 0;
    if (!f || left <= 0) return;
    this.d.setBudget(featureId, left - 1);
    const sent = this.resume(featureId);
    this.d.log(featureId, `The usage limit reset: resumed ${sent.join(", ") || "no chat"} by itself (${left - 1} automatic resume${left - 1 === 1 ? "" : "s"} left).`);
    this.plan();
  }

  /** Resumes a feature's stopped chats now, using no budget (the user's "Resume now"); the titles of those resumed. */
  resumeNow(featureId: string): Result<string[]> {
    const sent = this.resume(featureId);
    if (!sent.length) return { ok: false, error: "None of its chats waits on the usage limit." };
    this.d.log(featureId, `Resumed ${sent.join(", ")} after the usage limit (by hand).`);
    this.plan();
    return { ok: true, value: sent };
  }

  private resume(featureId: string): string[] {
    const sent: string[] = [];
    for (const c of this.stopped(featureId)) {
      const r = this.d.send(c.id, QUOTA_RESUME_TEXT);
      if (r.ok) sent.push(`“${c.title}”`);
      else this.d.log(featureId, `Could not resume “${c.title}” after the usage limit: ${r.error}`);
    }
    return sent;
  }

  stop(): void {
    for (const t of this.timers.values()) this.clearTimer(t.handle);
    this.timers.clear();
  }
}
