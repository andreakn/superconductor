// Chats: one agent session per chat tab (Claude Code or GitHub Copilot).
// This engine owns the transcript, the queue, approvals and questions; the
// agent adapters in ./agents translate their SDKs. Electron-free.
import { auditionReadRefusal } from "./auditions.ts";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type Agent, applyEvent, type Chat, closeOpen, type ChatCommand, type ChatEvent, type Effort, emptyView, type LastingEvent, type McpSignIn, type Mode, type Model, type ModelChoice, type ModelOption } from "../../shared/chat.ts";
import { addUsage, type TurnUsage } from "../../shared/linernotes.ts";
import { type Subagent, visibleSubagents } from "../../shared/subagents.ts";
import type { Feature, Result } from "../../shared/types.ts";
import { type AgentHost, type AgentProvider, type AgentSession, chatCwd, type PermissionAnswer, type QuestionAnswer } from "./agents/types.ts";
import type { StateStore } from "./hallstores.ts";

/** Who sent a message to a chat: the user ("you"), or Superconductor (a cue: coordination, wishes, autopilot, PR and CI messages…). */
export type SentBy = "you" | "superconductor";
type Queued = { text: string; by: SentBy };

type Live = {
  session: AgentSession;
  running: boolean;
  /** Messages waiting for the turn to end, and who sent them. */
  queue: Queued[];
  draft?: { kind: "text" | "thinking"; text: string };
  /** Open approval and question cards, by event id. */
  permissions: Map<string, (a: PermissionAnswer) => void>;
  questions: Map<string, (a: QuestionAnswer) => void>;
  /** MCP servers this session says need signing in. */
  mcpAuth: McpSignIn[];
  /** The subagents this session started, by id (their own messages are not in the transcript). */
  subagents: Map<string, Subagent>;
  /** End the session when this turn is over (restartAfterTurn): its next message starts a fresh one. */
  endAfterTurn?: boolean;
};

/** How long a sign-in page is waited on before its button is offered again. */
const SIGN_IN_WAIT_MS = 5 * 60_000;

const DEFAULTS = { model: "default", effort: "high" as Effort };

/** What new chats start with, from the config: the main agent and the permission mode. */
/** `model`: what a new chat in a feature starts on, from the feature's agent profile (none: as the feature's last chat). */
export type ChatDefaults = { agent: Agent; mode: Mode; model?: (feature: Feature, agent: Agent, repo?: string) => ModelChoice | undefined };

export const agentOf = (chat: Chat): Agent => chat.agent ?? "claude";

export class Chats {
  private store: StateStore;
  /** The folder holding a chat's transcript (each hall keeps its own chats). */
  private dirOf: (chatId: string) => string;
  /** The provider for an agent (Claude, Copilot, or a local LLM source); undefined: not available here. */
  private providerOf: (agent: Agent) => AgentProvider | undefined;
  private emit: (chatId: string, e: ChatEvent) => void;
  private live = new Map<string, Live>();

  private defaults: () => ChatDefaults;
  /** Each chat's usage so far (read from its transcript once, then kept up to date as its turns end). */
  private usage = new Map<string, TurnUsage>();
  /**
   * The most a feature's chats may still spend, in dollars, when one starts (a wish with a budget: what is left of
   * it); the agent stops its session there. None: no cap. Set by the app (index.ts), which knows the wishes.
   */
  budgetFor?: (featureId: string) => number | undefined;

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
  importHistory(chatId: string, events: LastingEvent[], from: { name: string; archivedAt: string; history?: string }): void {
    // Questions and permissions left open when it was archived are closed, so nothing looks answerable.
    const lines = closeOpen(events).map((e) => JSON.stringify(e)).join("\n");
    mkdirSync(this.dirOf(chatId), { recursive: true });
    if (lines) appendFileSync(this.file(chatId), `${lines}\n`);
    this.record(chatId, { t: "continued", id: randomUUID(), from: from.name, archivedAt: from.archivedAt, ...(from.history ? { history: from.history } : {}), at: new Date().toISOString() });
  }

  /** Shows the agent's repo suggestions as a card in the chat. */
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

  /** What a chat is doing, from its transcript and live state. */
  state(chatId: string): { running: boolean; waiting: boolean; lastText?: string; lastAt?: string; turns: number } {
    const view = this.events(chatId).reduce(applyEvent, emptyView());
    const texts = view.items.filter((i) => i.kind === "text");
    const users = view.items.filter((i) => i.kind === "user");
    return {
      running: view.running,
      waiting: view.items.some((i) => (i.kind === "permission" && i.answer === undefined) || (i.kind === "question" && !i.answered)),
      lastText: texts.at(-1)?.kind === "text" ? (texts.at(-1) as { text: string }).text : undefined,
      turns: users.length,
    };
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
    const file = this.file(chatId);
    const saved: ChatEvent[] = existsSync(file)
      ? readFileSync(file, "utf8")
          .split("\n")
          .filter(Boolean)
          .map((l) => JSON.parse(l) as ChatEvent)
      : [];
    const live = this.live.get(chatId);
    if (live) {
      saved.push({ t: "status", running: live.running, queued: live.queue.map((q) => q.text) });
      if (live.draft) saved.push({ t: "draft", ...live.draft });
      if (live.mcpAuth.length) saved.push({ t: "mcp_auth", servers: live.mcpAuth });
    }
    return saved;
  }

  /** `by`: "you" from the user's own paths (the composer, the remote page, a note to the feature); anything else is a cue. */
  send(chatId: string, text: string, by: SentBy = "superconductor"): Result<void> {
    const chat = this.chat(chatId);
    if (!chat) return { ok: false, error: "Unknown chat." };
    if (!text.trim()) return { ok: true, value: undefined };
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

  answerPermission(chatId: string, id: string, answer: PermissionAnswer): void {
    const live = this.live.get(chatId);
    const resolve = live?.permissions.get(id);
    if (!live || !resolve) return;
    live.permissions.delete(id);
    this.record(chatId, { t: "permission_answer", id, allowed: answer !== "deny" });
    resolve(answer);
  }

  answerQuestion(chatId: string, id: string, answers: Record<string, string> | null): void {
    const live = this.live.get(chatId);
    const resolve = live?.questions.get(id);
    if (!live || !resolve) return;
    this.settleQuestion(chatId, live, id, answers);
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
    this.store.update((s) => ({ ...s, chats: s.chats.filter((c) => c.id !== chatId) }));
    this.usage.delete(chatId);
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
      this.usage.delete(id);
      rmSync(this.file(id), { force: true });
    }
  }

  stopAll(): void {
    for (const id of [...this.live.keys()]) this.stop(id);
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

  /** Ends a chat's session (its transcript stays; the next message resumes it). */
  stop(chatId: string): void {
    const live = this.live.get(chatId);
    if (!live) return;
    this.live.delete(chatId);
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

  /** The callbacks one live session reports through. Ignored once the session is replaced. */
  private host(chatId: string, live: Live): AgentHost {
    const current = () => this.live.get(chatId) === live;
    return {
      usageSoFar: () => this.usageSoFar(chatId),
      budgetUsd: () => this.budgetFor?.(this.chat(chatId)?.featureId ?? ""),
      sessionId: (id) => {
        if (current() && this.chat(chatId)?.sessionId !== id) this.patch(chatId, { sessionId: id });
      },
      draft: (kind, text) => {
        if (!current()) return;
        live.draft = { kind, text };
        this.emit(chatId, { t: "draft", kind, text });
      },
      text: (id, text) => this.block(chatId, live, { t: "text", id, text }),
      thinking: (id, text) => this.block(chatId, live, { t: "thinking", id, text }),
      tool: (id, name, input) => this.block(chatId, live, { t: "tool", id, name, input }),
      toolResult: (id, content, isError) => {
        if (current()) this.record(chatId, { t: "tool_result", id, content, isError });
      },
      turnEnd: ({ ok, durationMs, turns, error, costUsd, tokens, models }) => {
        if (!current()) return;
        live.draft = undefined;
        const usage = { ...(costUsd !== undefined ? { costUsd } : {}), ...(tokens ? { tokens } : {}), ...(models && Object.keys(models).length ? { models } : {}) };
        this.record(chatId, { t: "result", id: randomUUID(), ok, durationMs, turns, ...(error ? { error } : {}), ...usage });
        live.running = false;
        // A foreground subagent cannot outlive its turn: one still shown as running was cut short.
        for (const [id, s] of live.subagents) if (s.status === "running" && !s.background) live.subagents.set(id, { ...s, status: "stopped", endedAt: Date.now() });
        if (live.endAfterTurn) {
          const queued = live.queue.splice(0);
          this.stop(chatId);
          this.emit(chatId, { t: "status", running: false, queued: [] });
          for (const [i, q] of queued.entries()) {
            const sent = this.send(chatId, q.text, q.by);
            if (sent.ok) continue;
            this.keepUndelivered(chatId, queued.slice(i), `the session could not restart (${sent.error})`);
            break;
          }
          return;
        }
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
        this.denyAll(chatId, live);
        if (live.draft) this.emit(chatId, { t: "draft_clear" });
        if (live.mcpAuth.length) this.emit(chatId, { t: "mcp_auth", servers: [] });
        this.emit(chatId, { t: "status", running: false, queued: [] });
      },
      askPermission: (tool, input, signal, reason) => {
        if (!current()) return Promise.resolve("deny");
        const c = this.chat(chatId);
        if (c?.coda) return Promise.resolve(codaAnswer(tool));
        if (c?.audition) {
          const folder = this.store.get().features.find((f) => f.id === c.featureId)?.folder;
          return Promise.resolve(folder && codaAnswer(tool) === "allow" && !auditionReadRefusal(tool, input, folder) ? "allow" : "deny");
        }
        const id = randomUUID();
        return new Promise((resolve) => {
          live.permissions.set(id, resolve);
          this.record(chatId, { t: "permission", id, tool, input, ...(reason ? { reason } : {}) });
          signal?.addEventListener("abort", () => {
            if (live.permissions.delete(id)) {
              this.record(chatId, { t: "permission_answer", id, allowed: false });
              resolve("deny");
            }
          });
        });
      },
      subagent: (s) => {
        if (current()) live.subagents.set(s.id, s);
      },
      mcpNeedsAuth: (names) => {
        if (!current()) return;
        // A sign-in already under way stays so.
        const servers = names.map((name) => live.mcpAuth.find((s) => s.name === name) ?? { name });
        if (JSON.stringify(servers) !== JSON.stringify(live.mcpAuth)) this.setMcpAuth(chatId, live, servers);
      },
      askQuestions: (questions, signal) => {
        if (!current() || this.chat(chatId)?.coda || this.chat(chatId)?.audition) return Promise.resolve(null);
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
    // A steering message that came too late for its turn starts one of its own.
    if (!live.running) {
      live.running = true;
      this.status(chatId, live);
    }
    if (live.draft) {
      live.draft = undefined;
      this.emit(chatId, { t: "draft_clear" });
    }
    this.record(chatId, e);
  }

  private deliver(chat: Chat, live: Live, text: string, by: SentBy): void {
    if (chat.title === "New chat") this.patch(chat.id, { title: titleFrom(text) });
    this.record(chat.id, { t: "user", id: randomUUID(), text, at: new Date().toISOString(), by });
    live.running = true;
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

  private status(chatId: string, live: Live): void {
    this.emit(chatId, { t: "status", running: live.running, queued: live.queue.map((q) => q.text) });
  }

  /** What a chat's turns used since its conversation last started over (kept, not read from disk each time). */
  usageOf(chatId: string): TurnUsage {
    let u = this.usage.get(chatId);
    if (!u) this.usage.set(chatId, (u = this.usageSoFar(chatId)));
    return u;
  }

  /** The usage the chat's turns recorded since its conversation last started over (a continued chat's new session starts at nothing). */
  usageSoFar(chatId: string): TurnUsage {
    let sum: TurnUsage = {};
    for (const e of this.events(chatId)) {
      if (e.t === "continued") sum = {};
      else if (e.t === "result") sum = addUsage(sum, { ...(e.costUsd !== undefined ? { costUsd: e.costUsd } : {}), ...(e.tokens ? { tokens: e.tokens } : {}), ...(e.models ? { models: e.models } : {}) });
    }
    return sum;
  }

  /** Saves a lasting event (stamped with the time, for the activity feed) and sends it to the window. */
  private record(chatId: string, e: LastingEvent): void {
    const stamped = { ...e, at: (e as { at?: string }).at ?? new Date().toISOString() } as LastingEvent;
    mkdirSync(this.dirOf(chatId), { recursive: true });
    appendFileSync(this.file(chatId), `${JSON.stringify(stamped)}\n`);
    if (this.usage.has(chatId)) {
      if (e.t === "continued") this.usage.set(chatId, {});
      else if (e.t === "result") this.usage.set(chatId, addUsage(this.usage.get(chatId)!, { ...(e.costUsd !== undefined ? { costUsd: e.costUsd } : {}), ...(e.tokens ? { tokens: e.tokens } : {}), ...(e.models ? { models: e.models } : {}) }));
    }
    this.emit(chatId, stamped);
  }

  /** Where a chat's transcript is saved (one event per line). */
  file(chatId: string): string {
    return join(this.dirOf(chatId), `${chatId}.jsonl`);
  }

  private chat(chatId: string): Chat | undefined {
    return this.store.get().chats.find((c) => c.id === chatId);
  }

  private patch(chatId: string, p: Partial<Chat>): void {
    this.store.update((s) => ({ ...s, chats: s.chats.map((c) => (c.id === chatId ? { ...c, ...p } : c)) }));
  }
}

const withoutSession = ({ sessionId: _s, ...c }: Chat): Chat => c;

function titleFrom(text: string): string {
  const line = text.trim().split("\n")[0];
  return line.length > 40 ? `${line.slice(0, 39)}…` : line;
}

/** Tools that only read: what a Coda run or an audition may use without anyone there to ask. */
const READING = new Set(["Read", "Grep", "Glob", "LS", "NotebookRead", "TodoWrite", "ToolSearch"]);
/** A Coda run's (or an audition's) own answer to a permission request: reading and Superconductor's tools, nothing else. */
export const codaAnswer = (tool: string): PermissionAnswer =>
  READING.has(tool) || tool.startsWith("mcp__superconductor__") || tool.startsWith("superconductor_") ? "allow" : "deny";
