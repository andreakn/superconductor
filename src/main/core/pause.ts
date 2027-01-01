// "Pause everything": stops every agent where it is, and holds back whatever the app would start by itself (wishes,
// automations, autopilot, hand-overs, resumes after the usage limit), to save the plan for what matters. A feature can
// be resumed by itself; then it works as always. Resuming the rest sends each stopped chat on its way again.
//
// Chats (core/chats.ts) asks here before anything reaches an agent: the one gate for all of the app. What is held is in
// pause.json, so a pause outlives a restart. Electron-free.
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import type { PauseStatus } from "../../shared/pause.ts";

export type HeldMessage = { text: string; by: "you" | "superconductor" };
/** A chat's part: `cut`: its turn was stopped, so it is told to carry on; `queued`: what it was to be sent meanwhile. */
export type HeldChat = { featureId: string; cut?: true; queued: HeldMessage[] };
type Saved = { since: string; going: string[]; held: Record<string, HeldChat> };

export type PauseDeps = {
  /** Stops the turns of all chats in the features that are held. */
  stopTurns(): void;
  /** Lets a chat go on with what was held for it. `but`: the user writes to it now, so it need not be told to carry on. */
  carryOn(chatId: string, held: HeldChat, but: boolean): void;
  changed(): void;
  /** Whether a chat is still there: what was held for one that is gone is nothing to tell of. */
  has?(chatId: string): boolean;
  /** Features were held for a while, and are not now (or are again): which, and for how long (ms). */
  waited?(was: (featureId: string) => boolean, ms: number): void;
  failed?(what: string, e: unknown): void;
  now?(): number;
};

function read(file: string): Saved | undefined {
  if (!existsSync(file)) return undefined;
  const o = JSON.parse(readFileSync(file, "utf8")) as Partial<Saved> | null;
  if (!o || typeof o.since !== "string" || Number.isNaN(Date.parse(o.since))) return undefined;
  const held = Object.entries(o.held && typeof o.held === "object" ? o.held : {}).flatMap(([id, h]): [string, HeldChat][] => {
    if (!h || typeof h.featureId !== "string") return [];
    const queued = (Array.isArray(h.queued) ? h.queued : []).filter((q) => q && typeof q.text === "string").map((q) => ({ text: q.text, by: q.by === "you" ? ("you" as const) : ("superconductor" as const) }));
    return [[id, { featureId: h.featureId, ...(h.cut === true ? { cut: true as const } : {}), queued }]];
  });
  return { since: o.since, going: (Array.isArray(o.going) ? o.going : []).filter((x) => typeof x === "string"), held: Object.fromEntries(held) };
}

export class Pause {
  private file: string;
  private d: PauseDeps;
  private saved?: Saved;

  constructor(file: string, d: PauseDeps) {
    this.file = file;
    this.d = d;
    try {
      this.saved = read(file);
    } catch (e) {
      d.failed?.("pause.json could not be read: nothing is paused", e);
    }
  }

  get on(): boolean {
    return Boolean(this.saved);
  }
  /** Nothing may start in it by itself now. */
  holds(featureId: string): boolean {
    return this.saved !== undefined && !this.saved.going.includes(featureId);
  }
  /** Something waits for it: it is not done, however idle it looks. */
  has(chatId: string): boolean {
    return this.saved?.held[chatId] !== undefined;
  }
  isCut(chatId: string): boolean {
    return this.saved?.held[chatId]?.cut === true;
  }
  status(): PauseStatus {
    const s = this.saved;
    if (!s) return { on: false, going: [], held: {} };
    const held: PauseStatus["held"] = {};
    for (const [id, h] of Object.entries(s.held)) {
      if (this.d.has && !this.d.has(id)) continue;
      const f = (held[h.featureId] ??= { cut: 0, queued: 0 });
      if (h.cut) f.cut++;
      f.queued += h.queued.length;
    }
    return { on: true, since: s.since, going: [...s.going], held };
  }

  /** Pauses everything; those resumed since the last press too. */
  pauseAll(): void {
    const was = this.saved;
    this.saved = { since: new Date(this.now()).toISOString(), going: [], held: was?.held ?? {} };
    if (was) this.d.waited?.((id) => !was.going.includes(id), this.now() - Date.parse(was.since));
    this.d.stopTurns();
    this.save();
  }
  /** A chat's turn is being stopped, with what was waiting behind it. */
  cut(chatId: string, featureId: string, queued: readonly HeldMessage[] = []): void {
    const h = this.entry(chatId, featureId);
    if (!h) return;
    h.cut = true;
    h.queued.push(...queued.map((q) => ({ text: q.text, by: q.by })));
    this.save();
  }
  /** Its turn was over before the stop reached it: there is nothing to carry on with. */
  finished(chatId: string): void {
    const h = this.saved?.held[chatId];
    if (!h?.cut) return;
    delete h.cut;
    if (!h.queued.length) delete this.saved?.held[chatId];
    this.save();
  }
  /** A message that waits until the feature is resumed. The same one twice (asked again after a restart) waits once. */
  hold(chatId: string, featureId: string, m: HeldMessage): void {
    const h = this.entry(chatId, featureId);
    if (!h || h.queued.some((q) => q.text === m.text)) return;
    h.queued.push({ text: m.text, by: m.by });
    this.save();
  }

  /** One feature carries on, the others stay. `writingTo`: the chat the user is writing to, which makes it so. */
  resume(featureId: string, writingTo?: string): void {
    const s = this.saved;
    if (!s || !this.holds(featureId)) return;
    s.going.push(featureId);
    const mine = Object.entries(s.held).filter(([, h]) => h.featureId === featureId);
    for (const [id] of mine) delete s.held[id];
    this.save();
    this.d.waited?.((id) => id === featureId, this.now() - Date.parse(s.since));
    for (const [id, h] of mine) this.go(id, h, id === writingTo);
  }
  /** All that is still held carries on. */
  resumeAll(): void {
    const s = this.saved;
    if (!s) return;
    this.saved = undefined;
    this.save();
    this.d.waited?.((id) => !s.going.includes(id), this.now() - Date.parse(s.since));
    for (const [id, h] of Object.entries(s.held)) this.go(id, h, false);
  }

  private now(): number {
    return this.d.now?.() ?? Date.now();
  }
  private entry(chatId: string, featureId: string): HeldChat | undefined {
    if (!this.saved) return undefined;
    return (this.saved.held[chatId] ??= { featureId, queued: [] });
  }
  private go(chatId: string, h: HeldChat, but: boolean): void {
    try {
      this.d.carryOn(chatId, h, but);
    } catch (e) {
      // The others still go on.
      this.d.failed?.(`chat ${chatId} could not carry on`, e);
    }
  }
  private save(): void {
    try {
      // Off is written too, not removed: a file left from before must not pause the next start.
      writeFileSync(`${this.file}.tmp`, JSON.stringify(this.saved ?? {}));
      renameSync(`${this.file}.tmp`, this.file);
    } catch (e) {
      this.d.failed?.("pause.json could not be written", e);
    }
    this.d.changed();
  }
}
