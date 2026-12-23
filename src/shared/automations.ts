// Automations: a prompt that runs by itself on a schedule, each run a sketch of its own, and the inbox that lists
// what waits for the user (their runs, and the wishes, auditions and alerts that already have views of their own).
// Everything here is pure; core/automations.ts starts the runs and settles them.

import { describeAsk, openAsk } from "./asks.ts";
import type { ChatItem } from "./chat.ts";

export type Schedule =
  /** Every hour, at this minute. */
  | { every: "hour"; minute: number }
  /** Every day at HH:MM, local time. */
  | { every: "day"; at: string }
  /** Every week on a day (0: Sunday, as Date.getDay) at HH:MM, local time. */
  | { every: "week"; day: number; at: string };

/** One automation (State.automations). Machine-wide, in the Home hall's state, as the wish runs are. */
export type Automation = {
  id: string;
  name: string;
  /** What each run is asked to do, in the user's words. */
  prompt: string;
  /** The configured repo its runs get a worktree of. */
  repo: string;
  schedule: Schedule;
  /** The agent profile its runs start on (absent: the default one). */
  profile?: string;
  /** What one run may cost in dollars (absent: no cap). Claude's cost only. */
  maxUsd?: number;
  enabled: boolean;
  createdAt: string;
  /** Its schedule is settled up to here: a time after it, and not after now, is due. */
  firedAt: string;
  /** When its last run started. */
  lastRunAt?: string;
  /** The last scheduled time that was passed over, and why (until a run starts). */
  lastSkipped?: { at: string; why: string };
  /** Why its last run could not start (until dismissed, or a run starts). */
  lastError?: { at: string; text: string };
};

/** What the form saves: no `id` for a new one. */
export type AutomationInput = Pick<Automation, "name" | "prompt" | "repo" | "schedule" | "profile" | "maxUsd" | "enabled"> & { id?: string };

export type AutomationOutcome = "nothing" | "found";

/** What a run is of (Feature.automation). Kept by name, so a run outlives its automation. */
export type AutomationRun = {
  id: string;
  name: string;
  startedAt: string;
  /** What its agent reported (AutomationReport); cleared when the user has it revised. */
  report?: { outcome: AutomationOutcome; summary: string; at: string };
  revisedAt?: string;
  /** The user approved it: its agent opens the PR. */
  approvedAt?: string;
  /** Its PR, once seen after the approval. */
  prUrl?: string;
  /** Something the user should know about it (approved, but no PR came of it). */
  note?: string;
  /** The automation's cap when the run started, and the cost it counts from (moved on when the user lets it carry on). */
  maxUsd?: number;
  budgetBase?: number;
};

// --- schedules

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const clock = (at: string): [number, number] | null => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(at);
  return m ? [Number(m[1]), Number(m[2])] : null;
};

export function validSchedule(s: unknown): s is Schedule {
  if (!s || typeof s !== "object") return false;
  const x = s as { every?: unknown; minute?: unknown; at?: unknown; day?: unknown };
  const whole = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  if (x.every === "hour") return whole(x.minute, 59);
  if (typeof x.at !== "string" || !clock(x.at)) return false;
  return x.every === "day" || (x.every === "week" && whole(x.day, 6));
}

/** `days` from now's date at the schedule's time. The local Date constructor settles daylight saving: a time that does not exist that day falls after the change. */
const onDay = (now: Date, days: number, [h, m]: [number, number]) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, h, m).getTime();

/** The latest time at or before `now` (epoch ms) that the schedule names. */
export function lastDue(s: Schedule, now: number): number {
  const d = new Date(now);
  if (s.every === "hour") {
    // Counted back from now, not built from the hour's name: when the clocks go back, an hour comes twice.
    const into = (d.getMinutes() - s.minute + 60) % 60;
    return now - into * MINUTE - d.getSeconds() * 1000 - d.getMilliseconds();
  }
  const at = clock(s.at)!;
  const step = s.every === "day" ? 1 : 7;
  const back = s.every === "day" ? 0 : (d.getDay() - s.day + 7) % 7;
  const t = onDay(d, -back, at);
  return t <= now ? t : onDay(d, -back - step, at);
}

/** The first time after `now` that the schedule names. */
export function nextRun(s: Schedule, now: number): number {
  if (s.every === "hour") return lastDue(s, now) + HOUR;
  const d = new Date(now);
  const at = clock(s.at)!;
  const step = s.every === "day" ? 1 : 7;
  const ahead = s.every === "day" ? 0 : (s.day - d.getDay() + 7) % 7;
  const t = onDay(d, ahead, at);
  return t > now ? t : onDay(d, ahead + step, at);
}

/** Whether a scheduled time has come since the last one it settled. Several missed ones (the app was closed) are one. */
export const isDue = (a: Pick<Automation, "enabled" | "schedule" | "firedAt">, now: number): boolean => a.enabled && lastDue(a.schedule, now) > (Date.parse(a.firedAt) || 0);

const pad = (n: number) => String(n).padStart(2, "0");
export const scheduleText = (s: Schedule): string =>
  s.every === "hour" ? `Hourly at :${pad(s.minute)}` : s.every === "day" ? `Daily at ${s.at}` : `${DAYS[s.day]}s at ${s.at}`;

const sameSchedule = (a: Schedule, b: Schedule) => scheduleText(a) === scheduleText(b);

// --- the form

export const NAME_MAX = 80;
export const PROMPT_MAX = 20_000;

/** The form's input, tidied; or what is wrong with it, in a sentence. */
export function checkAutomation(input: AutomationInput, known: { repos: string[]; profiles: string[] }): { ok: true; value: AutomationInput } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false as const, error });
  const name = String(input.name ?? "").trim();
  const prompt = String(input.prompt ?? "").trim();
  if (!name) return fail("Give the automation a name.");
  if (name.length > NAME_MAX) return fail(`Its name is too long (at most ${NAME_MAX} characters).`);
  if (!prompt) return fail("Say what it should do.");
  if (prompt.length > PROMPT_MAX) return fail(`Its prompt is too long (at most ${PROMPT_MAX} characters).`);
  if (!input.repo) return fail("Pick the repo it works in.");
  if (!known.repos.includes(input.repo)) return fail(`No repository called "${input.repo}".`);
  if (input.profile && !known.profiles.includes(input.profile)) return fail(`No profile called "${input.profile}".`);
  if (!validSchedule(input.schedule)) return fail("Its schedule needs a time (HH:MM), or a minute from 0 to 59.");
  const { maxUsd } = input;
  if (maxUsd !== undefined && !(Number.isFinite(maxUsd) && maxUsd > 0)) return fail("The most a run may cost must be above 0 dollars (or empty: no cap).");
  const s = input.schedule;
  return {
    ok: true,
    value: {
      ...(input.id ? { id: input.id } : {}),
      name,
      prompt,
      repo: input.repo,
      schedule: s.every === "hour" ? { every: "hour", minute: s.minute } : s.every === "day" ? { every: "day", at: s.at } : { every: "week", day: s.day, at: s.at },
      ...(input.profile ? { profile: input.profile } : {}),
      ...(maxUsd !== undefined ? { maxUsd } : {}),
      enabled: Boolean(input.enabled),
    },
  };
}

/** The automation as saved: a new one, one turned on and one with another schedule start from now, so none fires for a time already past. */
export function savedAutomation(was: Automation | undefined, input: AutomationInput, id: string, now: number): Automation {
  const at = new Date(now).toISOString();
  const { id: _id, ...fields } = input;
  if (!was) return { ...fields, id, createdAt: at, firedAt: at };
  const fresh = (input.enabled && !was.enabled) || !sameSchedule(was.schedule, input.schedule);
  return {
    ...fields,
    id: was.id,
    createdAt: was.createdAt,
    firedAt: fresh ? at : was.firedAt,
    ...(was.lastRunAt ? { lastRunAt: was.lastRunAt } : {}),
    ...(was.lastSkipped ? { lastSkipped: was.lastSkipped } : {}),
    ...(was.lastError ? { lastError: was.lastError } : {}),
  };
}

// --- what a run is told

/** A run's first message: the user's prompt, and what holds for every run. `tool`: AutomationReport as the run's agent knows it. */
export const automationPrompt = (a: Pick<Automation, "name" | "prompt">, tool: string): string =>
  `${a.prompt}

---
This is a run of the user's automation “${a.name}”, started by Superconductor. Nobody is watching:
- Decide what is yours to decide. Ask with your question tool only when you cannot go on without the user: the run then waits for them.
- Leave any changes in the worktree. Do not push and do not open a pull request: the user looks at the changes first, and asks for the pull request.
- When you are done, call ${tool} once: outcome "nothing" when there was nothing to do and nothing to tell (the run then archives itself), else "found", with a short summary of what you found or changed.`;

/** The standing rules in the run's instructions (superconductorInstructions), so they hold after a revision too. */
export const automationRules = (run: Pick<AutomationRun, "name">, tool: string): string =>
  `This feature is a run of the user's automation “${run.name}”. Leave changes in the worktree, and do not push or open a pull request until you are asked to. Whenever you have finished what a message asked for (the first one, or a revision), call ${tool} with the outcome and a short summary; not when you were asked to open the pull request.`;

// --- how a run stands

/** Whether a run's worktrees hold anything that would be lost; "unknown": git could not say, so it counts as if they did. */
export type RunChanges = "yes" | "no" | "unknown";

/** What core/automations.ts reads about a run, as it is now. */
export type RunFacts = {
  /** It has a central chat to talk to. */
  chat: boolean;
  /** Its worktree and chat are being made. */
  starting?: boolean;
  /** One of its chats is at work, has messages waiting, or stopped on the usage limit (it carries on once that resets). */
  working: boolean;
  /** What one of its chats asks the user. */
  asks?: string;
  /** Why its last turn failed. */
  error?: string;
  /** The user wrote in one of its chats themselves. */
  talked: boolean;
  /** A program of its Run tab is running. */
  program: boolean;
  changes: RunChanges;
};

/** What a chat asks the user, in a line: a question, a permission, repos to add or a site to open. */
export function runAsk(items: ChatItem[]): string | undefined {
  const open = openAsk(items);
  if (open) return describeAsk(open).short;
  const other = items.findLast((i) => (i.kind === "proposal" && !i.answer) || (i.kind === "site_ask" && !i.answered));
  return other?.kind === "proposal" ? `add ${other.repos.map((r) => r.name).join(", ")}?` : other?.kind === "site_ask" ? `may it open ${other.site}?` : undefined;
}

export type RunState = "working" | "asks" | "failed" | "changes" | "found" | "no-report" | "nothing";

export function runState(run: AutomationRun, f: RunFacts): RunState {
  if (f.starting) return "working";
  if (f.asks) return "asks";
  if (f.working) return "working";
  if (f.error || !f.chat) return "failed";
  if (f.changes !== "no") return "changes";
  return !run.report ? "no-report" : run.report.outcome;
}

/** Whether a run may archive itself: it reported nothing, nobody took it further, and it leaves nothing behind. On any doubt it waits for the user. */
export const archivesItself = (run: AutomationRun, f: RunFacts): boolean =>
  runState(run, f) === "nothing" && f.changes === "no" && !run.revisedAt && !run.approvedAt && !run.note && !f.talked && !f.program;

/** Whether a run waits for the user: it is in the inbox. An approved one only when its agent asks something. */
export function runWaits(run: AutomationRun, f: RunFacts): boolean {
  const state = runState(run, f);
  return state !== "working" && (run.approvedAt ? state === "asks" : !archivesItself(run, f));
}

export type RunAction = "approve" | "revise" | "discard" | "archive";
export const RUN_ACTIONS: RunAction[] = ["approve", "revise", "discard", "archive"];

/** Why an action cannot be taken on a run now, in a sentence; undefined when it can. */
export function refusal(action: RunAction, run: AutomationRun, f: RunFacts): string | undefined {
  const state = runState(run, f);
  if (state === "working") return "This run is still working.";
  if (run.approvedAt) return "This run was approved already: its pull request is on its way.";
  if (action === "discard") return undefined;
  if (state === "asks") return "This run asks you something: open it and answer first.";
  if (action === "approve") return f.changes === "yes" ? undefined : f.changes === "no" ? "This run has no changes to open a pull request for." : "This run's changes could not be read: open it and look first.";
  if (action === "revise") return f.chat ? undefined : "This run has no chat to send that to.";
  return f.changes === "no" ? undefined : "This run has changes: approve or discard it.";
}

// --- the inbox

/** A run as the overview gathers it. */
export type RunView = { featureId: string; hall: string; song: string; repo: string; run: AutomationRun; facts: RunFacts };

export type InboxRow =
  | {
      kind: "run";
      key: string;
      featureId: string;
      hall: string;
      song: string;
      repo: string;
      automation: string;
      startedAt: string;
      state: Exclude<RunState, "working">;
      changes: RunChanges;
      /** Its report's summary, else its question or its error. */
      text?: string;
      note?: string;
      can: RunAction[];
    }
  | { kind: "error"; key: string; automationId: string; automation: string; at: string; text: string }
  | { kind: "wish"; key: string; title: string; text?: string; featureId?: string; hall?: string; chatId?: string }
  | { kind: "audition"; key: string; repo: string; number: number; title: string }
  | { kind: "tuning"; key: string; repo: string; critical: number; high: number };

/** What the inbox reads; the types are the parts it needs of WishRun, AuditionRun and RepoTuning. */
export type InboxInput = {
  automations: Automation[];
  runs: RunView[];
  wishes: { key: string; title: string; stage: string; handedOff?: unknown; featureId?: string; askingChatId?: string; waitingFor?: string; note?: string; hall?: string }[];
  auditions: { id: string; repo: string; number: number; title: string; stage: string }[];
  tuning: { repo: string; muted?: unknown; alerts: { number: number; severity: string }[] }[];
  /** The alerts live tune-ups are on. */
  tuneUps: { repo: string; alerts: number[] }[];
};

/** What waits for the user, automation runs first. The sidebar's badge is its length. */
export function inboxRows(d: InboxInput): InboxRow[] {
  const runs = d.runs
    .filter((r) => runWaits(r.run, r.facts))
    .sort((a, b) => b.run.startedAt.localeCompare(a.run.startedAt))
    .map((r): InboxRow => {
      const state = runState(r.run, r.facts) as Exclude<RunState, "working">;
      const text = state === "asks" ? r.facts.asks : state === "failed" ? (r.facts.error ?? "It never got going.") : r.run.report?.summary;
      return {
        kind: "run",
        key: `run:${r.featureId}`,
        featureId: r.featureId,
        hall: r.hall,
        song: r.song,
        repo: r.repo,
        automation: r.run.name,
        startedAt: r.run.startedAt,
        state,
        changes: r.facts.changes,
        ...(text ? { text } : {}),
        ...(r.run.note ? { note: r.run.note } : {}),
        can: RUN_ACTIONS.filter((x) => !refusal(x, r.run, r.facts)),
      };
    });
  const errors = d.automations.flatMap((a): InboxRow[] => (a.lastError ? [{ kind: "error", key: `error:${a.id}`, automationId: a.id, automation: a.name, ...a.lastError }] : []));
  const wishes = d.wishes
    .filter((w) => w.stage === "needs-human" && !w.handedOff)
    .map((w): InboxRow => {
      const text = w.note ?? w.waitingFor;
      return {
        kind: "wish",
        key: `wish:${w.key}`,
        title: `${w.key} ${w.title}`,
        ...(text ? { text } : {}),
        ...(w.featureId ? { featureId: w.featureId } : {}),
        ...(w.hall ? { hall: w.hall } : {}),
        ...(w.askingChatId ? { chatId: w.askingChatId } : {}),
      };
    });
  const auditions = d.auditions.filter((a) => a.stage === "ready").map((a): InboxRow => ({ kind: "audition", key: `audition:${a.id}`, repo: a.repo, number: a.number, title: a.title }));
  const tuning = d.tuning.flatMap((t): InboxRow[] => {
    if (t.muted) return [];
    const taken = new Set(d.tuneUps.filter((x) => x.repo === t.repo).flatMap((x) => x.alerts));
    const left = t.alerts.filter((a) => !taken.has(a.number));
    const count = (s: string) => left.filter((a) => a.severity === s).length;
    const [critical, high] = [count("critical"), count("high")];
    return critical + high ? [{ kind: "tuning", key: `tuning:${t.repo}`, repo: t.repo, critical, high }] : [];
  });
  return [...runs, ...errors, ...wishes, ...auditions, ...tuning];
}

/** An automation as the list shows it. */
export type AutomationView = Automation & {
  /** Epoch ms; none while it is off. */
  nextRun?: number;
  /** Its runs that are not approved yet, newest first: they hold up the next one. */
  live: { featureId: string; hall: string; working: boolean }[];
  /** A run of it is being made now. */
  starting?: boolean;
};

export type AutomationsOverview = { automations: AutomationView[]; inbox: InboxRow[] };
