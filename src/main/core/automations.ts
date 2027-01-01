// Automations: starts their runs when their schedule is due, archives a run that found nothing and left nothing,
// and carries out what the user decides about the others in the inbox. The rules are in shared/automations.ts;
// what this needs from the app comes in as AutomationDeps (index.ts wires it), so tests run it on fakes.
import { randomUUID } from "node:crypto";
import {
  archivesItself,
  type Automation,
  type AutomationInput,
  type AutomationOutcome,
  automationPrompt,
  type AutomationRun,
  type AutomationsOverview,
  checkAutomation,
  type InboxInput,
  inboxRows,
  isDue,
  nextRun,
  refusal,
  type RunAction,
  type RunChanges,
  type RunFacts,
  runState,
  type RunView,
  savedAutomation,
} from "../../shared/automations.ts";
import type { Feature, Result } from "../../shared/types.ts";
import { git } from "./run.ts";

/** What a run's chats say, read at once (RunFacts without the parts this module works out itself). */
export type RunChats = Pick<RunFacts, "chat" | "working" | "asks" | "error" | "talked" | "program">;

export type AutomationDeps = {
  now(): number;
  automations(): Automation[];
  /** Saves the automations: on disk when it returns. */
  setAutomations(fn: (list: Automation[]) => Automation[]): void;
  /** The names the form may use. */
  known(): { repos: string[]; profiles: string[] };
  /** The live features that are automation runs, in every hall. */
  runs(): Feature[];
  patchRun(featureId: string, patch: Partial<AutomationRun>): void;
  hallOf(featureId: string): string;
  /** Makes the run's feature (a sketch with its repo) in the Home hall. */
  create(a: Automation, run: AutomationRun): Promise<Result<Feature>>;
  chat: {
    /** Starts the run's central chat. `reportTool`: AutomationReport as its agent knows it. */
    create(featureId: string): Result<{ id: string; reportTool: string }>;
    send(chatId: string, text: string, by: "you" | "superconductor"): Result<void>;
    /** The run's central chat. */
    central(featureId: string): string | undefined;
    facts(featureId: string): RunChats;
    /** Ends the chat's session, so that the next message starts one with the budget as it is then. */
    endSession(chatId: string): void;
  };
  changes(f: Feature): Promise<RunChanges>;
  costUsd(featureId: string): number;
  /** The Create PRs path (the phone's too): asks the run's central chat to open its PR. Throws a sentence when it cannot. */
  createPrs(featureId: string): Promise<void>;
  /** The URL of the run's PR on GitHub; null when there is none. Throws when GitHub cannot say. */
  pr(featureId: string): Promise<string | null>;
  retire(featureId: string, mode: "archive" | "delete"): Promise<unknown>;
  log(featureId: string, text: string): void;
  warn(text: string, e?: unknown): void;
  /** Everything is paused (core/pause.ts): none starts by itself. */
  paused?(): boolean;
  /** The inbox's rows that are not automation runs. */
  others(): Pick<InboxInput, "wishes" | "auditions" | "tuning" | "tuneUps">;
  /** Something the screen shows changed. */
  changed(): void;
};

/**
 * Whether a run's worktrees hold uncommitted or untracked files, or commits their base does not have. Asked of git
 * directly: GitHub.branchStatus counts a failed look as no commits, and a run must never be archived on that.
 */
export async function worktreeChanges(f: Pick<Feature, "repos">): Promise<RunChanges> {
  let out: RunChanges = f.repos.length ? "no" : "unknown";
  for (const r of f.repos) {
    try {
      if (await git(r.path, "status", "--porcelain", "--untracked-files=all")) return "yes";
      const ahead = await git(r.path, "rev-list", "--count", `${r.baseRef}..HEAD`);
      if (!/^\d+$/.test(ahead)) out = "unknown";
      else if (ahead !== "0") return "yes";
    } catch {
      out = "unknown";
    }
  }
  return out;
}

const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : String(e) });
const done: Result<void> = { ok: true, value: undefined };

export class Automations {
  private d: AutomationDeps;
  /** The automations a run is being made of now. */
  private starting = new Set<string>();
  private ticking = false;
  /** What is being done with a run (settling it, an action of the user's), one thing after the other. */
  private lines = new Map<string, Promise<unknown>>();

  constructor(d: AutomationDeps) {
    this.d = d;
  }

  // --- the list

  save(input: AutomationInput): Result<Automation> {
    const checked = checkAutomation(input, this.d.known());
    if (!checked.ok) return checked;
    const was = input.id ? this.find(input.id) : undefined;
    if (input.id && !was) return fail("That automation is gone.");
    const next = savedAutomation(was, checked.value, was?.id ?? randomUUID(), this.d.now());
    this.d.setAutomations((list) => (was ? list.map((a) => (a.id === next.id ? next : a)) : [...list, next]));
    this.d.changed();
    return { ok: true, value: next };
  }

  /** Its runs keep their own record of it (Feature.automation) and stay usable. */
  remove(id: string): Result<void> {
    if (!this.find(id)) return fail("That automation is gone.");
    this.d.setAutomations((list) => list.filter((a) => a.id !== id));
    this.d.changed();
    return done;
  }

  dismissError(id: string): Result<void> {
    this.patch(id, { lastError: undefined });
    return done;
  }

  async overview(): Promise<AutomationsOverview> {
    const runs = await Promise.all(this.d.runs().map((f) => this.view(f)));
    const automations = this.d.automations();
    const now = this.d.now();
    return {
      automations: automations.map((a) => ({
        ...a,
        ...(a.enabled ? { nextRun: nextRun(a.schedule, now) } : {}),
        live: runs
          .filter((r) => r.run.id === a.id && !r.run.approvedAt)
          .sort((x, y) => y.run.startedAt.localeCompare(x.run.startedAt))
          .map((r) => ({ featureId: r.featureId, hall: r.hall, working: runState(r.run, r.facts) === "working" })),
        ...(this.starting.has(a.id) ? { starting: true } : {}),
      })),
      inbox: inboxRows({ automations, runs, ...this.d.others() }),
    };
  }

  // --- the clock

  /** Settles the runs that ended, then starts at most one that is due. A tick that comes while one is at work does nothing. */
  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      for (const f of this.d.runs()) await this.settle(f.id, true).catch((e) => this.d.warn(`could not settle the run ${f.name}`, e));
      // While everything is paused a time that passes waits: it starts once, after.
      const next = this.d.paused?.() ? undefined : this.due();
      if (next) {
        // Saved first: a crash from here on cannot start this time's run twice.
        this.patch(next.id, { firedAt: this.at() });
        await this.start(next);
      }
    } catch (e) {
      this.d.warn("the automations' tick failed", e);
    } finally {
      this.ticking = false;
    }
  }

  /** The first due automation that can start; the times of those held up by their own last run are skipped, and noted. */
  private due(): Automation | undefined {
    let next: Automation | undefined;
    for (const a of this.d.automations()) {
      if (!isDue(a, this.d.now())) continue;
      const why = this.heldUp(a.id);
      if (why) this.patch(a.id, { firedAt: this.at(), lastSkipped: { at: this.at(), why } });
      else next ??= a;
    }
    return next;
  }

  /** Why an automation cannot start another run now: one of its runs is not approved, archived or discarded yet. */
  private heldUp(id: string): string | undefined {
    if (this.starting.has(id)) return "A run of it is starting.";
    const live = this.d.runs().filter((f) => f.automation!.id === id && !f.automation!.approvedAt);
    if (!live.length) return undefined;
    return live.some((f) => runState(f.automation!, this.quick(f)) === "working") ? "Its last run is still working." : "Its last run waits for you in the inbox.";
  }

  /** Starts a run now, whether it is on or not. Its schedule stays as it is. */
  async runNow(id: string): Promise<Result<string>> {
    if (!this.find(id)) return fail("That automation is gone.");
    // A run that just ended with nothing to tell is out of the way first.
    for (const f of this.d.runs()) if (f.automation!.id === id) await this.settle(f.id).catch((e) => this.d.warn(`could not settle the run ${f.name}`, e));
    const a = this.find(id);
    if (!a) return fail("That automation is gone.");
    const why = this.heldUp(id);
    return why ? fail(why) : this.start(a);
  }

  private async start(a: Automation): Promise<Result<string>> {
    this.starting.add(a.id);
    this.d.changed();
    const run: AutomationRun = { id: a.id, name: a.name, startedAt: this.at(), ...(a.maxUsd ? { maxUsd: a.maxUsd } : {}) };
    try {
      const made = await this.d.create(a, run);
      if (!made.ok) throw new Error(made.error);
      const chat = this.d.chat.create(made.value.id);
      if (!chat.ok) throw new Error(chat.error);
      const sent = this.d.chat.send(chat.value.id, automationPrompt(a, chat.value.reportTool), "superconductor");
      if (!sent.ok) throw new Error(sent.error);
      this.patch(a.id, { lastRunAt: run.startedAt, lastError: undefined, lastSkipped: undefined });
      return { ok: true, value: made.value.id };
    } catch (e) {
      // No agent worked in it: a half-made run is only in the way.
      for (const f of this.d.runs().filter((x) => x.automation!.id === a.id && x.automation!.startedAt === run.startedAt))
        await this.d.retire(f.id, "delete").catch((err) => this.d.warn(`could not remove the half-made run ${f.name}`, err));
      const { error } = fail(e);
      this.patch(a.id, { lastError: { at: run.startedAt, text: error } });
      return fail(error);
    } finally {
      this.starting.delete(a.id);
      this.d.changed();
    }
  }

  // --- the runs

  /** What a run's agent reported (AutomationReport): the answer to the agent. */
  report(featureId: string, outcome: AutomationOutcome, summary: string): string {
    if (!this.run(featureId)) return "This chat is not a run of an automation.";
    if (!summary.trim()) return "Give a short summary too.";
    this.d.patchRun(featureId, { report: { outcome, summary: summary.trim(), at: this.at() } });
    this.d.log(featureId, `Reported ${outcome === "nothing" ? "nothing to do" : "something found"}: ${summary.trim().split("\n")[0]}`);
    this.d.changed();
    return outcome === "nothing"
      ? "Noted. End your turn now: the run archives itself if its worktree is clean, else it waits for the user."
      : "Noted. End your turn now: the run waits for the user in the Automations inbox.";
  }

  /** One of a run's chats stopped working: it may be done. */
  async turnEnded(featureId: string): Promise<void> {
    await this.settle(featureId).catch((e) => this.d.warn("could not settle a run", e));
    this.d.changed();
  }

  /**
   * Archives a run that has nothing for the user. `prs`: an approved run whose turn ended is also held against
   * GitHub, and comes back to the inbox when no PR came of it (on the tick only, so a PR just made is listed by then).
   */
  private settle(featureId: string, prs = false): Promise<void> {
    return this.inLine(featureId, async () => {
      const f = this.run(featureId);
      if (!f) return;
      if (f.automation!.approvedAt) {
        if (prs && !f.automation!.prUrl) await this.settleApproved(f);
        return;
      }
      if (f.automation!.report?.outcome !== "nothing") return;
      const facts = await this.facts(f);
      const now = this.run(featureId);
      if (!now || !archivesItself(now.automation!, facts)) return;
      this.d.log(featureId, `Archived by itself: the run of “${now.automation!.name}” found nothing and left no changes.`);
      try {
        await this.d.retire(featureId, "archive");
      } catch (e) {
        this.d.patchRun(featureId, { note: `It could not archive itself: ${fail(e).error}` });
      }
      this.d.changed();
    });
  }

  private async settleApproved(f: Feature): Promise<void> {
    const state = runState(f.automation!, this.quick(f));
    if (state === "working" || state === "asks") return;
    let url: string | null;
    try {
      url = await this.d.pr(f.id);
    } catch (e) {
      this.d.warn(`could not look for the pull request of the run ${f.name}; trying again`, e);
      return;
    }
    const error = this.d.chat.facts(f.id).error;
    this.d.patchRun(f.id, url ? { prUrl: url } : { approvedAt: undefined, note: `You approved it, but no pull request came of it${error ? `: ${error}` : "."}` });
    if (!url) this.d.log(f.id, "Approved, but the turn ended without a pull request: back in the Automations inbox.");
    this.d.changed();
  }

  /** The user approved a run: its agent commits, pushes and opens the PR. */
  approve(featureId: string): Promise<Result<void>> {
    return this.act("approve", featureId, async (f) => {
      try {
        await this.freshBudget(f, () => this.d.createPrs(f.id));
      } catch (e) {
        // Opened by hand already (from the feature itself): then this only takes the run off the inbox.
        const url = await this.d.pr(f.id).catch(() => null);
        if (!url) throw e;
        this.d.patchRun(f.id, { approvedAt: this.at(), prUrl: url, note: undefined });
        return;
      }
      this.d.patchRun(f.id, { approvedAt: this.at(), note: undefined });
      this.d.log(f.id, "Approved: its agent opens the pull request.");
    });
  }

  /** The user sends a run back to work, in their own words. */
  revise(featureId: string, text: string): Promise<Result<void>> {
    return this.act("revise", featureId, async (f) => {
      if (!text.trim()) throw new Error("Say what to revise.");
      await this.freshBudget(f, async () => {
        const sent = this.d.chat.send(this.d.chat.central(f.id)!, text.trim(), "you");
        if (!sent.ok) throw new Error(sent.error);
      });
      this.d.patchRun(f.id, { revisedAt: this.at(), report: undefined, note: undefined });
    });
  }

  discard(featureId: string): Promise<Result<void>> {
    return this.act("discard", featureId, async (f) => void (await this.d.retire(f.id, "delete")));
  }

  archive(featureId: string): Promise<Result<void>> {
    return this.act("archive", featureId, async (f) => {
      this.d.log(f.id, "Archived from the Automations inbox.");
      await this.d.retire(f.id, "archive");
    });
  }

  /** One of the inbox's actions, once the run's state has been looked at again. */
  private act(action: RunAction, featureId: string, carryOut: (f: Feature) => Promise<void>): Promise<Result<void>> {
    return this.inLine(featureId, async () => {
      try {
        const f = this.run(featureId);
        if (!f) return fail("That run is gone.");
        const facts = await this.facts(f);
        const why = refusal(action, f.automation!, facts);
        if (why) return fail(why);
        await carryOut(f);
        return done;
      } catch (e) {
        return fail(e);
      } finally {
        this.d.changed();
      }
    });
  }

  /** The user lets a capped run carry on: its cap counts from here. Put back if the message does not get through. */
  private async freshBudget(f: Feature, send: () => Promise<void>): Promise<void> {
    if (!f.automation!.maxUsd) return send();
    const before = f.automation!.budgetBase;
    this.d.patchRun(f.id, { budgetBase: this.d.costUsd(f.id) });
    try {
      const chat = this.d.chat.central(f.id);
      if (chat) this.d.chat.endSession(chat);
      await send();
    } catch (e) {
      this.d.patchRun(f.id, { budgetBase: before });
      throw e;
    }
  }

  /** What is left of a run's cap, for a session about to start; undefined: no cap. */
  budgetLeft(run: AutomationRun, costUsd: number): number | undefined {
    return run.maxUsd ? Math.max(0, run.maxUsd - (costUsd - (run.budgetBase ?? 0))) : undefined;
  }

  // --- helpers

  private at = () => new Date(this.d.now()).toISOString();
  private find = (id: string) => this.d.automations().find((a) => a.id === id);
  private run = (featureId: string) => this.d.runs().find((f) => f.id === featureId);

  private patch(id: string, patch: Partial<Automation>): void {
    this.d.setAutomations((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    this.d.changed();
  }

  private inLine<T>(featureId: string, fn: () => Promise<T>): Promise<T> {
    const next = (this.lines.get(featureId) ?? Promise.resolve()).then(fn, fn);
    const settled = next.catch(() => {});
    this.lines.set(featureId, settled);
    void settled.then(() => this.lines.get(featureId) === settled && this.lines.delete(featureId));
    return next;
  }

  /** A run's state without asking git (its changes unknown). */
  private quick(f: Feature): RunFacts {
    const chats = this.d.chat.facts(f.id);
    return { ...chats, changes: "unknown", ...(!chats.chat && this.starting.has(f.automation!.id) ? { starting: true } : {}) };
  }

  private async facts(f: Feature): Promise<RunFacts> {
    const state = runState(f.automation!, this.quick(f));
    const changes = state === "working" ? "unknown" : await this.d.changes(f);
    // The chats again after git: one may have started meanwhile.
    return { ...this.quick(f), changes };
  }

  private async view(f: Feature): Promise<RunView> {
    return { featureId: f.id, hall: this.d.hallOf(f.id), song: f.name, repo: f.repos.map((r) => r.name).join(", "), run: f.automation!, facts: f.automation!.approvedAt ? this.quick(f) : await this.facts(f) };
  }
}
