// Claude Code through the Claude Agent SDK, which runs the official Claude
// Code binary under the user's own login. The SDK's query() is passed in so
// tests can fake it.
import type {
  CanUseTool,
  Options,
  PermissionMode,
  PermissionResult,
  SDKMessage,
  SDKUserMessage,
  SlashCommand,
} from "@anthropic-ai/claude-agent-sdk";
import { CLAUDE_MODELS, type Chat, type ChatCommand, type ClaudeModelInfo, claudeModelOptions, type Effort, type ModelOption, type Question } from "../../../shared/chat.ts";
import { homedir } from "node:os";
import type { PlanLimit, PlanUsage } from "../../../shared/deckinfo.ts";
import { type ModelUse, type TurnUsage, usageDelta } from "../../../shared/linernotes.ts";
import { isQuotaText, parseResetsAt } from "../../../shared/quota.ts";
import type { Feature } from "../../../shared/types.ts";
import { ASK_TIMEOUT_MS, type AgentHost, type AgentProvider, type AgentSession, chatCwd, clip, errorText, othersBranchSource } from "./types.ts";
import { claudeLimitEvent, claudeLimits } from "../planusage.ts";
import type { LocalTarget } from "./local.ts";
import { SubagentTracker, type SubagentMessage } from "./subagents.ts";

/** The part of the SDK's Query that Superconductor uses. */
export type QueryLike = AsyncIterable<SDKMessage> & {
  interrupt(): Promise<unknown>;
  setModel(model?: string): Promise<void>;
  setPermissionMode(mode: PermissionMode): Promise<unknown>;
  applyFlagSettings(settings: { effortLevel?: Effort | null }): Promise<void>;
  /** The session's slash commands (skills, project commands, Claude Code's own); known once it has started. */
  supportedCommands?(): Promise<SlashCommand[]>;
  /** The models this login can use (aliases and exact models). */
  supportedModels?(): Promise<unknown[]>;
  /** What is used of the plan's limits; the SDK says the name and the answer may change. */
  usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET?(opts?: { skipBehaviors?: boolean }): Promise<unknown>;
  /** Stops a running task (a subagent); a task_notification with status "stopped" follows. */
  stopTask?(taskId: string): Promise<void>;
  mcpServerStatus?(): Promise<{ name: string; status: string }[]>;
  reconnectMcpServer?(serverName: string): Promise<void>;
  /**
   * Starts Claude Code's own OAuth sign-in to an MCP server (what /mcp does
   * in the terminal). Present at runtime but not yet in the SDK's typings.
   */
  mcpAuthenticate?(serverName: string): Promise<McpAuthenticateReply>;
  close(): void;
};
/** Claude Code's answer to mcp_authenticate: the page to open; `callbackExpected`: it hears the sign-in finish itself (on localhost). */
type McpAuthenticateReply = { authUrl?: string; requiresUserAction?: boolean; callbackExpected?: boolean };

/** The servers in an MCP status list that need the user to sign in. */
export const needingAuth = (list: { name: string; status: string }[] = []): string[] => list.filter((s) => s.status === "needs-auth").map((s) => s.name);
export type QueryFn = (args: { prompt: AsyncIterable<SDKUserMessage>; options: Options }) => QueryLike;
/** Extra query options per chat: Superconductor's MCP tools and system prompt. */
export type ExtraOptions = (chat: Chat, feature: Feature) => Partial<Options>;

/** How long a folder's command list is trusted (skills added on disk show up after this, or with a new session). */
const COMMANDS_TTL_MS = 5 * 60_000;

/** The commands worth offering: not internal ones, nor removed or renamed ones. */
export function chatCommands(list: SlashCommand[]): ChatCommand[] {
  const seen = new Set<string>();
  return list.flatMap((c) => {
    if (c.name.startsWith("_") || seen.has(c.name) || /^\((removed|deprecated)\)|^Renamed to /i.test(c.description)) return [];
    seen.add(c.name);
    return [{ name: c.name, description: c.description, ...(c.argumentHint ? { argumentHint: c.argumentHint } : {}) }];
  });
}

/** What marks an agent session as Superconductor's, for the user's hooks and scripts. */
export function superconductorEnv(feature: Feature, chat: Chat): Record<string, string> {
  return { SUPERCONDUCTOR: "1", DEVTOOLS_FEATURE: feature.name, ...(chat.repo ? { DEVTOOLS_REPO: chat.repo } : {}) };
}

export class ClaudeProvider implements AgentProvider {
  private query: QueryFn;
  private extras: ExtraOptions;
  private commandCache = new Map<string, { at: number; value: Promise<ChatCommand[]> }>();
  private modelList?: Promise<ModelOption[]>;

  /** A local LLM source this provider runs on, instead of Anthropic (see agents/local.ts). */
  private local?: LocalTarget;

  /** A session told how far along a limit of the plan is. */
  onLimit?: (l: PlanLimit) => void;

  constructor(query: QueryFn, extras: ExtraOptions = () => ({}), local?: LocalTarget) {
    this.query = query;
    this.extras = extras;
    this.local = local;
  }

  /**
   * The models Claude Code offers this login (its SDK's supportedModels), as
   * aliases and exact models; asked once (a session is started to ask, and
   * no message is sent), and the short built-in list if that fails.
   */
  models(): Promise<ModelOption[]> {
    if (this.local) {
      const local = this.local;
      // "default": the source's default model, named.
      return local.models().then((list) => [{ value: "default", label: `default (${local.defaultModel() ?? "none yet"})` }, ...list]);
    }
    this.modelList ??= (async () => {
      const inbox = new Inbox<SDKUserMessage>();
      const q = this.query({ prompt: inbox, options: { cwd: homedir() } });
      try {
        if (!q.supportedModels) return CLAUDE_MODELS;
        const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timed out")), 20_000));
        const list = (await Promise.race([q.supportedModels(), timeout])) as ClaudeModelInfo[];
        return list.length ? claudeModelOptions(list) : CLAUDE_MODELS;
      } finally {
        inbox.end();
        q.close();
      }
    })();
    const value = this.modelList;
    // A failure (offline, not logged in) is asked again next time; meanwhile the built-in list.
    return value.catch(() => {
      if (this.modelList === value) this.modelList = undefined;
      return CLAUDE_MODELS;
    });
  }

  /**
   * The slash commands for a folder. Without a running session there, a
   * session is started only to ask (no message is sent, so nothing is spent)
   * and closed again; it takes a fraction of a second.
   */
  commands(cwd: string): Promise<ChatCommand[]> {
    const hit = this.commandCache.get(cwd);
    if (hit && Date.now() - hit.at < COMMANDS_TTL_MS) return hit.value;
    const value = (async () => {
      const inbox = new Inbox<SDKUserMessage>();
      const q = this.query({ prompt: inbox, options: { cwd } });
      try {
        if (!q.supportedCommands) return [];
        const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timed out")), 15_000));
        return chatCommands(await Promise.race([q.supportedCommands(), timeout]));
      } finally {
        inbox.end();
        q.close();
      }
    })();
    this.commandCache.set(cwd, { at: Date.now(), value });
    value.catch(() => this.commandCache.delete(cwd));
    return value;
  }

  /**
   * What is used of the login's plan. A long-lived token (`claude setup-token`, in CLAUDE_CODE_OAUTH_TOKEN) runs agents but
   * is not told: Claude Code's own login is asked then, by leaving the variable out for that one question.
   */
  async planUsage(): Promise<PlanUsage> {
    if (this.local) return { limits: [], none: true };
    const { CLAUDE_CODE_OAUTH_TOKEN: token, ...own } = process.env;
    if (!token) return this.askPlan(own);
    if (!this.tokenUntold) {
      const said = await this.askPlan(process.env);
      if (!said.none) return said;
      this.tokenUntold = true;
    }
    const said = await this.askPlan(own);
    return said.none ? { limits: [], none: true, login: true, why: "CLAUDE_CODE_OAUTH_TOKEN is a token that is not told the plan's limits, and Claude Code has no subscription login of its own: run claude auth login in a terminal" } : said;
  }
  /** The token in the environment was asked with, and is not told. */
  private tokenUntold = false;

  /** A session is started only to ask, without tools, settings or hooks, and closed again; no message is sent. */
  private async askPlan(env: NodeJS.ProcessEnv): Promise<PlanUsage> {
    const inbox = new Inbox<SDKUserMessage>();
    const q = this.query({ prompt: inbox, options: { cwd: homedir(), env: { ...env, SUPERCONDUCTOR: "1" }, tools: [], settingSources: [], persistSession: false } });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const ask = q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET;
      if (!ask) return { limits: [], none: true };
      const timeout = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("timed out")), 20_000)));
      return claudeLimits(await Promise.race([ask.call(q, { skipBehaviors: true }), timeout]));
    } finally {
      clearTimeout(timer);
      inbox.end();
      q.close();
    }
  }

  /** A one-shot answer: no tools, no settings or hooks, nothing persisted; Haiku (a local source: its default model). */
  async ask(prompt: string, cwd: string, onUsage?: (u: TurnUsage) => void): Promise<string> {
    const localModel = this.local?.defaultModel();
    if (this.local && !localModel) throw new Error("No model to run: set the source's default model in Configure → Agents.");
    const inbox = new Inbox<SDKUserMessage>();
    inbox.push({ type: "user", message: { role: "user", content: prompt }, parent_tool_use_id: null });
    inbox.end();
    const q = this.query({
      prompt: inbox,
      options: {
        cwd,
        env: { ...process.env, SUPERCONDUCTOR: "1", ...(localModel ? this.local!.env(localModel) : {}) },
        model: localModel ?? "haiku",
        tools: [],
        maxTurns: 1,
        settingSources: [],
        persistSession: false,
      },
    });
    const timer = setTimeout(() => q.close(), ASK_TIMEOUT_MS);
    try {
      for await (const m of q) {
        if (m.type !== "result") continue;
        onUsage?.(resultTotals(m));
        if (m.subtype === "success" && !m.is_error) return m.result;
        throw new Error("errors" in m && m.errors?.length ? m.errors.join("; ") : `Claude stopped (${m.subtype}).`);
      }
      throw new Error("Claude gave no answer (timed out?).");
    } finally {
      clearTimeout(timer);
      q.close();
    }
  }

  start(chat: Chat, feature: Feature, host: AgentHost): AgentSession {
    const inbox = new Inbox<SDKUserMessage>();
    const extras = this.extras(chat, feature);
    const onLimit = this.local ? undefined : (l: PlanLimit) => this.onLimit?.(l);
    // On a local server: its model (the chat's, else the source's default) for everything Claude Code asks.
    const localModel = this.local ? (chat.model && chat.model !== "default" ? chat.model : this.local.defaultModel()) : undefined;
    if (this.local && !localModel) {
      setTimeout(() => host.ended("No model to run: the server listed none (is it reachable?). Pick a model, or set the source's default model in Configure → Agents."));
      return { send: () => {}, interrupt: async () => {}, configure: async () => {}, close: () => inbox.end() };
    }
    const q = this.query({
      prompt: inbox,
      options: {
        ...extras,
        cwd: chatCwd(chat, feature),
        // In someone else's branch, its .claude settings, hooks and .mcp.json are theirs: the main checkout's run instead.
        ...(othersBranchSource(chat, feature) ? { projectConfigRoot: othersBranchSource(chat, feature) } : {}),
        // Hooks and scripts can tell a Superconductor session (and which feature) from others: SUPERCONDUCTOR=1.
        env: { ...process.env, ...superconductorEnv(feature, chat), ...(localModel ? this.local!.env(localModel) : {}) },
        // A repo chat also reads the feature's files (brief, plan, its brief) one folder up; any chat, its linked features' folders.
        ...(chat.repo || extras.additionalDirectories?.length ? { additionalDirectories: [...(chat.repo ? [feature.folder] : []), ...(extras.additionalDirectories ?? [])] } : {}),
        resume: chat.sessionId,
        model: localModel ?? (chat.model === "default" ? undefined : chat.model),
        // Effort and adaptive thinking are Claude's; a local model gets neither.
        ...(this.local ? {} : { effort: chat.effort, thinking: { type: "adaptive" as const, display: "summarized" as const } }),
        permissionMode: chat.mode,
        // A wish's budget that is left stops the session there (the SDK counts spend since this query() began).
        ...budgetOption(host.budgetUsd?.()),
        allowDangerouslySkipPermissions: true, // lets the user switch to bypass mid-session
        includePartialMessages: true,
        canUseTool: canUseTool(host),
      },
    });
    // A live session knows its commands: keep the folder's list fresh for free.
    const cwd = chatCwd(chat, feature);
    void q
      .supportedCommands?.()
      .then((list) => this.commandCache.set(cwd, { at: Date.now(), value: Promise.resolve(chatCommands(list)) }))
      .catch(() => {});
    let closed = false;
    // Cost and model usage come as the session's running totals: a resumed one carries on from what the chat recorded.
    const subagents = new SubagentTracker((s) => host.subagent?.(s));
    void consume(q, host, chat.sessionId ? host.usageSoFar?.() : undefined, subagents, onLimit).then((error) => {
      if (!closed) host.ended(error);
    });
    return {
      send: (text) => inbox.push({ type: "user", message: { role: "user", content: text }, parent_tool_use_id: null }),
      steer: (text) => inbox.push({ type: "user", message: { role: "user", content: text }, parent_tool_use_id: null, priority: "next" }),
      interrupt: async () => void (await q.interrupt()),
      configure: async (patch) => {
        if (patch.model) await q.setModel(patch.model === "default" ? (this.local?.defaultModel() ?? undefined) : patch.model);
        if (patch.mode) await q.setPermissionMode(patch.mode);
        if (patch.effort && !this.local) await q.applyFlagSettings({ effortLevel: patch.effort });
      },
      mcpSignIn: async (server) => {
        if (!q.mcpAuthenticate) throw new Error("This Claude Code version cannot start an MCP sign-in from here; run /mcp in a terminal.");
        const r = await q.mcpAuthenticate(server);
        return { url: r?.authUrl, reconnect: r?.callbackExpected === false };
      },
      stopSubagent: async (id) => {
        const task = subagents.taskId(id);
        if (task) await q.stopTask?.(task);
      },
      mcpNeedsAuth: async () => needingAuth(await q.mcpServerStatus?.()),
      mcpReconnect: async (server) => void (await q.reconnectMcpServer?.(server)),
      close: () => {
        closed = true;
        inbox.end();
        q.close();
      },
    };
  }
}

/** The SDK's maxBudgetUsd for a budget that is left (never nothing at all: a spent budget stops the session at once). */
export const budgetOption = (left: number | undefined): { maxBudgetUsd?: number } => (left === undefined ? {} : { maxBudgetUsd: Math.max(0.01, Math.round(left * 100) / 100) });

/** Reads the session's messages until the process ends; resolves with an error message if it failed. */
async function consume(q: QueryLike, host: AgentHost, usageBefore?: TurnUsage, subagents?: SubagentTracker, onLimit?: (l: PlanLimit) => void): Promise<string | undefined> {
  let draft: { kind: "text" | "thinking"; text: string } | undefined;
  let totals = usageBefore;
  // This turn's sign of the usage limit: the SDK's rejection (with when it resets), or a reply marked as one.
  let limit: { resetsAt?: number } | undefined;
  let told: PlanLimit | undefined;
  try {
    for await (const m of q) {
      // Subagents' own messages stay out of the main transcript; their report comes back as the Agent tool's
      // result. They are read for what the Agents overview shows: the model, the context, the end.
      if ("parent_tool_use_id" in m && m.parent_tool_use_id) {
        subagents?.sidechain(m as SubagentMessage);
        continue;
      }
      if (m.type === "system") subagents?.system(m as SubagentMessage);
      switch (m.type) {
        case "system":
          if (m.subtype === "init") {
            host.sessionId(m.session_id);
            host.mcpNeedsAuth?.(needingAuth(m.mcp_servers));
            if (m.mcp_servers?.some((s) => s.status === "pending")) void settleMcp(q, host);
          }
          break;
        case "stream_event": {
          const ev = m.event;
          if (ev.type === "content_block_start" && (ev.content_block.type === "text" || ev.content_block.type === "thinking")) {
            draft = { kind: ev.content_block.type, text: "" };
          } else if (ev.type === "content_block_delta" && draft) {
            if (ev.delta.type === "text_delta") draft.text += ev.delta.text;
            else if (ev.delta.type === "thinking_delta") draft.text += ev.delta.thinking;
            else break;
            host.draft(draft.kind, draft.text);
          }
          break;
        }
        case "rate_limit_event":
          told = claudeLimitEvent(m.rate_limit_info);
          if (told) onLimit?.(told);
          if (m.rate_limit_info.status === "rejected") limit = { resetsAt: epochMs(m.rate_limit_info.resetsAt) };
          break;
        case "assistant":
          draft = undefined;
          if (m.error === "rate_limit") limit ??= {};
          m.message.content.forEach((b, i) => {
            const id = `${m.uuid}:${i}`;
            if (b.type === "text" && b.text) host.text(id, b.text);
            else if (b.type === "thinking" && b.thinking) host.thinking(id, b.thinking);
            else if (b.type === "tool_use") {
              subagents?.toolUse(b.id, b.name, b.input);
              host.tool(b.id, b.name, b.input);
            }
          });
          break;
        case "user": {
          const content = m.message.content;
          if (typeof content === "string") break;
          for (const b of content) {
            if (b.type === "tool_result") host.toolResult(b.tool_use_id, clip(resultText(b.content)), Boolean(b.is_error));
          }
          break;
        }
        case "result": {
          draft = undefined;
          const ok = m.subtype === "success" && !m.is_error;
          const error = ok ? undefined : m.subtype === "error_max_budget_usd" ? "Stopped: its budget ran out." : m.subtype === "success" ? m.result : m.errors?.join("\n") || m.subtype;
          // A crash or startup error may carry zeroed totals: they count as nothing, and the totals stand.
          const now = resultTotals(m);
          const zeroed = !now.costUsd && !now.models;
          const usage = zeroed ? {} : usageDelta(totals, now);
          if (!zeroed) totals = now;
          const quota = ok ? undefined : quotaOf(limit, error);
          limit = undefined;
          host.turnEnd({ ok, durationMs: m.duration_ms, turns: m.num_turns, error, ...(quota ? { quota } : {}), ...usage });
          break;
        }
      }
    }
    return undefined;
  } catch (e) {
    return errorText(e);
  }
}

/** The SDK's reset time (unix seconds; milliseconds taken as they are). */
const epochMs = (t: number | undefined): number | undefined => (typeof t === "number" && t > 0 ? (t < 1e12 ? t * 1000 : t) : undefined);

/**
 * A failed turn that was the usage limit: the SDK said so (a rejection, a reply marked rate_limit), or its error reads
 * like it ("You've hit your 5-hour limit · resets 3:30am (Europe/Oslo)"). When it resets: the SDK's time, else the
 * one the error names.
 */
export function quotaOf(limit: { resetsAt?: number } | undefined, error: string | undefined, now = Date.now()): { resetsAt?: number } | undefined {
  if (!limit && !isQuotaText(error)) return undefined;
  const resetsAt = limit?.resetsAt ?? (error ? parseResetsAt(error, now) : undefined);
  return resetsAt ? { resetsAt } : {};
}

/**
 * A result message's running totals for the session: total_cost_usd and modelUsage are cumulative per
 * query() (see the SDK's SDKResultMessage), so each turn's own share is the difference (usageDelta).
 */
export function resultTotals(m: { total_cost_usd?: number; modelUsage?: Record<string, { inputTokens: number; outputTokens: number; cacheReadInputTokens: number; cacheCreationInputTokens: number; costUSD: number }> }): TurnUsage {
  const models: Record<string, ModelUse> = {};
  for (const [name, u] of Object.entries(m.modelUsage ?? {})) {
    models[name] = { costUsd: u.costUSD ?? 0, tokens: { input: u.inputTokens ?? 0, output: u.outputTokens ?? 0, cacheRead: u.cacheReadInputTokens ?? 0, cacheWrite: u.cacheCreationInputTokens ?? 0 } };
  }
  const tokens = Object.values(models).reduce((t, x) => ({ input: t.input + x.tokens.input, output: t.output + x.tokens.output, cacheRead: t.cacheRead + x.tokens.cacheRead, cacheWrite: t.cacheWrite + x.tokens.cacheWrite }), { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
  return {
    ...(typeof m.total_cost_usd === "number" ? { costUsd: m.total_cost_usd } : {}),
    ...(Object.keys(models).length ? { models, tokens } : {}),
  };
}

/** Servers still connecting at the start of a turn may turn out to need signing in: asked again until they settle (a minute at most). */
async function settleMcp(q: QueryLike, host: AgentHost): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    const list = await q.mcpServerStatus?.().catch(() => undefined);
    if (!list) return;
    host.mcpNeedsAuth?.(needingAuth(list));
    if (!list.some((s) => s.status === "pending")) return;
  }
}

function canUseTool(host: AgentHost): CanUseTool {
  return async (tool, input, { signal, suggestions, decisionReason }): Promise<PermissionResult> => {
    // Superconductor's own tools only read the diff or write review comments.
    if (tool.startsWith("mcp__superconductor__")) return { behavior: "allow", updatedInput: input };
    if (tool === "AskUserQuestion") {
      const answer = await host.askQuestions((input.questions ?? []) as Question[], signal);
      if (answer && "repliedInChat" in answer) {
        return {
          behavior: "deny",
          message: `The user did not pick an option and replied instead: ${JSON.stringify(answer.repliedInChat)}`,
        };
      }
      return answer
        ? { behavior: "allow", updatedInput: { ...input, answers: answer } }
        : { behavior: "deny", message: "The user dismissed the question without answering." };
    }
    const answer = await host.askPermission(tool, input, signal, decisionReason);
    if (answer === "deny") return { behavior: "deny", message: "The user said no." };
    return {
      behavior: "allow",
      updatedInput: input,
      ...(answer === "always" && suggestions ? { updatedPermissions: suggestions } : {}),
    };
  };
}

function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((c) => (c?.type === "text" ? c.text : c?.type === "image" ? "[image]" : "")).join("\n");
  }
  return content == null ? "" : JSON.stringify(content);
}

/** An async iterable that is fed by push() and finished by end(). */
export class Inbox<T> implements AsyncIterable<T> {
  private items: T[] = [];
  private waiting: ((r: IteratorResult<T>) => void) | null = null;
  private ended = false;

  push(item: T): void {
    if (this.ended) return;
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = null;
      w({ value: item, done: false });
    } else {
      this.items.push(item);
    }
  }

  end(): void {
    this.ended = true;
    this.waiting?.({ value: undefined, done: true });
    this.waiting = null;
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => {
        if (this.items.length) return Promise.resolve({ value: this.items.shift()!, done: false });
        if (this.ended) return Promise.resolve({ value: undefined, done: true });
        return new Promise((r) => (this.waiting = r));
      },
    };
  }
}
