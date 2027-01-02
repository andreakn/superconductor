// Chats: one agent session per chat tab (Claude Code or GitHub Copilot).
// This engine owns the transcript, the queue, approvals and questions; the
// agent adapters in ./agents translate their SDKs. Electron-free.
import { auditionReadRefusal } from "./auditions.ts";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Agent, applyEvent, type Chat, closeOpen, type ChatCommand, type ChatEvent, type Effort, emptyView, eventTime, type LastingEvent, type McpSignIn, type Mode, type Model, type ModelChoice, type ModelOption, keepsOwnPast, agentShortName } from "../../shared/chat.ts";
import { addUsage, type TurnUsage } from "../../shared/linernotes.ts";
import { type Subagent, visibleSubagents } from "../../shared/subagents.ts";
import type { Feature, Result } from "../../shared/types.ts";
import type { SiteScope } from "../../shared/pageurls.ts";
import { type AgentHost, type AgentProvider, type AgentSession, chatCwd, type PermissionAnswer, type QuestionAnswer } from "./agents/types.ts";
import type { Handover } from "./handovers.ts";
import type { StateStore } from "./hallstores.ts";
import { log } from "./log.ts";
import type { HeldChat, Pause } from "./pause.ts";
import { PAUSE_RESUME_TEXT } from "../../shared/pause.ts";
import * as checkpoints from "./checkpoints.ts";
import { slug, transcriptMarkdown } from "./retire.ts";

/** Who sent a message to a chat: the user ("you"), or Superconductor (a cue: coordination, wishes, autopilot, PR and CI messages…). */
export type SentBy = "you" | "superconductor";
type Queued = { text: string; by: SentBy };

/**
 * What a hall's chats folder keeps in pending.json, so a quit loses none of it: each chat's queued messages, and the
 * hand-overs (core/handovers.ts) whose repo chat had not finished. Read back by restorePending on the next start.
 */
export type Pending = { queued: Record<string, Queued[]>; handovers: Handover[] };

/** The failed result a turn gets when Superconductor quits during it (quitAll). */
export const CUT_SHORT = "Turn cut short: Superconductor quit mid-turn.";

type Live = {
  session: AgentSession;
  running: boolean;
  /** When the running turn began (epoch ms), for a turn a quit cuts short. */
  startedAt?: number;
  /** When the agent last showed any sign of life (epoch ms): a turn began, or it streamed, used a tool, got a result, asked, ended. */
  lastEventAt?: number;
  /** Messages waiting for the turn to end, and who sent them. */
  queue: Queued[];
  draft?: { kind: "text" | "thinking"; text: string };
  /** Open approval and question cards, by event id. */
  permissions: Map<string, (a: PermissionAnswer) => void>;
  questions: Map<string, (a: QuestionAnswer) => void>;
  /** MCP servers this session says need signing in. */
  mcpAuth: McpSignIn[];
  /** Its turn is being stopped by a pause. */
  pausing?: boolean;
  /** The subagents this session started, by id (their own messages are not in the transcript). */
  subagents: Map<string, Subagent>;
  /** End the session when this turn is over (restartAfterTurn): its next message starts a fresh one. */
  endAfterTurn?: boolean;
};

/** How long a sign-in page is waited on before its button is offered again. */
const SIGN_IN_WAIT_MS = 5 * 60_000;
/** A turn that was paused and has not ended after this long has its session ended. */
const PAUSE_WAIT_MS = 15_000;

const DEFAULTS = { model: "default", effort: "high" as Effort };

/** What new chats start with, from the config: the main agent and the permission mode. */
/** `model`: what a new chat in a feature starts on, from the feature's agent profile (none: as the feature's last chat). */
export type ChatDefaults = { agent: Agent; mode: Mode; model?: (feature: Feature, agent: Agent, repo?: string) => ModelChoice | undefined };

export const agentOf = (chat: Chat): Agent => chat.agent ?? "claude";

/** One turn of a chat that has a checkpoint: `text` the first line of the message that started it (none: the state before the first one). */
export type TurnRow = { n: number; id: string; text?: string; at?: string };

/** The turns a transcript has checkpoints for, in order (the last of a number when one appears twice). */
export function turnsOf(events: ChatEvent[]): TurnRow[] {
  const byN = new Map<number, TurnRow>();
  let first: string | undefined;
  for (const e of events) {
    if (e.t === "user" && first === undefined) first = e.text;
    else if (e.t === "continued") first = undefined;
    else if (e.t === "checkpoint") {
      const line = first?.trim().split("\n")[0];
      byN.delete(e.n);
      byN.set(e.n, { n: e.n, id: e.id, ...(line ? { text: line.length > 120 ? `${line.slice(0, 119)}…` : line } : {}), ...(e.at ? { at: e.at } : {}) });
      first = undefined;
    }
  }
  return [...byN.values()];
}

/** What an approval card says. `once`: it offers no "Always allow". */
export type PermissionAsk = { tool: string; input: unknown; reason?: string; once?: boolean };

export class Chats {
  private store: StateStore;
  /** The folder holding a chat's transcript (each hall keeps its own chats). */
  private dirOf: (chatId: string) => string;
  /** The provider for an agent (Claude, Copilot, or a local LLM source); undefined: not available here. */
  private providerOf: (agent: Agent) => AgentProvider | undefined;
  private emit: (chatId: string, e: ChatEvent) => void;
  private live = new Map<string, Live>();

  private defaults: () => ChatDefaults;
  /**
   * Each chat's summary (state, usage), read from its transcript once and then kept up to date by record().
   * `size`: the transcript's bytes it covers; a transcript of another size was written to elsewhere (an import,
   * a hall move, a hand-written file) and is read again. `torn`: the transcript does not end in a newline.
   */
  private summaries = new Map<string, { s: ChatSummary; size: number; torn: boolean }>();
  /**
   * The most a feature's chats may still spend, in dollars, when one starts (a wish with a budget: what is left of
   * it); the agent stops its session there. None: no cap. Set by the app (index.ts), which knows the wishes.
   */
  budgetFor?: (featureId: string) => number | undefined;
  /** A chat's turn ended on the agent's usage limit (Chat.quotaStop is set): core/quotaresume.ts plans its resume. */
  onQuotaStop?: (chatId: string) => void;
  /** "Pause everything" (core/pause.ts): what may not reach an agent now waits there. Set by the app. */
  pause?: Pause;
  /** The folders holding chats/ when there is only one (a fixed dataDir): what restorePending reads by default. */
  private dataDirs: string[];
  /** Each chat's queue as pending.json last got it (JSON; none: no entry), so an unchanged queue is not written again. */
  private savedQueues = new Map<string, string>();
  /** The chats folders whose pending.json holds hand-overs (to clear them there when they finish). */
  private handoverDirs = new Set<string>();
  /** quitAll ran: pending.json is left as it is, for the next start. */
  private quitting = false;
  /** Each chat's checkpoints still being written (core/checkpoints.ts), one after another. */
  private snapping = new Map<string, Promise<void>>();

  constructor(
    store: StateStore,
    /** The folder whose chats/ holds the transcripts: one, or per chat (its hall's). */
    dataDir: string | ((chatId: string) => string),
    providers: Partial<Record<Agent, AgentProvider>> | ((agent: Agent) => AgentProvider | undefined),
    emit: (chatId: string, e: ChatEvent) => void,
    defaults: () => ChatDefaults = () => ({ agent: "claude", mode: "bypassPermissions" }),
  ) {
    this.defaults = defaults;
    this.store = store;
    this.dirOf = typeof dataDir === "function" ? (id) => join(dataDir(id), "chats") : () => join(dataDir, "chats");
    this.dataDirs = typeof dataDir === "function" ? [] : [dataDir];
    this.providerOf = typeof providers === "function" ? providers : (a) => providers[a];
    this.emit = emit;
  }

  /**
   * A new chat (in a repo's worktree, or the feature's central chat). Model
   * and effort come from the feature's agent profile, else from the feature's
   * latest chat with the same agent, else the agent's default; never from
   * another feature's chats (one feature on "critical" must not make the next
   * one, or a wish, run on Opus at max). The permission mode comes from the setting.
   */
  create(featureId: string, agent?: Agent, repo?: string, opts: { lessons?: boolean; coda?: boolean; audition?: boolean } = {}): Result<Chat> {
    const feature = this.store.get().features.find((f) => f.id === featureId);
    if (!feature) return { ok: false, error: "Unknown feature." };
    if (repo && !feature.repos.some((r) => r.name === repo)) return { ok: false, error: `No repo "${repo}" in this feature.` };
    const inWs = this.store.get().chats.filter((c) => c.featureId === featureId);
    const kind = agent ?? (inWs.length ? agentOf(inWs.at(-1)!) : this.defaults().agent);
    if (!this.providerOf(kind)) return { ok: false, error: `${kind} is not available.` };
    const last = inWs.filter((c) => agentOf(c) === kind).at(-1);
    const picked = this.defaults().model?.(feature, kind, repo);
    const chat: Chat = {
      id: randomUUID(),
      featureId,
      agent: kind,
      ...(repo ? { repo } : {}),
      ...(opts.lessons && repo ? { lessons: true as const } : {}),
      ...(opts.coda ? { coda: true as const } : {}),
      ...(opts.audition ? { audition: true as const } : {}),
      title: opts.lessons && repo ? `${repo} lessons` : opts.coda ? "Coda" : opts.audition ? "Audition" : repo ? repo : "New chat",
      model: picked?.model ?? last?.model ?? DEFAULTS.model,
      effort: picked?.effort ?? (picked ? DEFAULTS.effort : (last?.effort ?? DEFAULTS.effort)),
      // The permission mode always starts from the setting (model and effort follow the profile, or the feature's last chat).
      // A Coda run or an audition asks for everything and answers itself (see codaAnswer): it only reads.
      mode: opts.coda || opts.audition ? "default" : this.defaults().mode,
      createdAt: new Date().toISOString(),
    };
    this.store.update((s) => ({ ...s, chats: [...s.chats, chat] }));
    return { ok: true, value: chat };
  }

  /** Names a chat (a continued chat keeps the name it had). */
  rename(chatId: string, title: string): void {
    if (title.trim()) this.patch(chatId, { title: title.trim() });
  }

  /**
   * Puts an archived chat's conversation into a new chat, above a marker: the
   * user sees it all, and the agent (a new session) is pointed at the
   * transcript file in history/ by its instructions.
   */
  importHistory(chatId: string, events: LastingEvent[], from: { name: string; archivedAt: string; history?: string; how?: "fork"; turn?: number }): void {
    // Questions and permissions left open when it was archived are closed, so nothing looks answerable.
    const lines = closeOpen(events).map((e) => JSON.stringify(e)).join("\n");
    mkdirSync(this.dirOf(chatId), { recursive: true });
    if (lines) appendFileSync(this.file(chatId), `${lines}\n`);
    const marker = { ...(from.history ? { history: from.history } : {}), ...(from.how ? { how: from.how } : {}), ...(from.turn !== undefined ? { turn: from.turn } : {}) };
    this.record(chatId, { t: "continued", id: randomUUID(), from: from.name, archivedAt: from.archivedAt, ...marker, at: new Date().toISOString() });
    // A fork's agent is pointed at the history by the chat itself (an Encore's by its feature's continuedFrom).
    if (from.how && from.history) this.patch(chatId, { history: from.history });
  }

  /**
   * The worktrees a chat's turns are saved in: a repo chat's own, a central chat's every one. None for a chat whose
   * feature has no worktrees (a standalone chat), is archived, or that only reads (lessons, Coda, auditions).
   */
  worktreesOf(chatId: string): { name: string; path: string }[] {
    const chat = this.chat(chatId);
    const feature = chat && this.store.get().features.find((f) => f.id === chat.featureId);
    if (!chat || !feature || feature.archived || chat.lessons || chat.coda || chat.audition || feature.codaFor || feature.auditionFor) return [];
    return feature.repos.filter((r) => (!chat.repo || r.name === chat.repo) && existsSync(join(r.path, ".git"))).map((r) => ({ name: r.name, path: r.path }));
  }

  /**
   * Saves the chat's worktrees as turn `n`: its place in the transcript now, the commits a moment later (in the
   * background, one chat's after another's). A worktree that cannot be saved is logged and has no checkpoint then.
   */
  private checkpoint(chatId: string, n: number): void {
    const trees = this.worktreesOf(chatId);
    if (!trees.length) return;
    this.record(chatId, { t: "checkpoint", id: randomUUID(), n, at: new Date().toISOString() });
    const prev = this.snapping.get(chatId) ?? Promise.resolve();
    const next = prev.then(async () => {
      for (const t of trees) {
        await checkpoints.snapshot(t.path, chatId, n).catch((e) => log.warn("checkpoints", `chat ${chatId}: turn ${n} of ${t.name} not saved: ${e instanceof Error ? e.message : String(e)}`));
      }
    });
    this.snapping.set(chatId, next);
    void next.then(() => {
      if (this.snapping.get(chatId) === next) this.snapping.delete(chatId);
    });
  }

  /** Once the chat's checkpoints under way are written. */
  async settled(chatId: string): Promise<void> {
    await this.snapping.get(chatId);
  }

  /** The chat's turns that have checkpoints, with the repos each was saved in. */
  async turns(chatId: string): Promise<(TurnRow & { repos: string[] })[]> {
    await this.settled(chatId);
    const rows = turnsOf(this.readSaved(chatId).events);
    const saved = await Promise.all(this.worktreesOf(chatId).map(async (t) => ({ name: t.name, ns: new Set((await checkpoints.list(t.path, chatId).catch(() => [])).map((c) => c.n)) })));
    return rows.map((r) => ({ ...r, repos: saved.filter((x) => x.ns.has(r.n)).map((x) => x.name) }));
  }

  /** Cuts the chat's transcript after the event with this id (kept): the lines cut, or null when there is no such event. */
  truncateAfter(chatId: string, eventId: string): string | null {
    const file = this.file(chatId);
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      return null;
    }
    const lines = text.split("\n");
    const at = lines.findIndex((l) => {
      try {
        return Boolean(l) && (JSON.parse(l) as { id?: string }).id === eventId;
      } catch {
        return false;
      }
    });
    if (at < 0) return null;
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, `${lines.slice(0, at + 1).join("\n")}\n`);
    renameSync(tmp, file);
    this.summaries.delete(chatId);
    return lines.slice(at + 1).join("\n");
  }

  /** Where a rewind keeps the part of the transcript it cut, until it is undone or the chat goes on. */
  private rewoundFile(chatId: string): string {
    return `${this.file(chatId)}.rewound`;
  }

  /** The chat's saved events up to and with its checkpoint of turn `n` (the last one of that number); null without one. */
  eventsUpTo(chatId: string, n: number): { events: LastingEvent[]; at?: string } | null {
    const events = this.readSaved(chatId).events.filter((e): e is LastingEvent => !isLive(e));
    const i = events.findLastIndex((e) => e.t === "checkpoint" && e.n === n);
    return i < 0 ? null : { events: events.slice(0, i + 1), ...(eventTime(events[i]) ? { at: eventTime(events[i]) } : {}) };
  }

  /** The chat's saved events up to a moment (those without a time go with the one before them). */
  eventsUntil(chatId: string, at: string): LastingEvent[] {
    const events = this.readSaved(chatId).events.filter((e): e is LastingEvent => !isLive(e));
    const i = events.findIndex((e) => (eventTime(e) ?? "") > at);
    return i < 0 ? events : events.slice(0, i);
  }

  /**
   * Carries a feature's chats into its fork (Features.forkAt): the chat it was forked at up to turn `n`, the others
   * up to the same moment, each above a fork marker with its conversation in the fork's history/ for the agent (a new
   * session). Chats never used then, and repo chats whose repo did not come along, are left behind; the fork always
   * gets a central chat. Each carried chat keeps its checkpoints, so it can be rewound further back. Returns the
   * forked chat's id in the fork.
   */
  async importFork(from: Feature, chatId: string, n: number, to: Feature): Promise<Result<string>> {
    const cut = this.eventsUpTo(chatId, n);
    if (!cut) return { ok: false, error: `That chat has no checkpoint of turn ${n}.` };
    const at = cut.at ?? new Date().toISOString();
    const own = this.store.get().chats.filter((c) => c.featureId === from.id && !c.lessons && !c.coda && !c.audition && (!c.repo || to.repos.some((r) => r.name === c.repo)));
    const ordered = [...own.filter((c) => !c.repo), ...own.filter((c) => c.repo)];
    let forked: string | undefined;
    let central = false;
    for (const c of ordered) {
      const events = c.id === chatId ? cut.events : this.eventsUntil(c.id, at);
      if (!events.some((e) => e.t === "user")) continue;
      const made = this.create(to.id, agentOf(c), c.repo);
      const chat = made.ok ? made : this.create(to.id, undefined, c.repo); // that agent is not available here
      if (!chat.ok) continue;
      const id = chat.value.id;
      if (c.title && c.title !== "New chat" && c.title !== c.repo) this.rename(id, c.title);
      const history = join("history", `${slug(c.repo ? `${c.repo}-${c.title}` : c.title)}${c.id === chatId ? `-turn-${n}` : ""}.md`);
      mkdirSync(join(to.folder, "history"), { recursive: true });
      writeFileSync(join(to.folder, history), transcriptMarkdown(c, events));
      this.importHistory(id, events, { name: from.name, archivedAt: at, history, how: "fork", ...(c.id === chatId ? { turn: n } : {}) });
      const ns = events.flatMap((e) => (e.t === "checkpoint" ? [e.n] : []));
      for (const r of to.repos.filter((r) => !c.repo || r.name === c.repo)) await checkpoints.copy(r.path, c.id, id, ns).catch((e) => log.warn("checkpoints", `fork: turns of ${r.name} not carried: ${String(e)}`));
      if (c.id === chatId) forked = id;
      if (!c.repo) central = true;
    }
    if (!central) this.create(to.id);
    return forked ? { ok: true, value: forked } : { ok: false, error: "That chat could not be carried into the fork." };
  }

  /**
   * Rewinds a chat to turn `n`: its worktrees go back to that turn's checkpoint (the branch to where it was, the files
   * as they were), its transcript is cut after that turn, later checkpoints go, and its next message starts a new
   * agent session that is pointed at the conversation so far (history/). Refused while any chat in the feature is at
   * work, and when commits made since are already pushed.
   */
  async rewind(chatId: string, n: number): Promise<Result<{ restored: string[]; history: string }>> {
    const chat = this.chat(chatId);
    const feature = chat && this.store.get().features.find((f) => f.id === chat.featureId);
    if (!chat || !feature) return { ok: false, error: "Unknown chat." };
    if (feature.archived) return { ok: false, error: "This feature is archived." };
    const busy = this.busyIds().filter((b) => this.chat(b.chatId)?.featureId === feature.id);
    // A turn waiting on an answer is still running.
    if (busy.length) return { ok: false, error: `Agents are working in this feature (${busy.map((b) => this.chat(b.chatId)?.title ?? b.chatId).join(", ")}): stop them, or wait for their turns to end, before rewinding.` };
    await this.settled(chatId);
    const kept = this.eventsUpTo(chatId, n);
    if (!kept) return { ok: false, error: `This chat has no checkpoint of turn ${n}.` };
    const trees = this.worktreesOf(chatId);
    const snaps = (await Promise.all(trees.map(async (t) => ({ ...t, cp: await checkpoints.find(t.path, chatId, n).catch(() => undefined) })))).filter((t) => t.cp);
    if (!snaps.length) return { ok: false, error: `Turn ${n} was not saved in any of this chat's worktrees.` };
    const refusals = (await Promise.all(snaps.map(async (t) => checkpoints.refusal(t.path, t.cp!.sha).then((why) => (why ? `${t.name}: ${why}` : null))))).filter(Boolean);
    if (refusals.length) return { ok: false, error: `Not rewound. ${refusals.join(" ")}` };
    // Kept first, so it can be undone until the chat's next message (undoRewind): each worktree as it is now, the later turns parked.
    const kept1 = new Set(snaps.map((t) => t.path));
    const parked: string[] = [];
    for (const t of trees) {
      try {
        if (kept1.has(t.path)) await checkpoints.keepForUndo(t.path, chatId, n);
        else await checkpoints.park(t.path, chatId, n);
        parked.push(t.path);
      } catch (e) {
        for (const p of parked) await checkpoints.unpark(p, chatId).catch((x) => log.warn("checkpoints", `chat ${chatId}: parked turns not put back: ${String(x)}`));
        return { ok: false, error: `Not rewound: ${t.name} as it is now could not be saved first (${e instanceof Error ? e.message : String(e)}).` };
      }
    }
    const restored: string[] = [];
    for (const t of snaps) {
      try {
        await checkpoints.restore(t.path, t.cp!.sha);
        restored.push(t.name);
      } catch (e) {
        const done = restored.length ? ` (${restored.join(", ")} already went back)` : "";
        return { ok: false, error: `Could not rewind ${t.name}${done}: ${e instanceof Error ? e.message : String(e)}` };
      }
    }
    // The session goes, and its id: the next message starts a fresh one (for Claude and Copilot alike). Undo brings it back.
    this.stop(chatId);
    const keptId = kept.events.at(-1)!.id;
    const cut = this.truncateAfter(chatId, keptId);
    writeFileSync(this.rewoundFile(chatId), cut ?? "");
    const history = join("history", `${slug(chat.repo ? `${chat.repo}-${chat.title}` : chat.title)}-turn-${n}.md`);
    mkdirSync(join(feature.folder, "history"), { recursive: true });
    writeFileSync(join(feature.folder, history), transcriptMarkdown(chat, kept.events));
    const rewound: NonNullable<Chat["rewound"]> = { turn: n, at: new Date().toISOString(), repos: restored, keptId, ...(chat.sessionId ? { sessionId: chat.sessionId } : {}), ...(chat.history ? { history: chat.history } : {}) };
    this.store.update((s) => ({ ...s, chats: s.chats.map((c) => (c.id === chatId ? { ...withoutSession(c), history, rewound } : c)) }));
    const at = new Date().toISOString();
    this.record(chatId, { t: "continued", id: randomUUID(), from: feature.name, archivedAt: at, history, how: "rewind", turn: n, at });
    this.emit(chatId, { t: "status", running: false, queued: [] });
    return { ok: true, value: { restored, history } };
  }

  /**
   * Undoes the chat's last rewind, until its next message: the worktrees that went back are as they were just before it
   * (the branch, the files, the untracked ones), its later turns are saved again, the transcript is whole again, and the
   * next message resumes the session it had. Refused while any chat in the feature is at work, and when a worktree changed
   * since the rewind (undoing would lose that).
   */
  async undoRewind(chatId: string): Promise<Result<{ restored: string[] }>> {
    const chat = this.chat(chatId);
    const feature = chat && this.store.get().features.find((f) => f.id === chat.featureId);
    if (!chat || !feature) return { ok: false, error: "Unknown chat." };
    const rw = chat.rewound;
    if (!rw) return { ok: false, error: "This chat has no rewind to undo: it went on since, or was never rewound." };
    if (feature.archived) return { ok: false, error: "This feature is archived." };
    const busy = this.busyIds().filter((b) => this.chat(b.chatId)?.featureId === feature.id);
    if (busy.length) return { ok: false, error: `Agents are working in this feature (${busy.map((b) => this.chat(b.chatId)?.title ?? b.chatId).join(", ")}): stop them, or wait for their turns to end, before undoing the rewind.` };
    const file = this.rewoundFile(chatId);
    if (!existsSync(file)) return { ok: false, error: "The conversation the rewind cut is no longer kept." };
    const trees = this.worktreesOf(chatId);
    const back = trees.filter((t) => rw.repos.includes(t.name));
    const lost = rw.repos.filter((name) => !back.some((t) => t.name === name));
    if (lost.length) return { ok: false, error: `Not undone: ${lost.join(", ")} ${lost.length === 1 ? "is" : "are"} no longer in this feature.` };
    const refusals = (await Promise.all(back.map(async (t) => checkpoints.undoRefusal(t.path, chatId, rw.turn).then((why) => (why ? `${t.name}: ${why}` : null))))).filter(Boolean);
    if (refusals.length) return { ok: false, error: `Not undone. ${refusals.join(" ")}` };
    const restored: string[] = [];
    for (const t of back) {
      try {
        await checkpoints.undoRewind(t.path, chatId);
        restored.push(t.name);
      } catch (e) {
        const done = restored.length ? ` (${restored.join(", ")} already came back)` : "";
        return { ok: false, error: `Could not undo the rewind in ${t.name}${done}: ${e instanceof Error ? e.message : String(e)}` };
      }
    }
    for (const t of trees.filter((x) => !rw.repos.includes(x.name))) await checkpoints.unpark(t.path, chatId).catch((e) => log.warn("checkpoints", `chat ${chatId}: parked turns of ${t.name} not put back: ${String(e)}`));
    // The transcript as it was: the rewind's marker goes, the cut part comes back.
    this.stop(chatId);
    this.truncateAfter(chatId, rw.keptId);
    appendFileSync(this.file(chatId), readFileSync(file, "utf8"));
    rmSync(file, { force: true });
    this.summaries.delete(chatId);
    if (chat.history && chat.history !== rw.history) rmSync(join(feature.folder, chat.history), { force: true });
    this.store.update((s) => ({
      ...s,
      chats: s.chats.map((c) => {
        if (c.id !== chatId) return c;
        const { rewound: _r, history: _h, ...rest } = withoutSession(c);
        return { ...rest, ...(rw.sessionId ? { sessionId: rw.sessionId } : {}), ...(rw.history ? { history: rw.history } : {}) };
      }),
    }));
    this.emit(chatId, { t: "status", running: false, queued: [] });
    return { ok: true, value: { restored } };
  }

  /** The chat went on after a rewind (a message was sent): the rewind can no longer be undone, and what it kept for that goes. */
  private forgetRewind(chatId: string): void {
    const chat = this.chat(chatId);
    if (!chat?.rewound) return;
    this.store.update((s) => ({ ...s, chats: s.chats.map((c) => (c.id === chatId ? (({ rewound: _r, ...rest }) => rest)(c) : c)) }));
    rmSync(this.rewoundFile(chatId), { force: true });
    for (const t of this.worktreesOf(chatId)) void checkpoints.dropUndo(t.path, chatId).catch((e) => log.warn("checkpoints", `chat ${chatId}: the rewind's undo in ${t.name} not dropped: ${String(e)}`));
  }

  /** Shows the agent's repo suggestions as a card in the chat. */
  /**
   * Carries a chat the usage limit stopped on with another agent (Claude ⇄ Copilot…): the same chat, worktree and
   * transcript, a new session of `agent` pointed at the conversation so far (history/), on that agent's default model,
   * told to carry on. Its turns count under the new agent's models from then on. Only by the user's hand: nothing
   * switches a chat by itself (a wish's roles stay as chosen). Refused while the chat works.
   */
  continueWith(chatId: string, agent: Agent): Result<{ history: string }> {
    const chat = this.chat(chatId);
    const feature = chat && this.store.get().features.find((f) => f.id === chat.featureId);
    if (!chat || !feature) return { ok: false, error: "Unknown chat." };
    if (feature.archived) return { ok: false, error: "This feature is archived." };
    if (chat.coda || chat.audition || chat.lessons) return { ok: false, error: "This chat keeps its agent." };
    const from = agentOf(chat);
    if (from === agent) return { ok: false, error: `This chat already runs on ${agentShortName(agent)}.` };
    if (!this.providerOf(agent)) return { ok: false, error: `${agentShortName(agent)} is not available.` };
    const live = this.live.get(chatId);
    if (live?.running) return { ok: false, error: "The chat is working: stop it, or wait for its turn to end, first." };
    const events = this.readSaved(chatId).events.filter((e): e is LastingEvent => !isLive(e));
    const at = new Date().toISOString();
    const history = join("history", `${slug(chat.repo ? `${chat.repo}-${chat.title}` : chat.title)}-${slug(agentShortName(from))}-${at.slice(0, 16).replace(/[:T]/g, "-")}.md`);
    mkdirSync(join(feature.folder, "history"), { recursive: true });
    writeFileSync(join(feature.folder, history), transcriptMarkdown(chat, events));
    this.stop(chatId);
    const picked = this.defaults().model?.(feature, agent, chat.repo);
    this.store.update((s) => ({
      ...s,
      chats: s.chats.map((c) => {
        if (c.id !== chatId) return c;
        const { rewound: _r, quotaStop: _q, ...rest } = withoutSession(c);
        return { ...rest, agent, history, model: picked?.model ?? DEFAULTS.model, effort: picked?.effort ?? DEFAULTS.effort };
      }),
    }));
    this.record(chatId, { t: "continued", id: randomUUID(), from: feature.name, archivedAt: at, history, how: "switch", agent: from, at });
    this.emit(chatId, { t: "status", running: false, queued: [] });
    return this.send(chatId, continueText(agentShortName(from), history), "you").ok ? { ok: true, value: { history } } : { ok: false, error: "Switched, but the message to carry on could not be sent: send one yourself." };
  }

  /**
   * A cue for a chat that is working now (running, not waiting on the user): into its running turn where the agent
   * takes a message mid-turn, else queued for right after it. An idle, waiting or paused chat gets nothing (false):
   * a cue never starts a turn of its own.
   */
  cue(chatId: string, text: string): boolean {
    const chat = this.chat(chatId);
    const live = this.live.get(chatId);
    if (!chat || !live?.running || live.questions.size || this.pause?.holds(chat.featureId)) return false;
    if (this.state(chatId).waiting) return false;
    if (live.session.steer) {
      this.record(chatId, { t: "user", id: randomUUID(), text, at: new Date().toISOString(), by: "superconductor" });
      live.session.steer(text);
    } else live.queue.push({ text, by: "superconductor" });
    this.status(chatId, live);
    return true;
  }

  propose(chatId: string, repos: { name: string; reason: string }[]): string {
    const id = randomUUID();
    this.record(chatId, { t: "proposal", id, repos });
    return id;
  }

  /** The proposal card's answer; null if it is unknown or already answered. */
  openProposal(chatId: string, id: string): { name: string; reason: string }[] | null {
    const view = this.events(chatId).reduce(applyEvent, emptyView());
    const p = view.items.find((i) => i.kind === "proposal" && i.id === id);
    return p && p.kind === "proposal" && !p.answer ? p.repos : null;
  }

  settleProposal(chatId: string, id: string, answer: { added: string[]; declined: string[]; failed?: string[] }): void {
    this.record(chatId, { t: "proposal_answer", id, ...answer });
    this.answered(chatId);
  }

  /**
   * Shows the agent's wish to open an external site as a card in the chat; an ask for the same site still open in
   * this chat is reused (a repeated Screenshot makes no second card). Returns the card's id.
   */
  askSite(chatId: string, site: string, url: string): string {
    const view = this.events(chatId).reduce(applyEvent, emptyView());
    const open = view.items.find((i) => i.kind === "site_ask" && i.site === site && !i.answered);
    if (open) return open.id;
    const id = randomUUID();
    this.record(chatId, { t: "site_ask", id, site, url });
    return id;
  }

  /** A site ask's site, while it is open; null if it is unknown or already answered. */
  openSiteAsk(chatId: string, id: string): { site: string; url: string } | null {
    const view = this.events(chatId).reduce(applyEvent, emptyView());
    const a = view.items.find((i) => i.kind === "site_ask" && i.id === id);
    return a && a.kind === "site_ask" && !a.answered ? { site: a.site, url: a.url } : null;
  }

  settleSiteAsk(chatId: string, id: string, scope: SiteScope | null): void {
    this.record(chatId, { t: "site_answer", id, scope });
    this.answered(chatId);
  }

  mainAgent(): Agent {
    return this.defaults().agent;
  }

  /** The feature's most recent chat for a repo (or its central chat, without one). */
  latest(featureId: string, repo?: string): Chat | undefined {
    return this.store
      .get()
      .chats.filter((c) => c.featureId === featureId && !c.lessons && (c.repo ?? undefined) === (repo ?? undefined))
      .at(-1);
  }

  /** How many chats are at work: a turn running (waiting on an answer counts) or messages queued. */
  working(): number {
    return this.busyIds().length;
  }

  /** The chats at work, and those idle but with a subagent still running (stopping the session would stop it): `queued` as in workingIds. */
  busyIds(): { chatId: string; queued: boolean }[] {
    const working = this.workingIds();
    const seen = new Set(working.map((w) => w.chatId));
    const idle = [...this.live.entries()].filter(([id, l]) => !seen.has(id) && [...l.subagents.values()].some((s) => s.status === "running"));
    return [...working, ...idle.map(([chatId]) => ({ chatId, queued: false }))];
  }

  /** A chat's subagents that are running or ended lately (see visibleSubagents), as the Agents overview shows them. */
  subagentsOf(chatId: string, now = Date.now()): Subagent[] {
    return visibleSubagents([...(this.live.get(chatId)?.subagents.values() ?? [])], now);
  }

  /** Stops one subagent of a chat's session. */
  async stopSubagent(chatId: string, id: string): Promise<void> {
    await this.live.get(chatId)?.session.stopSubagent?.(id);
  }

  /** The chats at work (as `working` counts them); `queued`: no turn running, only messages waiting. */
  workingIds(): { chatId: string; queued: boolean }[] {
    return [...this.live.entries()].filter(([, l]) => l.running || l.queue.length > 0).map(([chatId, l]) => ({ chatId, queued: !l.running }));
  }

  /**
   * What a chat is doing, from its transcript's summary and live state. `quota`: its last turn ended on the usage limit, and it waits for the limit to
   * reset (Chat.quotaStop), or for the user to resume it (`held`: core/pause.ts). `lastEventAt`: when its live session last showed any sign of life (epoch ms; none: no live session).
   */
  state(chatId: string): { running: boolean; waiting: boolean; lastText?: string; lastEventAt?: number; turns: number; quota?: boolean; held?: boolean } {
    const held = this.pause?.has(chatId);
    const s = this.summary(chatId).s;
    const live = this.live.get(chatId);
    return {
      running: live ? live.running : s.running,
      waiting: s.openAsks.size > 0,
      lastText: s.lastText,
      turns: s.turns,
      ...(live?.lastEventAt !== undefined ? { lastEventAt: live.lastEventAt } : {}),
      // Stopped by a pause it waits as it does for the limit: it is not done, and is not to be nudged.
      ...(this.chat(chatId)?.quotaStop || held ? { quota: true } : {}),
      ...(held ? { held: true } : {}),
    };
  }

  /** The agent turns a chat's replies took, all told (Claude's own count; 1 for a reply whose agent reports none). */
  agentTurnsOf(chatId: string): number {
    return this.summary(chatId).s.agentTurns;
  }

  models(agent: Agent): Promise<ModelOption[]> {
    return this.providerOf(agent)?.models() ?? Promise.resolve([]);
  }

  /** The slash commands the chat's agent offers where it works (none for agents that cannot list them). */
  async commands(chatId: string): Promise<ChatCommand[]> {
    const s = this.store.get();
    const chat = s.chats.find((c) => c.id === chatId);
    const feature = chat && s.features.find((f) => f.id === chat.featureId);
    const provider = chat && this.providerOf(agentOf(chat));
    if (!chat || !feature || !provider?.commands) return [];
    return provider.commands(chatCwd(chat, feature)).catch(() => []);
  }

  /** The saved transcript plus the live state, for (re)opening a chat. */
  events(chatId: string): ChatEvent[] {
    const saved = this.readSaved(chatId).events;
    const live = this.live.get(chatId);
    if (live) {
      saved.push({ t: "status", running: live.running, queued: live.queue.map((q) => q.text) });
      if (live.draft) saved.push({ t: "draft", ...live.draft });
      if (live.mcpAuth.length) saved.push({ t: "mcp_auth", servers: live.mcpAuth });
    }
    return saved;
  }

  /**
   * `by`: "you" from the user's own paths (the composer, the remote page, a note to the feature); anything else is a cue.
   * While everything is paused a cue waits; the user writing in a feature resumes it (not what is sent `again` after a restart).
   */
  send(chatId: string, text: string, by: SentBy = "superconductor", again = false): Result<void> {
    const chat = this.chat(chatId);
    if (!chat) return { ok: false, error: "Unknown chat." };
    if (!text.trim()) return { ok: true, value: undefined };
    if (this.pause?.holds(chat.featureId)) {
      if (by !== "you" || again) {
        this.pause.hold(chatId, chat.featureId, { text, by });
        return { ok: true, value: undefined };
      }
      // First this message, then what waited in the chat.
      this.writing = { chatId, text };
      try {
        this.pause.resume(chat.featureId, chatId);
      } finally {
        if (this.writing) {
          this.writing = undefined;
          this.send(chatId, text, by);
        }
      }
      return { ok: true, value: undefined };
    }
    let live = this.live.get(chatId);
    if (!live) {
      const started = this.start(chat);
      if (!started.ok) return started;
      live = started.value;
    }
    const [questionId, answer] = [...live.questions][0] ?? [];
    if (questionId && answer) {
      // Replying in the chat while the agent asks something answers it in words.
      this.record(chatId, { t: "user", id: randomUUID(), text, at: new Date().toISOString(), by });
      this.settleQuestion(chatId, live, questionId, null);
      answer({ repliedInChat: text });
    } else if (live.running) {
      live.queue.push({ text, by });
      this.status(chatId, live);
    } else {
      this.deliver(chat, live, text, by);
    }
    return { ok: true, value: undefined };
  }

  /** Shown in the chat as the user's message, but never sent to the agent (an answer posted on a wish's issue, which the agent reads there). */
  note(chatId: string, text: string): Result<void> {
    if (!this.chat(chatId)) return { ok: false, error: "Unknown chat." };
    if (!text.trim()) return { ok: true, value: undefined };
    this.record(chatId, { t: "user", id: randomUUID(), text, at: new Date().toISOString(), by: "you" });
    return { ok: true, value: undefined };
  }

  /**
   * Drops one queued message without touching the running turn or the rest of the queue.
   * The text must still sit at that index: the queue may have moved on (a turn ended)
   * before the click arrived. Nothing is recorded, as the message was never sent.
   */
  cancelQueued(chatId: string, index: number, text: string): void {
    const live = this.live.get(chatId);
    if (!live || live.queue[index]?.text !== text) return;
    live.queue.splice(index, 1);
    this.status(chatId, live);
  }

  /**
   * Sends one queued message into the running turn now instead of after it
   * (steering): the agent reads it at its next step. An agent that cannot take
   * a message mid-turn has its turn stopped, and the message goes next.
   */
  steerQueued(chatId: string, index: number, text: string): void {
    const live = this.live.get(chatId);
    if (!live || live.queue[index]?.text !== text) return;
    const [{ by }] = live.queue.splice(index, 1);
    if (!live.running || !live.session.steer) {
      live.queue.unshift({ text, by });
      this.status(chatId, live);
      if (live.running) void live.session.interrupt().catch(() => {});
      return;
    }
    this.record(chatId, { t: "user", id: randomUUID(), text, at: new Date().toISOString(), by });
    this.status(chatId, live);
    live.session.steer(text);
  }

  /** Stops the current turn and drops queued messages. The session stays usable. */
  async interrupt(chatId: string): Promise<void> {
    const live = this.live.get(chatId);
    if (!live) return;
    live.queue = [];
    this.denyAll(chatId, live);
    this.status(chatId, live);
    await live.session.interrupt().catch(() => {});
  }

  // ---- Everything paused (core/pause.ts) ----

  /**
   * Stops the turns in the features that are held. One that waits for the user's answer uses nothing and is left as it
   * is; a session whose subagents work on behind it is ended, or their news would start a turn.
   */
  stopTurns(): void {
    const { pause } = this;
    if (!pause) return;
    for (const [chatId, live] of [...this.live]) {
      const featureId = this.chat(chatId)?.featureId;
      if (!featureId || !pause.holds(featureId)) continue;
      if (live.running) {
        if (this.state(chatId).waiting) continue;
        this.pauseTurn(chatId, featureId, live);
      } else if ([...live.subagents.values()].some((s) => s.status === "running")) {
        pause.cut(chatId, featureId, live.queue.splice(0));
        this.stop(chatId);
        this.emit(chatId, { t: "status", running: false, queued: [] });
      }
    }
  }
  private pauseTurn(chatId: string, featureId: string, live: Live): void {
    this.pause?.cut(chatId, featureId, live.queue.splice(0));
    live.pausing = true;
    // The session goes with the turn: a command or subagent still at work behind it would start one with its news.
    live.endAfterTurn = true;
    this.status(chatId, live);
    void live.session.interrupt().catch(() => {});
    setTimeout(() => {
      // The agent did not end it when asked to.
      if (this.live.get(chatId) !== live || !live.running) return;
      this.record(chatId, { t: "result", id: randomUUID(), ok: false, paused: true, durationMs: live.startedAt ? Date.now() - live.startedAt : 0, turns: 0, at: new Date().toISOString() });
      this.endAndResend(chatId, live);
    }, PAUSE_WAIT_MS).unref?.();
  }
  /** The message the user resumes a feature with: sent in place of "carry on" in its chat. */
  private writing?: { chatId: string; text: string };
  /** A chat goes on after a pause: told to (or with what the user writes), then what waited for it. */
  carryOn(chatId: string, held: HeldChat, writing: boolean): void {
    const chat = this.chat(chatId);
    if (!chat) return;
    const all: Queued[] = [];
    if (writing && this.writing) {
      all.push({ text: this.writing.text, by: "you" });
      this.writing = undefined;
    } else if (held.cut) {
      // Stopped before its session had begun: nothing remembers what it was asked.
      const asked = chat.sessionId ? undefined : this.readSaved(chatId).events.findLast((e) => e.t === "user");
      all.push({ text: asked?.t === "user" ? asked.text : PAUSE_RESUME_TEXT, by: "superconductor" });
    }
    all.push(...held.queued);
    for (const [i, q] of all.entries()) {
      const r = this.send(chatId, q.text, q.by);
      if (r.ok) continue;
      this.keepUndelivered(chatId, all.slice(i), `it could not be resumed after the pause (${r.error.replace(/\.$/, "")}).`);
      break;
    }
  }
  /** The user answered a chat: its feature is what they want to go on. */
  private answered(chatId: string): void {
    const featureId = this.chat(chatId)?.featureId;
    if (featureId && this.pause?.holds(featureId)) this.pause.resume(featureId);
  }

  /**
   * One of Superconductor's own tools asks the user before it acts (Push, CreatePr), whatever the chat's permission
   * mode. "deny" without a running session, and in a chat nobody answers (a Coda run, an audition).
   */
  askPermission(chatId: string, ask: PermissionAsk, signal?: AbortSignal): Promise<PermissionAnswer> {
    const live = this.live.get(chatId);
    const c = this.chat(chatId);
    if (!live || !c || c.coda || c.audition || signal?.aborted) return Promise.resolve("deny");
    return this.permissionCard(chatId, live, ask, signal);
  }

  /** Shows an approval card; resolves when the user answers, "deny" if the call is aborted or the session ends. */
  private permissionCard(chatId: string, live: Live, ask: PermissionAsk, signal?: AbortSignal): Promise<PermissionAnswer> {
    const id = randomUUID();
    return new Promise((resolve) => {
      live.permissions.set(id, resolve);
      this.record(chatId, { t: "permission", id, ...ask });
      signal?.addEventListener("abort", () => {
        if (live.permissions.delete(id)) {
          this.record(chatId, { t: "permission_answer", id, allowed: false });
          resolve("deny");
        }
      });
    });
  }

  answerPermission(chatId: string, id: string, answer: PermissionAnswer): void {
    const live = this.live.get(chatId);
    const resolve = live?.permissions.get(id);
    if (!live || !resolve) return;
    live.permissions.delete(id);
    this.record(chatId, { t: "permission_answer", id, allowed: answer !== "deny" });
    this.answered(chatId);
    resolve(answer);
  }

  answerQuestion(chatId: string, id: string, answers: Record<string, string> | null): void {
    const live = this.live.get(chatId);
    const resolve = live?.questions.get(id);
    if (!live || !resolve) return;
    this.settleQuestion(chatId, live, id, answers);
    this.answered(chatId);
    resolve(answers);
  }

  /**
   * Starts the agent's sign-in to one of its MCP servers and returns the page
   * to open. The agent finishes it (its own OAuth callback, its own token
   * store); until it reports the server signed in, the chat shows it waiting.
   */
  async mcpSignIn(chatId: string, server: string): Promise<Result<{ url?: string }>> {
    const live = this.live.get(chatId);
    if (!live?.session.mcpSignIn) return { ok: false, error: "This chat cannot sign in to MCP servers (no running Claude session)." };
    try {
      const { url, reconnect } = await live.session.mcpSignIn(server);
      this.setMcpAuth(chatId, live, live.mcpAuth.map((s) => (s.name === server ? { name: server, waiting: true } : s)));
      this.watchSignIn(chatId, live, server, reconnect);
      return { ok: true, value: url ? { url } : {} };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  /** Asks the session until the server is signed in (reconnecting it first when the agent cannot see that itself). */
  private watchSignIn(chatId: string, live: Live, server: string, reconnect: boolean): void {
    const until = Date.now() + SIGN_IN_WAIT_MS;
    const tick = async () => {
      if (this.live.get(chatId) !== live || !live.mcpAuth.some((s) => s.name === server && s.waiting)) return;
      if (Date.now() > until) {
        this.setMcpAuth(chatId, live, live.mcpAuth.map((s) => (s.name === server ? { name: server } : s)));
        return;
      }
      if (reconnect) await live.session.mcpReconnect?.(server).catch(() => {});
      const still = await live.session.mcpNeedsAuth?.().catch(() => undefined);
      if (still && !still.includes(server)) {
        this.setMcpAuth(chatId, live, live.mcpAuth.filter((s) => s.name !== server));
        this.signedInElsewhere(chatId, server);
        return;
      }
      setTimeout(() => void tick(), reconnect ? 5000 : 2000);
    };
    setTimeout(() => void tick(), 2000);
  }

  /** Other running sessions that wait on the same server reconnect it: the agent's token store is shared. */
  private signedInElsewhere(except: string, server: string): void {
    for (const [chatId, live] of this.live) {
      if (chatId === except || !live.mcpAuth.some((s) => s.name === server)) continue;
      void live.session
        .mcpReconnect?.(server)
        .then(() => live.session.mcpNeedsAuth?.())
        .then((still) => {
          if (still && !still.includes(server) && this.live.get(chatId) === live) this.setMcpAuth(chatId, live, live.mcpAuth.filter((s) => s.name !== server));
        })
        .catch(() => {});
    }
  }

  private setMcpAuth(chatId: string, live: Live, servers: McpSignIn[]): void {
    live.mcpAuth = servers;
    this.emit(chatId, { t: "mcp_auth", servers });
  }

  async configure(chatId: string, patch: { model?: Model; effort?: Effort; mode?: Mode }): Promise<void> {
    const c = this.chat(chatId);
    if (!c) return;
    // A read-only run (an audition, a Coda run) keeps asking: in bypass mode nothing would stop it writing.
    if ((c.audition || c.coda) && patch.mode) {
      const { mode: _kept, ...rest } = patch;
      patch = rest;
    }
    this.patch(chatId, patch);
    await this.live
      .get(chatId)
      ?.session.configure(patch)
      .catch(() => {});
  }

  /** Closes the tab: ends its session and forgets the transcript. */
  remove(chatId: string): void {
    this.stop(chatId);
    // Its turn checkpoints go with it.
    for (const t of this.worktreesOf(chatId)) void checkpoints.drop(t.path, chatId).catch(() => {});
    this.store.update((s) => ({ ...s, chats: s.chats.filter((c) => c.id !== chatId) }));
    this.summaries.delete(chatId);
    rmSync(this.file(chatId), { force: true });
  }

  /** Ends every session in a feature (it is being archived). Transcripts stay. */
  stopFeature(featureId: string): void {
    for (const c of this.store.get().chats) if (c.featureId === featureId) this.stop(c.id);
  }

  /**
   * Ends a feature's sessions and forgets their ids, so each chat's next message starts a new session instead
   * of resuming one (the feature's folder moved to another hall, and a session is bound to the folder it ran
   * in). Transcripts stay.
   */
  forgetSessions(featureId: string): void {
    this.stopFeature(featureId);
    this.store.update((s) => ({ ...s, chats: s.chats.map((c) => (c.featureId === featureId && c.sessionId ? withoutSession(c) : c)) }));
  }

  /** Ends a feature's sessions and forgets its chats, transcripts included (archived or deleted). */
  forgetFeature(featureId: string): void {
    const ids = this.store.get().chats.filter((c) => c.featureId === featureId).map((c) => c.id);
    for (const id of ids) this.stop(id);
    this.store.update((s) => ({ ...s, chats: s.chats.filter((c) => c.featureId !== featureId) }));
    for (const id of ids) {
      this.summaries.delete(id);
      rmSync(this.file(id), { force: true });
    }
  }

  stopAll(): void {
    for (const id of [...this.live.keys()]) this.stop(id);
  }

  /**
   * Superconductor is quitting: every session ends. A turn under way gets a failed result saying it was cut short
   * (else the transcript would end mid-turn, with nothing to say why); queued messages and open hand-overs stay in
   * pending.json for restorePending. Nothing is written to pending.json after this.
   */
  quitAll(): void {
    const now = Date.now();
    const running = [...this.live].filter(([, l]) => l.running).map(([id, l]) => ({ id, paused: l.pausing, durationMs: l.startedAt ? now - l.startedAt : 0 }));
    for (const id of this.live.keys()) this.saveQueue(id);
    this.quitting = true;
    for (const id of [...this.live.keys()]) this.stop(id);
    for (const r of running) this.record(r.id, { t: "result", id: randomUUID(), ok: false, durationMs: r.durationMs, turns: 0, ...(r.paused ? { paused: true as const } : { error: CUT_SHORT }), at: new Date().toISOString() });
  }

  /**
   * On start: what pending.json kept from the last quit. Each chat's queued messages are sent again in order (the
   * first resumes its session, the rest queue behind it, as after the turn); a chat that can no longer take them
   * keeps them as undelivered, with why. Returns the chats sent to and the hand-overs that were open, for
   * core/handovers.ts. `dataDirs`: the folders holding chats/ (every hall's); defaults to the one fixed dataDir.
   */
  restorePending(dataDirs: string[] = this.dataDirs): { sent: string[]; handovers: Handover[] } {
    const sent: string[] = [];
    const handovers: Handover[] = [];
    for (const dir of new Set(dataDirs.map((d) => join(d, "chats")))) {
      const p = readPending(dir);
      if (!Object.keys(p.queued).length && !p.handovers.length) continue;
      // Cleared first: what is queued again below is written again as it is queued.
      writePending(dir, { queued: {}, handovers: [] });
      handovers.push(...p.handovers);
      for (const [chatId, queued] of Object.entries(p.queued)) {
        this.savedQueues.delete(chatId);
        if (!this.chat(chatId)) {
          log.warn("chats", `chat ${chatId} is gone: ${queued.length} message(s) queued when Superconductor quit were not sent: ${queued.map((q) => JSON.stringify(q.text.slice(0, 80))).join("; ")}`);
          continue;
        }
        for (const [i, q] of queued.entries()) {
          const r = this.send(chatId, q.text, q.by, true);
          if (r.ok) continue;
          this.keepUndelivered(chatId, queued.slice(i), `Superconductor quit before ${queued.length - i > 1 ? "they were" : "it was"} sent, and the chat can no longer be resumed (${r.error.replace(/\.$/, "")}).`);
          break;
        }
        sent.push(chatId);
      }
    }
    return { sent, handovers };
  }

  /** The open hand-overs (core/handovers.ts calls this whenever they change), kept in their chats' halls' pending.json. */
  saveHandovers(open: Handover[]): void {
    if (this.quitting) return;
    const byDir = new Map<string, Handover[]>();
    for (const h of open) {
      const dir = this.dirOf(h.chatId);
      byDir.set(dir, [...(byDir.get(dir) ?? []), h]);
    }
    for (const dir of new Set([...this.handoverDirs, ...byDir.keys()])) {
      updatePending(dir, (p) => {
        p.handovers = byDir.get(dir) ?? [];
      });
    }
    this.handoverDirs = new Set(byDir.keys());
  }

  /** Writes a chat's queue to its hall's pending.json when it changed (an empty queue: its entry goes). */
  private saveQueue(chatId: string): void {
    if (this.quitting) return;
    const queue = this.live.get(chatId)?.queue ?? [];
    const key = queue.length ? JSON.stringify(queue) : "";
    if ((this.savedQueues.get(chatId) ?? "") === key) return;
    updatePending(this.dirOf(chatId), (p) => {
      if (queue.length) p.queued[chatId] = queue.map((q) => ({ text: q.text, by: q.by }));
      else delete p.queued[chatId];
    });
    if (key) this.savedQueues.set(chatId, key);
    else this.savedQueues.delete(chatId);
  }

  /**
   * Ends a chat's session now if it is idle, else once its turn is over, so its next message resumes it with fresh
   * instructions and tools (a chat promoted to a feature, even by its own agent mid-turn). Messages queued for that
   * turn go to the new session.
   */
  restartAfterTurn(chatId: string): void {
    const live = this.live.get(chatId);
    if (!live) return;
    if (live.running) live.endAfterTurn = true;
    else this.stop(chatId);
  }

  /** Ends a chat's session (its transcript stays; the next message resumes it). Its queued messages are dropped. */
  stop(chatId: string): void {
    const live = this.live.get(chatId);
    if (!live) return;
    this.live.delete(chatId);
    this.saveQueue(chatId);
    this.denyAll(chatId, live);
    try {
      live.session.close();
    } catch {
      // already gone
    }
  }

  private start(chat: Chat): Result<Live> {
    const feature = this.store.get().features.find((f) => f.id === chat.featureId);
    if (!feature || feature.archived) return { ok: false, error: "This feature is archived." };
    const provider = this.providerOf(agentOf(chat));
    if (!provider) return { ok: false, error: `${agentOf(chat)} is not available.` };
    const live: Live = {
      session: undefined as unknown as AgentSession,
      running: false,
      queue: [],
      permissions: new Map(),
      questions: new Map(),
      mcpAuth: [],
      subagents: new Map(),
    };
    this.live.set(chat.id, live);
    try {
      live.session = provider.start(chat, feature, this.host(chat.id, live));
    } catch (e) {
      this.live.delete(chat.id);
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    return { ok: true, value: live };
  }

  /** Ends a chat's session between turns; what was queued goes to a new one. */
  private endAndResend(chatId: string, live: Live): void {
    const queued = live.queue.splice(0);
    this.stop(chatId);
    this.emit(chatId, { t: "status", running: false, queued: [] });
    for (const [i, q] of queued.entries()) {
      const sent = this.send(chatId, q.text, q.by);
      if (sent.ok) continue;
      this.keepUndelivered(chatId, queued.slice(i), `the session could not restart (${sent.error})`);
      break;
    }
  }

  /** The callbacks one live session reports through. Ignored once the session is replaced. */
  private host(chatId: string, live: Live): AgentHost {
    const current = () => this.live.get(chatId) === live;
    /** Any callback from the agent is a sign of life (what a stalled wish chat is told apart by). */
    const alive = () => {
      if (current()) live.lastEventAt = Date.now();
    };
    return {
      usageSoFar: () => this.usageSoFar(chatId),
      budgetUsd: () => this.budgetFor?.(this.chat(chatId)?.featureId ?? ""),
      sessionId: (id) => {
        alive();
        if (current() && this.chat(chatId)?.sessionId !== id) this.patch(chatId, { sessionId: id });
      },
      draft: (kind, text) => {
        if (!current()) return;
        alive();
        live.draft = { kind, text };
        this.emit(chatId, { t: "draft", kind, text });
      },
      text: (id, text) => this.block(chatId, live, { t: "text", id, text }),
      thinking: (id, text) => this.block(chatId, live, { t: "thinking", id, text }),
      tool: (id, name, input) => this.block(chatId, live, { t: "tool", id, name, input }),
      toolResult: (id, content, isError) => {
        alive();
        if (current()) this.record(chatId, { t: "tool_result", id, content, isError });
      },
      turnEnd: ({ ok, durationMs, turns, error, quota, costUsd, tokens, models }) => {
        if (!current()) return;
        alive();
        live.draft = undefined;
        const usage = { ...(costUsd !== undefined ? { costUsd } : {}), ...(tokens ? { tokens } : {}), ...(models && Object.keys(models).length ? { models } : {}) };
        const resetsAt = quota?.resetsAt && Number.isFinite(quota.resetsAt) ? new Date(quota.resetsAt).toISOString() : undefined;
        const at = new Date().toISOString();
        // Cut short by a pause: that is no failure. One that was done just before has nothing to carry on with.
        const paused = !ok && !quota && live.pausing;
        if (ok && ![...live.subagents.values()].some((s) => s.status === "running")) this.pause?.finished(chatId);
        this.record(chatId, { t: "result", id: randomUUID(), ok, durationMs, turns, ...(paused ? { paused: true as const } : error ? { error } : {}), ...(quota ? { quota: resetsAt ? { resetsAt } : {} } : {}), ...usage, at });
        this.checkpoint(chatId, this.summary(chatId).s.results);
        // Stopped by the usage limit: kept on the chat (it outlives a restart) until something is sent to it.
        if (quota) {
          this.patch(chatId, { quotaStop: { at, ...(resetsAt ? { resetsAt } : {}) } });
          this.onQuotaStop?.(chatId);
        } else if (ok && this.chat(chatId)?.quotaStop) this.clearQuotaStop(chatId);
        live.running = false;
        // A foreground subagent cannot outlive its turn: one still shown as running was cut short.
        for (const [id, s] of live.subagents) if (s.status === "running" && !s.background) live.subagents.set(id, { ...s, status: "stopped", endedAt: Date.now() });
        if (live.endAfterTurn) return this.endAndResend(chatId, live);
        const next = live.queue.shift();
        const chat = this.chat(chatId);
        if (next !== undefined && chat) this.deliver(chat, live, next.text, next.by);
        else this.status(chatId, live);
      },
      ended: (error) => {
        if (!current()) return;
        if (error) this.record(chatId, { t: "error", id: randomUUID(), text: error });
        if (live.queue.length) this.keepUndelivered(chatId, live.queue.splice(0), "the session ended first.");
        this.live.delete(chatId);
        this.saveQueue(chatId);
        this.denyAll(chatId, live);
        if (live.draft) this.emit(chatId, { t: "draft_clear" });
        if (live.mcpAuth.length) this.emit(chatId, { t: "mcp_auth", servers: [] });
        this.emit(chatId, { t: "status", running: false, queued: [] });
      },
      askPermission: (tool, input, signal, reason) => {
        if (!current()) return Promise.resolve("deny");
        alive();
        const c = this.chat(chatId);
        if (c?.coda) return Promise.resolve(codaAnswer(tool));
        if (c?.audition) {
          const folder = this.store.get().features.find((f) => f.id === c.featureId)?.folder;
          return Promise.resolve(folder && codaAnswer(tool) === "allow" && !auditionReadRefusal(tool, input, folder) ? "allow" : "deny");
        }
        return this.permissionCard(chatId, live, { tool, input, ...(reason ? { reason } : {}) }, signal);
      },
      subagent: (s) => {
        alive();
        if (current()) live.subagents.set(s.id, s);
      },
      resumeFailed: (reason) => {
        if (current()) this.record(chatId, { t: "error", id: randomUUID(), text: `Could not resume the earlier ${agentName(this.chat(chatId))} session (${reason}); this is a new session without the conversation so far.` });
      },
      mcpNeedsAuth: (names) => {
        if (!current()) return;
        // A sign-in already under way stays so.
        const servers = names.map((name) => live.mcpAuth.find((s) => s.name === name) ?? { name });
        if (JSON.stringify(servers) !== JSON.stringify(live.mcpAuth)) this.setMcpAuth(chatId, live, servers);
      },
      askQuestions: (questions, signal) => {
        if (!current() || this.chat(chatId)?.coda || this.chat(chatId)?.audition) return Promise.resolve(null);
        alive();
        const id = randomUUID();
        return new Promise((resolve) => {
          live.questions.set(id, resolve);
          this.record(chatId, { t: "question", id, questions });
          signal?.addEventListener("abort", () => {
            if (live.questions.has(id)) {
              this.settleQuestion(chatId, live, id, null);
              resolve(null);
            }
          });
        });
      },
    };
  }

  /** A finished block of output replaces the streaming draft. */
  private block(chatId: string, live: Live, e: LastingEvent): void {
    if (this.live.get(chatId) !== live) return;
    live.lastEventAt = Date.now();
    // A steering message that came too late for its turn starts one of its own.
    if (!live.running) {
      live.running = true;
      live.startedAt = Date.now();
      this.status(chatId, live);
      // Nor does a background command's news start one while it is paused.
      const featureId = this.chat(chatId)?.featureId;
      if (featureId && this.pause?.holds(featureId)) this.pauseTurn(chatId, featureId, live);
    }
    if (live.draft) {
      live.draft = undefined;
      this.emit(chatId, { t: "draft_clear" });
    }
    this.record(chatId, e);
  }

  private deliver(chat: Chat, live: Live, text: string, by: SentBy): void {
    if (chat.title === "New chat") this.patch(chat.id, { title: titleFrom(text) });
    // Whoever sends it something resumes it: it no longer waits for the limit (if the limit holds, it stops again).
    if (this.chat(chat.id)?.quotaStop) this.clearQuotaStop(chat.id);
    // The worktrees as they are before this turn, when no checkpoint was taken since the last turn ended (the first message).
    const s = this.summary(chat.id).s;
    if (s.checkpoint !== s.results) this.checkpoint(chat.id, s.results);
    this.record(chat.id, { t: "user", id: randomUUID(), text, at: new Date().toISOString(), by });
    live.running = true;
    live.startedAt = Date.now();
    live.lastEventAt = live.startedAt;
    this.status(chat.id, live);
    live.session.send(text);
  }

  /** Messages that will never reach the agent (their session is gone): kept in the transcript as written, with why. */
  private keepUndelivered(chatId: string, lost: Queued[], why: string): void {
    for (const q of lost) this.record(chatId, { t: "user", id: randomUUID(), text: q.text, at: new Date().toISOString(), by: q.by });
    this.record(chatId, { t: "error", id: randomUUID(), text: `The message${lost.length > 1 ? "s" : ""} above did not reach the agent: ${why}` });
  }

  private settleQuestion(chatId: string, live: Live, id: string, answers: Record<string, string> | null): void {
    live.questions.delete(id);
    this.record(chatId, { t: "question_answer", id, answers });
  }

  /** Answers every open card with "no" (the turn was stopped or the session ended). */
  private denyAll(chatId: string, live: Live): void {
    for (const [id, resolve] of live.permissions) {
      this.record(chatId, { t: "permission_answer", id, allowed: false });
      resolve("deny");
    }
    live.permissions.clear();
    for (const [id, resolve] of [...live.questions]) {
      this.settleQuestion(chatId, live, id, null);
      resolve(null);
    }
  }

  /** Tells the window what the chat is doing; every change to the queue passes here, so pending.json follows it. */
  private status(chatId: string, live: Live): void {
    if (this.live.get(chatId) === live) this.saveQueue(chatId);
    this.emit(chatId, { t: "status", running: live.running, queued: live.queue.map((q) => q.text) });
  }

  /** What a chat's turns used since its conversation last started over (kept, not read from disk each time). */
  usageOf(chatId: string): TurnUsage {
    return this.summary(chatId).s.usage;
  }

  /** The usage the chat's turns recorded since its conversation last started over (a continued chat's new session starts at nothing). */
  usageSoFar(chatId: string): TurnUsage {
    return this.usageOf(chatId);
  }

  /** The chat's summary: kept in memory, read from the transcript the first time and again when its size changed behind record()'s back. */
  private summary(chatId: string): { s: ChatSummary; size: number; torn: boolean } {
    const kept = this.summaries.get(chatId);
    if (kept && kept.size === sizeOf(this.file(chatId))) return kept;
    const read = this.readSaved(chatId);
    const s = emptySummary();
    for (const e of read.events) summarize(s, e);
    const fresh = { s, size: read.size, torn: read.torn };
    this.summaries.set(chatId, fresh);
    return fresh;
  }

  /**
   * The saved transcript's events. A line that does not parse (cut off by a crash mid-write, or mangled by hand)
   * is skipped and logged, so one bad line never makes the chat unreadable.
   */
  private readSaved(chatId: string): { events: ChatEvent[]; size: number; torn: boolean } {
    let buf: Buffer;
    try {
      buf = readFileSync(this.file(chatId));
    } catch {
      return { events: [], size: 0, torn: false };
    }
    const events: ChatEvent[] = [];
    const bad: string[] = [];
    for (const [i, line] of buf.toString("utf8").split("\n").entries()) {
      if (!line) continue;
      try {
        events.push(JSON.parse(line) as ChatEvent);
      } catch {
        bad.push(`line ${i + 1}: ${JSON.stringify(line.slice(0, 60))}`);
      }
    }
    if (bad.length) log.warn("chats", `chat ${chatId}: skipped ${bad.length} unparseable transcript line(s): ${bad.slice(0, 3).join("; ")}${bad.length > 3 ? "; …" : ""}`);
    return { events, size: buf.length, torn: buf.length > 0 && buf[buf.length - 1] !== 0x0a };
  }

  /** Saves a lasting event (stamped with the time, for the activity feed) and sends it to the window. */
  private record(chatId: string, e: LastingEvent): void {
    if (e.t === "user") this.forgetRewind(chatId);
    const stamped = { ...e, at: (e as { at?: string }).at ?? new Date().toISOString() } as LastingEvent;
    const kept = this.summary(chatId);
    // A transcript cut off mid-line gets its newline first, so this event is a line of its own and not lost with the torn one.
    const line = `${kept.torn ? "\n" : ""}${JSON.stringify(stamped)}\n`;
    mkdirSync(this.dirOf(chatId), { recursive: true });
    appendFileSync(this.file(chatId), line);
    summarize(kept.s, stamped);
    kept.size += Buffer.byteLength(line);
    kept.torn = false;
    this.emit(chatId, stamped);
  }

  /** Where a chat's transcript is saved (one event per line). */
  file(chatId: string): string {
    return join(this.dirOf(chatId), `${chatId}.jsonl`);
  }

  private chat(chatId: string): Chat | undefined {
    return this.store.get().chats.find((c) => c.id === chatId);
  }

  private clearQuotaStop(chatId: string): void {
    this.store.update((s) => ({ ...s, chats: s.chats.map((c) => (c.id === chatId && c.quotaStop ? withoutQuotaStop(c) : c)) }));
  }

  private patch(chatId: string, p: Partial<Chat>): void {
    this.store.update((s) => ({ ...s, chats: s.chats.map((c) => (c.id === chatId ? { ...c, ...p } : c)) }));
  }
}

/**
 * What the app asks of a chat often (the overview, the pager, archiving, a wish's cost), kept up to date event by
 * event instead of replaying the transcript: the same answers state() and usage gave from applyEvent.
 */
export type ChatSummary = {
  /** Only a live session runs a turn; a saved status line (never written, but replayed if there) still counts. */
  running: boolean;
  /** Unanswered approvals ("p:<id>") and questions ("q:<id>"). */
  openAsks: Set<string>;
  /** The last text block, in the transcript's order (a text re-sent under an earlier id stays where it was). */
  lastText?: string;
  lastTextId?: string;
  textIds: Set<string>;
  /** User messages. */
  turns: number;
  /** The agent turns its replies took (each result's `turns`; 1 for one that reports none). Never reset: a wish's Max turns counts from a base. */
  agentTurns: number;
  /** What the turns used since the conversation last started over. */
  usage: TurnUsage;
  /** Turns ended (result events). */
  results: number;
  /** The number of the last checkpoint (-1: none yet). */
  checkpoint: number;
};

export const emptySummary = (): ChatSummary => ({ running: false, openAsks: new Set(), textIds: new Set(), turns: 0, agentTurns: 0, usage: {}, results: 0, checkpoint: -1 });

/** Folds one event into a summary (in place: a transcript can be long). */
export function summarize(s: ChatSummary, e: ChatEvent): void {
  switch (e.t) {
    case "user":
      s.turns++;
      return;
    case "text":
      if (!s.textIds.has(e.id) || e.id === s.lastTextId) {
        s.textIds.add(e.id);
        s.lastTextId = e.id;
        s.lastText = e.text;
      }
      return;
    case "permission":
      s.openAsks.add(`p:${e.id}`);
      return;
    case "permission_answer":
      s.openAsks.delete(`p:${e.id}`);
      return;
    case "question":
      s.openAsks.add(`q:${e.id}`);
      return;
    case "question_answer":
      s.openAsks.delete(`q:${e.id}`);
      return;
    case "result":
      s.results++;
      s.agentTurns += e.turns > 0 ? e.turns : 1;
      s.usage = addUsage(s.usage, { ...(e.costUsd !== undefined ? { costUsd: e.costUsd } : {}), ...(e.tokens ? { tokens: e.tokens } : {}), ...(e.models ? { models: e.models } : {}) });
      return;
    case "continued":
      // A rewind or a switch keeps the feature's own turns above it (their cost is still the feature's); an Encore's or a fork's were another feature's.
      if (!keepsOwnPast(e.how)) s.usage = {};
      return;
    case "checkpoint":
      s.checkpoint = e.n;
      return;
    case "status":
      s.running = e.running;
      return;
  }
}

/** A file's size in bytes; 0 when it is not there. */
function sizeOf(file: string): number {
  try {
    return statSync(file).size;
  } catch {
    return 0;
  }
}

const withoutSession = ({ sessionId: _s, ...c }: Chat): Chat => c;

const isLive = (e: ChatEvent): boolean => e.t === "status" || e.t === "draft" || e.t === "draft_clear" || e.t === "mcp_auth";

const agentName = (chat: Chat | undefined): string => (chat && agentOf(chat) === "copilot" ? "Copilot" : chat && agentOf(chat) === "claude" ? "Claude" : "agent");

const pendingFile = (dir: string) => join(dir, "pending.json");

/** A chats folder's pending.json (empty when it is not there; a file that does not parse is logged and read as empty). */
function readPending(dir: string): Pending {
  let raw: string;
  try {
    raw = readFileSync(pendingFile(dir), "utf8");
  } catch {
    return { queued: {}, handovers: [] };
  }
  try {
    const p = JSON.parse(raw) as Partial<Pending>;
    const queued: Record<string, Queued[]> = {};
    for (const [id, q] of Object.entries(p.queued ?? {})) {
      const list = Array.isArray(q) ? q.filter((m) => typeof m?.text === "string").map((m) => ({ text: m.text, by: m.by === "you" ? ("you" as const) : ("superconductor" as const) })) : [];
      if (list.length) queued[id] = list;
    }
    return { queued, handovers: Array.isArray(p.handovers) ? p.handovers.filter((h) => typeof h?.chatId === "string") : [] };
  } catch {
    log.warn("chats", `${pendingFile(dir)} does not parse; its queued messages and hand-overs are lost: ${JSON.stringify(raw.slice(0, 200))}`);
    return { queued: {}, handovers: [] };
  }
}

/** Writes pending.json whole (a temporary file renamed over it, so a crash never leaves half of it); nothing pending: no file. */
function writePending(dir: string, p: Pending): void {
  const file = pendingFile(dir);
  try {
    if (!Object.keys(p.queued).length && !p.handovers.length) {
      rmSync(file, { force: true });
      return;
    }
    mkdirSync(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(p, null, 2)}\n`);
    renameSync(tmp, file);
  } catch (e) {
    log.warn("chats", `could not write ${file}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

function updatePending(dir: string, change: (p: Pending) => void): void {
  const p = readPending(dir);
  change(p);
  writePending(dir, p);
}
const withoutQuotaStop = ({ quotaStop: _q, ...c }: Chat): Chat => c;
/** What a chat switched to another agent is told first (Chats.continueWith). */
export const continueText = (from: string, history: string): string =>
  `${from} stopped at its usage limit in the middle of this chat, so you carry it on. The conversation so far is in ${history} (in the feature folder): read it, look at the worktree as it is now, then finish what ${from} was doing.`;

function titleFrom(text: string): string {
  const line = text.trim().split("\n")[0];
  return line.length > 40 ? `${line.slice(0, 39)}…` : line;
}

/** Tools that only read: what a Coda run or an audition may use without anyone there to ask. */
const READING = new Set(["Read", "Grep", "Glob", "LS", "NotebookRead", "TodoWrite", "ToolSearch"]);
/** A Coda run's (or an audition's) own answer to a permission request: reading and Superconductor's tools, nothing else. */
export const codaAnswer = (tool: string): PermissionAnswer =>
  READING.has(tool) || tool.startsWith("mcp__superconductor__") || tool.startsWith("superconductor_") ? "allow" : "deny";
