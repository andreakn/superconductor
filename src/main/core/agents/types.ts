// The seam between Superconductor's chat engine and a coding agent (Claude Code,
// GitHub Copilot). The engine owns transcripts, queueing, approvals and
// questions; an agent adapter only translates its SDK to these calls.
import type { Chat, ChatCommand, Effort, Mode, Model, ModelOption, Question } from "../../../shared/chat.ts";
import type { TurnUsage } from "../../../shared/linernotes.ts";
import type { Subagent } from "../../../shared/subagents.ts";
import type { Feature } from "../../../shared/types.ts";

export type PermissionAnswer = "allow" | "always" | "deny";
/** answers by question text; or the user typed a reply in the chat instead; or dismissed (null). */
export type QuestionAnswer = Record<string, string> | { repliedInChat: string } | null;

/** What an agent session reports to the chat engine. */
export interface AgentHost {
  /** The agent's own session id, kept for resuming after a restart. */
  sessionId(id: string): void;
  /** Streaming text or thinking so far (the whole block, not a delta). */
  draft(kind: "text" | "thinking", text: string): void;
  text(id: string, text: string): void;
  thinking(id: string, text: string): void;
  tool(id: string, name: string, input: unknown): void;
  toolResult(id: string, content: string, isError: boolean): void;
  /**
   * The turn is over (also after an interrupt), with what this turn used when the agent reports it. `quota`: it
   * failed on the agent's usage limit, which resets at `resetsAt` (epoch ms) when the agent says.
   */
  turnEnd(r: { ok: boolean; durationMs: number; turns: number; error?: string; quota?: { resetsAt?: number } } & TurnUsage): void;
  /** What the chat's turns recorded so far since it last started over: a resumed Claude session's running totals start from there. */
  usageSoFar?(): TurnUsage;
  /** The most the session may spend, in dollars, when it starts (a wish's budget that is left); none: no cap. */
  budgetUsd?(): number | undefined;
  /** The session died; it is started again on the next message. */
  ended(error?: string): void;
  /** Shows an approval card; resolves when the user answers (deny if the session ends). */
  /** `reason`: why the agent asks (a hook's or a rule's explanation), when it says. */
  askPermission(tool: string, input: unknown, signal?: AbortSignal, reason?: string): Promise<PermissionAnswer>;
  /** Shows a question card; resolves when the user answers. */
  askQuestions(questions: Question[], signal?: AbortSignal): Promise<QuestionAnswer>;
  /** The session's MCP servers that need the user to sign in (reported when the session starts or a turn begins). */
  mcpNeedsAuth?(servers: string[]): void;
  /** A subagent started, made progress or ended (the whole subagent each time). Their own messages stay out of the transcript. */
  subagent?(s: Subagent): void;
  /** The agent could not resume the chat's earlier session and started a new one, without the conversation so far. */
  resumeFailed?(reason: string): void;
}

export interface AgentSession {
  send(text: string): void;
  /** Hands a message to the running turn, read at the agent's next step (or as a turn of its own right after). */
  steer?(text: string): void;
  interrupt(): Promise<void>;
  configure(patch: { model?: Model; effort?: Effort; mode?: Mode }): Promise<void>;
  close(): void;
  /**
   * Starts the agent's own sign-in to an MCP server: the page to open in the
   * browser, and whether the agent must be told to reconnect afterwards (it
   * cannot see the sign-in finish, e.g. a claude.ai connector). The agent
   * keeps the tokens; Superconductor never sees them.
   */
  mcpSignIn?(server: string): Promise<{ url?: string; reconnect: boolean }>;
  /** The MCP servers that still need signing in. */
  mcpNeedsAuth?(): Promise<string[]>;
  mcpReconnect?(server: string): Promise<void>;
  /** Stops one running subagent, leaving the chat's own turn going. */
  stopSubagent?(id: string): Promise<void>;
}

export interface AgentProvider {
  start(chat: Chat, feature: Feature, host: AgentHost): AgentSession;
  models(): Promise<ModelOption[]>;
  /** The slash commands a session working in `cwd` offers (none where the agent cannot list them). */
  commands?(cwd: string): Promise<ChatCommand[]>;
  /**
   * One question, one answer, outside any chat: no tools, nothing kept, on a small model where the
   * agent has one. For short jobs Superconductor needs words for (a feature's blurb, a liner note's summary),
   * under the user's own login. `onUsage` hears what it used, when the agent reports it.
   */
  ask?(prompt: string, cwd: string, onUsage?: (u: TurnUsage) => void): Promise<string>;
}

/** How long a one-shot `ask` may take. */
export const ASK_TIMEOUT_MS = 90_000;

/** Where a chat's agent works: its repo's worktree, or the feature folder for the central chat. */
export function chatCwd(chat: Chat, feature: Feature): string {
  return (chat.repo && feature.repos.find((r) => r.name === chat.repo)?.path) || feature.folder;
}

/**
 * The repo's main checkout, when a chat works in a branch someone else wrote (a taken-over PR of theirs): its own
 * agent settings, hooks and MCP servers are not run, the main checkout's are (decision 416). Undefined otherwise.
 * A central chat works in the feature folder, above the worktrees, so no branch's settings reach it.
 */
export function othersBranchSource(chat: Chat, feature: Feature): string | undefined {
  const r = chat.repo ? feature.repos.find((x) => x.name === chat.repo) : undefined;
  return r?.adopted?.byOther ? r.source : undefined;
}

export const MAX_RESULT_CHARS = 20_000;

export function clip(s: string): string {
  return s.length > MAX_RESULT_CHARS ? `${s.slice(0, MAX_RESULT_CHARS)}\n… (${s.length - MAX_RESULT_CHARS} more characters)` : s;
}

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
