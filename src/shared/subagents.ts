// Subagents: the agents a chat's agent spawned (Claude Code's Agent tool). Their own messages stay out of the
// chat's transcript, but what they are, which model they run on and how big their context has grown is shown in
// the Agents overview: that is where a plan's quota goes. DOM-free, so it is tested under node.

export type SubagentStatus = "running" | "completed" | "failed" | "stopped";

/** One subagent, as the agents overview shows it. */
export type Subagent = {
  id: string;
  /** The subagent that spawned this one; none: the chat's own agent did. */
  parentId?: string;
  /** What it was asked to do (the Agent tool's description). */
  description: string;
  /** Its agent type ("general-purpose", "Explore", a custom agent's name). */
  type?: string;
  /** The model it runs on, as the API reported it (claude-opus-5-5), else what was asked for (opus). */
  model?: string;
  status: SubagentStatus;
  /** Runs on after the chat's turn ends; a foreground one ends with the turn. */
  background?: boolean;
  startedAt: number;
  endedAt?: number;
  /** Requests it has made to the model. */
  calls: number;
  /** The context its latest request carried (input + cache): what each further request re-reads. */
  contextTokens: number;
  outputTokens: number;
  /** What it is doing now, as it reports it ("Running Sleep 8 seconds"). */
  doing?: string;
  /** Tool calls so far, and the one it is on, as the agent reports them. */
  toolUses?: number;
  lastTool?: string;
};

/** A subagent that is not running any more is kept this long in the overview (so what it cost can still be seen). */
export const SUBAGENT_KEEP_MS = 10 * 60_000;

/** A context this big makes every further request expensive: the overview marks it. */
export const BIG_CONTEXT_TOKENS = 200_000;

export const isBigContext = (s: Pick<Subagent, "contextTokens">): boolean => s.contextTokens >= BIG_CONTEXT_TOKENS;

/** The subagents worth showing at `now`: running ones, and ones that ended recently. */
export function visibleSubagents(list: Subagent[], now: number): Subagent[] {
  return list.filter((s) => s.status === "running" || now - (s.endedAt ?? s.startedAt) < SUBAGENT_KEEP_MS);
}

/** Subagents as a tree in reading order: each under its parent (by start), with how deep it sits. A parent that is gone counts as none. */
export function subagentTree(list: Subagent[]): { s: Subagent; depth: number }[] {
  const ids = new Set(list.map((s) => s.id));
  const kids = new Map<string | undefined, Subagent[]>();
  for (const s of list) {
    const parent = s.parentId && ids.has(s.parentId) && s.parentId !== s.id ? s.parentId : undefined;
    kids.set(parent, [...(kids.get(parent) ?? []), s]);
  }
  const out: { s: Subagent; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | undefined, depth: number) => {
    for (const s of (kids.get(parent) ?? []).sort((a, b) => a.startedAt - b.startedAt)) {
      if (seen.has(s.id)) continue; // a cycle would otherwise never end
      seen.add(s.id);
      out.push({ s, depth });
      walk(s.id, depth + 1);
    }
  };
  walk(undefined, 0);
  return out;
}

/** "480k", "1.2M", "850": a token count short enough for a table cell. */
export function tokensShort(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

/** "2m 05s", "41s", "1h 03m": how long a subagent has worked. */
export function elapsedShort(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/** "claude-opus-5-5" → "opus 5.5"; "opus" stays; unknown names stay as they are. */
export function modelShort(model: string | undefined): string {
  if (!model) return "—";
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(model);
  return m ? `${m[1]} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : model;
}

/** Whether a model is Opus, the costliest family (by its id or alias). */
export const isOpus = (model: string | undefined): boolean => /opus/i.test(model ?? "");
