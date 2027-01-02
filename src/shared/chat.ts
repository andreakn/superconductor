// The chat transcript format. The main process turns SDK messages into these
// events, saves the lasting ones as JSONL, and the renderer folds them into
// items with `applyEvent`. One format for live streaming and for replay.
import type { QuotaStop } from "./quota.ts";
import type { TurnUsage } from "./linernotes.ts";
import type { SiteScope } from "./pageurls.ts";

/** Which coding agent runs a chat. */
/**
 * Who runs a chat: Claude Code, GitHub Copilot, or a local LLM source ("local:<id>", configured in
 * this machine's superconductor.local.json), run by Claude Code against that server.
 */
export type Agent = "claude" | "copilot" | `local:${string}` | `acp:${string}`;
export type BuiltinAgent = "claude" | "copilot";
export const AGENTS: { value: Agent; label: string }[] = [
  { value: "claude", label: "Claude Code" },
  { value: "copilot", label: "GitHub Copilot" },
];
/** A local LLM source as the window needs it to offer it. */
export type LocalLlmChoice = { id: string; name: string };
export const localAgent = (id: string): Agent => `local:${id}`;
export const localIdOf = (agent: Agent | undefined): string | null => (agent?.startsWith("local:") ? agent.slice(6) : null);
/** An ACP agent (Agent Client Protocol: Copilot CLI, OpenCode, Gemini CLI…) as the window needs it to offer it. */
export type AcpAgentChoice = { id: string; name: string };
export const acpAgent = (id: string): Agent => `acp:${id}`;
export const acpIdOf = (agent: Agent | undefined): string | null => (agent?.startsWith("acp:") ? agent.slice(4) : null);
/** Every agent this machine has: Claude Code, GitHub Copilot, the local LLM sources, then the ACP agents. */
export const agentChoices = (locals: LocalLlmChoice[] = [], acps: AcpAgentChoice[] = []): { value: Agent; label: string }[] => [
  ...AGENTS,
  ...locals.map((l) => ({ value: localAgent(l.id), label: l.name || l.id })),
  ...acps.map((a) => ({ value: acpAgent(a.id), label: a.name || a.id })),
];
/** Whether the agent takes an effort: Claude Code's and Copilot's models do; a local model or an ACP agent has none. */
export const hasEffort = (agent: Agent | undefined): boolean => !localIdOf(agent) && !acpIdOf(agent);
/**
 * How an agent knows Superconductor's tools: Claude's MCP names (a local LLM runs on Claude Code), Copilot's
 * own tools, or an ACP agent's MCP server "superconductor", whose tools each agent names its own way.
 */
export type ToolFlavor = BuiltinAgent | "acp";
export const toolFlavor = (agent: Agent | undefined): ToolFlavor => (agent === "copilot" ? "copilot" : acpIdOf(agent) ? "acp" : "claude");
/** An agent's name in a sentence ("Claude asks", "Copilot is done", "Ollama (gpu) is done", "OpenCode is done"). */
export function agentShortName(agent: Agent | undefined, locals: LocalLlmChoice[] = [], acps: AcpAgentChoice[] = []): string {
  const id = localIdOf(agent);
  if (id) return locals.find((l) => l.id === id)?.name || id;
  const acp = acpIdOf(agent);
  if (acp) return acps.find((a) => a.id === acp)?.name || acp;
  return agent === "copilot" ? "Copilot" : "Claude";
}

/** "default", or a model id/alias the chat's agent understands. */
export type Model = string;
/** A slash command a chat's agent offers (a skill, a project command, one of Claude Code's own). */
export type ChatCommand = { name: string; description: string; argumentHint?: string };

/** A model to pick. `group`: which list it is shown under (none: on its own, first). */
export type ModelOption = { value: Model; label: string; efforts?: Effort[]; group?: string };

/** One of Claude Code's models as its SDK lists them (supportedModels). */
export type ClaudeModelInfo = { value: string; resolvedModel?: string; displayName: string; description?: string; supportedEffortLevels?: string[] };

export const LATEST_GROUP = "Latest of each kind";
export const EXACT_GROUP = "Exact models";

/**
 * Claude Code's models to pick from: its default first; the kinds that
 * follow new releases ("opus" is the newest Opus, now Opus 5.5); and every
 * exact model, which stays as it is (claude-opus-5-5).
 */
export function claudeModelOptions(list: ClaudeModelInfo[]): ModelOption[] {
  const efforts = (m: ClaudeModelInfo) => {
    const e = (m.supportedEffortLevels ?? []).filter((x): x is Effort => (EFFORTS as string[]).includes(x));
    return e.length ? { efforts: e } : {};
  };
  // What a model is called: an alias by the model it stands for now.
  const nameOf = (m: ClaudeModelInfo) => (m.value === "default" ? (m.description?.split(" · ")[0] ?? m.resolvedModel ?? "") : m.displayName);
  const out: ModelOption[] = [];
  const def = list.find((m) => m.value === "default");
  out.push({ value: "default", label: def && nameOf(def) ? `Default (now ${nameOf(def)})` : "Default model", ...(def ? efforts(def) : {}) });
  for (const m of list) {
    if (m.value === "default" || m.value.startsWith("claude-")) continue;
    out.push({ value: m.value, label: `${m.value[0].toUpperCase()}${m.value.slice(1)}: latest (now ${m.displayName})`, group: LATEST_GROUP, ...efforts(m) });
  }
  const exact = new Set<string>();
  for (const m of list) {
    const id = m.value.startsWith("claude-") ? m.value : m.resolvedModel;
    if (!id || exact.has(id)) continue;
    exact.add(id);
    out.push({ value: id, label: `${nameOf(m)} · ${id}`, group: EXACT_GROUP, ...efforts(m) });
  }
  return out;
}
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";
export type Mode = "default" | "acceptEdits" | "plan" | "bypassPermissions";

/** Claude Code's model aliases. Copilot's come from the user's plan at runtime. */
export const CLAUDE_MODELS: ModelOption[] = [
  { value: "default", label: "Default model" },
  { value: "opus", label: "Opus" },
  { value: "sonnet", label: "Sonnet" },
  { value: "haiku", label: "Haiku" },
];
export const EFFORTS: Effort[] = ["low", "medium", "high", "xhigh", "max"];

/** A model and how hard it thinks. */
export type ModelChoice = { model: Model; effort?: Effort };

/**
 * An agent profile: how much model a feature gets ("easy", "hard",
 * "critical"…). Per provider, the model the feature's conductor (central
 * chat) starts on, and the one its repo chats start on. Absent: the agent's
 * default.
 */
export type AgentProfile = { name: string; models: Partial<Record<Agent, { feature?: ModelChoice; repo?: ModelChoice }>> };

/** The profiles until the user sets their own (Copilot's models depend on the plan, so it keeps its default). */
export const DEFAULT_PROFILES: AgentProfile[] = [
  { name: "easy", models: { claude: { feature: { model: "sonnet", effort: "medium" }, repo: { model: "haiku", effort: "medium" } } } },
  { name: "hard", models: { claude: { feature: { model: "opus", effort: "high" }, repo: { model: "sonnet", effort: "high" } } } },
  { name: "critical", models: { claude: { feature: { model: "opus", effort: "max" }, repo: { model: "opus", effort: "xhigh" } } } },
];

/**
 * The profile a feature starts on unless one is picked: the setting's default profile (if it still exists),
 * else the first. Make music opens on it every time, and wishes' features get it.
 */
export function defaultProfileName(profiles: AgentProfile[], defaultProfile: string | undefined): string | undefined {
  return profiles.find((p) => p.name === defaultProfile)?.name ?? profiles[0]?.name;
}

/** The model a new chat starts on under a profile: the conductor's (no repo) or a repo chat's, for its agent. */
export function profileModel(profiles: AgentProfile[], name: string | undefined, agent: Agent, repo?: string): ModelChoice | undefined {
  const p = name ? profiles.find((x) => x.name === name) : undefined;
  return p?.models[agent]?.[repo ? "repo" : "feature"];
}
export const MODES: { value: Mode; label: string; hint: string }[] = [
  { value: "default", label: "Ask before acting", hint: "Asks before edits and commands (reading files in the feature is free)." },
  { value: "acceptEdits", label: "Accept edits", hint: "File edits inside the feature go through; commands, web and MCP tools ask." },
  { value: "plan", label: "Plan only", hint: "The agent plans and reads, and changes nothing." },
  { value: "bypassPermissions", label: "Bypass permissions", hint: "Never asks (as in Conductor). The worktree isolates git work, not your machine." },
];

/** How a chat's conversation was carried on: rewound to a turn, forked from another feature's, or switched to another agent. */
export type ContinuedHow = "rewind" | "fork" | "switch";
/** Whether what came above a `continued` marker is this chat's own (a rewind, a switch of agent), not another feature's (an Encore, a fork). */
export const keepsOwnPast = (how: ContinuedHow | undefined): boolean => how === "rewind" || how === "switch";

export type Chat = {
  id: string;
  featureId: string;
  /** Missing on chats from before Copilot support: those are Claude. */
  agent?: Agent;
  /** A repo chat works in that repo's worktree; without it, the chat is the feature's central chat (the feature folder). */
  repo?: string;
  /** A repo's lessons chat (its Lessons tab): tweaks the repo's Coda lessons, apart from the feature's work. */
  lessons?: true;
  /** A Coda run's chat: nobody watches it, so it answers its own requests (reads and lesson tools yes, the rest no). */
  coda?: true;
  /** An audition's chat: it reviews a PR read-only, so it answers its own requests (reads and its review tools yes, the rest no). */
  audition?: true;
  title: string;
  /** The agent's session id, set once the first turn starts; used to resume. */
  sessionId?: string;
  model: Model;
  effort: Effort;
  mode: Mode;
  createdAt: string;
  /** Its last turn ended on the agent's usage limit, and nothing was sent to it since (core/quotaresume.ts resumes it). */
  quotaStop?: QuotaStop;
  /**
   * The conversation before this chat's current session, as markdown (a path in the feature folder): set when the
   * chat was rewound to a turn or forked from another feature's, so the agent (a new session) can read it.
   */
  history?: string;
  /**
   * The chat was rewound, and it can be undone until its next message (Chats.undoRewind): the turn it went back to,
   * the repos that went back (their state before it is a checkpoint, `undo`), the last event kept, and the session
   * and history it had before.
   */
  rewound?: { turn: number; at: string; repos: string[]; keptId: string; sessionId?: string; history?: string };
};

/** Events that are saved and replayed. */
export type LastingEvent =
  /** `by`: the user's own prompt, or Superconductor's cue (coordination, wishes, autopilot, PR and CI messages…). Absent on older transcripts: see isCue. */
  | { t: "user"; id: string; text: string; at: string; by?: "you" | "superconductor" }
  | { t: "text"; id: string; text: string }
  | { t: "thinking"; id: string; text: string }
  | { t: "tool"; id: string; name: string; input: unknown }
  | { t: "tool_result"; id: string; content: string; isError: boolean }
  | { t: "permission"; id: string; tool: string; input: unknown; /** Why it is asked (a hook's reason, a rule), when the agent says. */ reason?: string; /** Asked every time: no "Always allow". */ once?: boolean }
  | { t: "permission_answer"; id: string; allowed: boolean }
  | { t: "question"; id: string; questions: Question[] }
  /** null: the user dismissed the questions or replied in the chat instead. */
  | { t: "question_answer"; id: string; answers: Record<string, string> | null }
  /** The agent suggests repos to add to the feature; the user confirms, corrects or declines. */
  | { t: "proposal"; id: string; repos: { name: string; reason: string }[] }
  | { t: "proposal_answer"; id: string; added: string[]; declined: string[]; failed?: string[] }
  /** Screenshot or ReadPage was asked for an external page (`url`) on a site (origin) agents may not open yet: the user decides. */
  | { t: "site_ask"; id: string; site: string; url: string }
  /** The user's answer: allowed for the feature or a repo, or null (not allowed; not remembered). */
  | { t: "site_answer"; id: string; scope: SiteScope | null }
  /** A turn's end, with what it used when the agent says (this turn's share, not the session's running total). */
  /** `quota`: it ended on the agent's usage limit, which resets then (ISO) when the agent said (see shared/quota.ts). */
  | ({ t: "result"; id: string; ok: boolean; durationMs: number; turns: number; error?: string; /** The user paused everything: it is told to carry on later. */ paused?: true; quota?: { resetsAt?: string }; at?: string } & TurnUsage)
  | { t: "error"; id: string; text: string }
  /**
   * Above here: the conversation in the archived feature this one continues; the agent starts a new session.
   * `how`: "rewind", the chat was rewound to turn `turn` (it is still the same feature's); "fork", a new feature
   * forked from `from` at turn `turn`. `archivedAt` is then when that happened.
   */
  /** `how`: "switch" is the same chat carried on by another agent (`agent`: the one it had), after a usage limit stopped it. */
  | { t: "continued"; id: string; from: string; archivedAt: string; history?: string; how?: ContinuedHow; turn?: number; agent?: Agent; at?: string }
  /**
   * The worktrees were saved as turn `n` here (core/checkpoints.ts: refs/devtools/turns/<chat>/<n>): after a turn's
   * result, or before the first message. `n` is the number of turns (results) the chat had then.
   */
  | { t: "checkpoint"; id: string; n: number; at?: string };

/** Events that only matter while the app is open. */
export type LiveEvent =
  | { t: "draft"; kind: "text" | "thinking"; text: string }
  | { t: "draft_clear" }
  | { t: "status"; running: boolean; queued: string[] }
  /** The session's MCP servers that need the user to sign in (the agent's own OAuth; Superconductor only opens the page). */
  | { t: "mcp_auth"; servers: McpSignIn[] };

/** An MCP server that needs signing in: `waiting` once its sign-in page was opened, until the agent reconnects it. */
export type McpSignIn = { name: string; waiting?: boolean };

export type ChatEvent = LastingEvent | LiveEvent;

/** Saved events carry the time they happened (older transcripts may not). */
export const eventTime = (e: ChatEvent): string | undefined => (e as { at?: string }).at;

/** One question from Claude Code's AskUserQuestion tool. */
export type Question = {
  question: string;
  header: string;
  options: { label: string; description: string }[];
  multiSelect: boolean;
};

export type ChatItem =
  | { kind: "user"; id: string; text: string }
  | { kind: "continued"; id: string; from: string; archivedAt: string; history?: string; how?: ContinuedHow; turn?: number; agent?: Agent }
  | { kind: "text"; id: string; text: string }
  | { kind: "thinking"; id: string; text: string }
  | { kind: "tool"; id: string; name: string; input: unknown; result?: { content: string; isError: boolean } }
  | { kind: "permission"; id: string; tool: string; input: unknown; reason?: string; once?: boolean; answer?: boolean }
  | { kind: "question"; id: string; questions: Question[]; answered: boolean; answers: Record<string, string> | null }
  | {
      kind: "proposal";
      id: string;
      repos: { name: string; reason: string }[];
      answer?: { added: string[]; declined: string[]; failed?: string[] };
    }
  | { kind: "site_ask"; id: string; site: string; url: string; answered?: boolean; answer?: SiteScope | null }
  | { kind: "result"; id: string; ok: boolean; durationMs: number; turns: number; error?: string; paused?: true }
  | { kind: "error"; id: string; text: string };

export type ChatView = {
  items: ChatItem[];
  draft?: { kind: "text" | "thinking"; text: string };
  running: boolean;
  queued: string[];
  mcpAuth?: McpSignIn[];
};

export const emptyView = (): ChatView => ({ items: [], running: false, queued: [] });

export function applyEvent(v: ChatView, e: ChatEvent): ChatView {
  switch (e.t) {
    case "user":
      return { ...v, items: [...v.items, { kind: "user", id: e.id, text: e.text }] };
    case "text":
    case "thinking":
      return { ...v, draft: undefined, items: upsert(v.items, { kind: e.t, id: e.id, text: e.text }) };
    case "tool":
      return { ...v, items: upsert(v.items, { kind: "tool", id: e.id, name: e.name, input: e.input }) };
    case "tool_result":
      return {
        ...v,
        items: v.items.map((i) =>
          i.kind === "tool" && i.id === e.id ? { ...i, result: { content: e.content, isError: e.isError } } : i,
        ),
      };
    case "permission":
      return { ...v, items: upsert(v.items, { kind: "permission", id: e.id, tool: e.tool, input: e.input, ...(e.reason ? { reason: e.reason } : {}), ...(e.once ? { once: true } : {}) }) };
    case "continued":
      return {
        ...v,
        items: [
          ...v.items,
          { kind: "continued", id: e.id, from: e.from, archivedAt: e.archivedAt, ...(e.history ? { history: e.history } : {}), ...(e.how ? { how: e.how } : {}), ...(e.turn !== undefined ? { turn: e.turn } : {}), ...(e.agent ? { agent: e.agent } : {}) },
        ],
      };
    case "checkpoint":
      return v;
    case "permission_answer":
      return {
        ...v,
        items: v.items.map((i) => (i.kind === "permission" && i.id === e.id ? { ...i, answer: e.allowed } : i)),
      };
    case "question":
      return {
        ...v,
        items: upsert(v.items, { kind: "question", id: e.id, questions: e.questions, answered: false, answers: null }),
      };
    case "proposal":
      return { ...v, items: upsert(v.items, { kind: "proposal", id: e.id, repos: e.repos }) };
    case "proposal_answer":
      return {
        ...v,
        items: v.items.map((i) =>
          i.kind === "proposal" && i.id === e.id ? { ...i, answer: { added: e.added, declined: e.declined, failed: e.failed } } : i,
        ),
      };
    case "site_ask":
      return { ...v, items: upsert(v.items, { kind: "site_ask", id: e.id, site: e.site, url: e.url }) };
    case "site_answer":
      return { ...v, items: v.items.map((i) => (i.kind === "site_ask" && i.id === e.id ? { ...i, answered: true, answer: e.scope } : i)) };
    case "question_answer":
      return {
        ...v,
        items: v.items.map((i) => (i.kind === "question" && i.id === e.id ? { ...i, answered: true, answers: e.answers } : i)),
      };
    case "result":
      return {
        ...v,
        draft: undefined,
        items: [
          ...v.items,
          { kind: "result", id: e.id, ok: e.ok, durationMs: e.durationMs, turns: e.turns, ...(e.error ? { error: e.error } : {}), ...(e.paused ? { paused: true as const } : {}) },
        ],
      };
    case "error":
      return { ...v, draft: undefined, items: [...v.items, { kind: "error", id: e.id, text: e.text }] };
    case "draft":
      return { ...v, draft: { kind: e.kind, text: e.text } };
    case "draft_clear":
      return { ...v, draft: undefined };
    case "status":
      return { ...v, running: e.running, queued: e.queued };
    case "mcp_auth":
      return { ...v, mcpAuth: e.servers };
  }
}

function upsert(items: ChatItem[], item: ChatItem): ChatItem[] {
  const i = items.findIndex((x) => x.id === item.id && x.kind === item.kind);
  if (i < 0) return [...items, item];
  const copy = items.slice();
  copy[i] = item;
  return copy;
}

/**
 * What a shell command does that is worth a second look before allowing it,
 * found anywhere in it (also inside a script it writes and runs): so a long
 * command that commits, pushes or posts says so on its first line.
 */
export function shellEffects(command: string): string[] {
  const has = (re: RegExp) => re.test(command);
  const git = (verb: string) => new RegExp(`\\bgit\\b(?:\\s+-{1,2}[^\\s]+(?:\\s+[^-\\s][^\\s]*)?)*\\s+${verb}\\b`);
  return [
    has(git("commit")) && "commits",
    has(git("push")) && "pushes",
    (has(git("reset\\s+--hard")) || has(git("checkout\\s+--?\\s")) || has(git("clean\\s+-[a-z]*f"))) && "discards changes",
    has(/\bgh\s+pr\s+(create|merge|close|comment|review|edit)\b/) && "changes a PR",
    has(/\bgh\s+api\b[^\n]*(\s-f\s|\s-F\s|--field|--raw-field|-X\s*(POST|PATCH|PUT|DELETE)|--method\s+(POST|PATCH|PUT|DELETE))/) && "posts to GitHub",
    has(/\brm\s+-[a-zA-Z]*[rf]/) && "deletes files",
    has(/\b(kubectl|helm)\s+(apply|delete|rollout|scale|patch|edit|set)\b/) && "changes a cluster",
    has(/\bcurl\b[^\n]*(-X\s*(POST|PUT|PATCH|DELETE)|\s-d\s|--data)/) && "sends data",
  ].filter((x): x is string => Boolean(x));
}

/**
 * A finished conversation: permissions, questions, repo proposals and site asks
 * still open when it ended are closed, so nothing in it looks answerable.
 */
export function closeOpen(events: LastingEvent[]): LastingEvent[] {
  const answered = new Set(
    events.flatMap((e) => (e.t === "permission_answer" || e.t === "question_answer" || e.t === "proposal_answer" || e.t === "site_answer" ? [e.id] : [])),
  );
  const closing = events.flatMap((e): LastingEvent[] =>
    answered.has(e.id)
      ? []
      : e.t === "permission"
        ? [{ t: "permission_answer", id: e.id, allowed: false }]
        : e.t === "question"
          ? [{ t: "question_answer", id: e.id, answers: null }]
          : e.t === "proposal"
            ? [{ t: "proposal_answer", id: e.id, added: [], declined: [] }]
            : e.t === "site_ask"
              ? [{ t: "site_answer", id: e.id, scope: null }]
              : [],
  );
  return [...events, ...closing];
}

/** What a chat shows besides the conversation itself (which is always shown). */
export type ChatShow = { notes: boolean; thinking: boolean; tools: boolean };
export const SHOW_ALL: ChatShow = { notes: true, thinking: true, tools: true };

/** Steps of a finished turn that are not shown: a line to open them. `turn` names the turn (its first item). */
export type HiddenSteps = { kind: "hidden"; id: string; turn: string; notes: number; thinking: number; tools: number };

/**
 * The items to show. Always: what the user wrote, each finished turn's last
 * message (its answer), and everything that needs the user or says what
 * happened (questions, permissions, proposals, errors, results). The agent's
 * other messages (progress notes), its thinking and its tool calls only as
 * `show` says; what a finished turn hides is summed up in one line, which
 * opens that turn (`open`). A running turn hides them without a line: the
 * working indicator says what it is doing.
 */
export function visibleItems(items: ChatItem[], running: boolean, show: ChatShow, open: Set<string> = new Set()): (ChatItem | HiddenSteps)[] {
  if (show.notes && show.thinking && show.tools) return items;
  // Turns: from a user message to the next one (the first may start without one).
  const turns: ChatItem[][] = [];
  for (const it of items) {
    if (it.kind === "user" || !turns.length) turns.push([]);
    turns.at(-1)!.push(it);
  }
  const out: (ChatItem | HiddenSteps)[] = [];
  turns.forEach((turn, n) => {
    const key = `${turn[0].kind}:${turn[0].id}`;
    const live = running && n === turns.length - 1;
    if (open.has(key)) return void out.push(...turn);
    const texts = turn.filter((i) => i.kind === "text");
    const answer = live ? undefined : texts.at(-1);
    const hidden = { notes: 0, thinking: 0, tools: 0 };
    const kept: (ChatItem | HiddenSteps)[] = [];
    for (const it of turn) {
      if (it.kind === "text" && it !== answer && !show.notes) hidden.notes++;
      else if (it.kind === "thinking" && !show.thinking) hidden.thinking++;
      else if (it.kind === "tool" && !show.tools) hidden.tools++;
      else kept.push(it);
    }
    const any = hidden.notes + hidden.thinking + hidden.tools > 0;
    if (!any || live) return void out.push(...kept);
    // The line goes where the hidden steps were: before the answer (or the turn's end).
    const at = answer ? kept.indexOf(answer) : kept.findIndex((i) => i.kind === "result");
    const line: HiddenSteps = { kind: "hidden", id: key, turn: key, ...hidden };
    if (at < 0) kept.push(line);
    else kept.splice(at, 0, line);
    out.push(...kept);
  });
  return out;
}

/** What the agent is doing now, from the running turn's latest step ("" when nothing has happened yet). */
export function currentActivity(items: ChatItem[]): ChatItem | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i];
    if (it.kind === "user") return undefined;
    if (it.kind === "tool" || it.kind === "thinking" || it.kind === "text") return it;
  }
  return undefined;
}

/** "Bash", "Edit", or an MCP tool's own name ("mcp__superconductor__AddTodo" → "AddTodo"). */
const shortTool = (name: string) => name.replace(/^mcp__[^_]+__/, "");
const firstLine = (s: string, max = 160) => {
  const line = s.split("\n").find((l) => l.trim())?.trim() ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

/**
 * What a notification says about a chat event: the question asked, what
 * approval is for (and why it asks), or how the turn ended (the start of
 * its last message, or the error). `lastText` is the chat's latest message.
 */
export function noticeBody(e: LastingEvent, lastText?: string): string {
  switch (e.t) {
    case "question": {
      const q = e.questions[0]?.question ?? "A question";
      return e.questions.length > 1 ? `${firstLine(q)} (and ${e.questions.length - 1} more)` : firstLine(q);
    }
    case "permission": {
      const input = (e.input ?? {}) as Record<string, unknown>;
      const what =
        typeof input.description === "string"
          ? input.description
          : typeof input.command === "string"
            ? input.command
            : typeof input.file_path === "string"
              ? input.file_path
              : "";
      const ask = `Wants to use ${shortTool(e.tool)}${what ? `: ${firstLine(what, 120)}` : ""}`;
      return e.reason ? `${ask}. ${firstLine(e.reason, 120)}` : ask;
    }
    case "site_ask":
      return `Asks to open ${e.site}`;
    case "result":
      if (e.paused) return "Paused.";
      if (!e.ok) return `Stopped: ${firstLine(e.error ?? "it failed")}`;
      return lastText ? firstLine(lastText) : "Done.";
    default:
      return "";
  }
}

/** How attached files are put to the agent: their paths, after the message, under this line. */
export const ATTACHED_MARK = "[Attached files: read them]";

/** The message with its attached files' paths added, for the agent. */
export const withAttachments = (text: string, paths: string[]) => (paths.length ? `${text.trim()}\n\n${ATTACHED_MARK}\n${paths.map((p) => `- ${p}`).join("\n")}` : text);

/** A sent message as it is shown: the text, and the files attached to it (their paths). */
export function splitAttachments(text: string): { text: string; files: string[] } {
  const i = text.lastIndexOf(`\n\n${ATTACHED_MARK}\n`);
  if (i < 0) return { text, files: [] };
  const files = text
    .slice(i + ATTACHED_MARK.length + 3)
    .split("\n")
    .map((l) => l.replace(/^- /, "").trim())
    .filter(Boolean);
  return { text: text.slice(0, i), files };
}
