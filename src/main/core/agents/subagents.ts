// Follows Claude Code's subagents from the SDK's messages: the task_* events say what each is and how it ends, and the
// subagents' own assistant messages (kept out of the chat's transcript) say which model it runs on and how big its
// context is. Pure: it reports every change as a whole Subagent, so it is tested without a session.
import type { Subagent } from "../../../shared/subagents.ts";

/** The parts of the SDK's messages that are read here (they are all optional: an older Claude Code sends less). */
export type SubagentMessage = {
  type?: string;
  subtype?: string;
  parent_tool_use_id?: string | null;
  task_id?: string;
  tool_use_id?: string;
  parent_task_id?: string;
  task_type?: string;
  subagent_type?: string;
  description?: string;
  is_backgrounded?: boolean;
  ambient?: boolean;
  status?: string;
  usage?: { total_tokens?: number; tool_uses?: number; duration_ms?: number };
  last_tool_name?: string;
  patch?: { status?: string; description?: string; end_time?: number; is_backgrounded?: boolean };
  message?: {
    id?: string;
    model?: string;
    usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };
    content?: unknown;
  };
};

/** The tools that start a subagent. */
const SPAWNERS = new Set(["Agent", "Task"]);

type Asked = { description?: string; type?: string; model?: string; background?: boolean; parentTool?: string };

export class SubagentTracker {
  private subs = new Map<string, Subagent>();
  /** The Agent tool call that started a subagent → its id (the task's, or the tool call's own until the task event arrives). */
  private byTool = new Map<string, string>();
  /** A task's id → the subagent's id (they differ only when the subagent was first seen from its own messages). */
  private idOfTask = new Map<string, string>();
  private taskOf = new Map<string, string>();
  /** What the Agent tool call asked for, by its id: the description, type and model, until the subagent shows itself. */
  private asked = new Map<string, Asked>();
  /** Per subagent: the model request being read (its messages arrive once per content block) and the output of those before it. */
  private reading = new Map<string, { msgId: string; out: number; before: number }>();

  private report: (s: Subagent) => void;
  private now: () => number;

  constructor(report: (s: Subagent) => void, now: () => number = Date.now) {
    this.report = report;
    this.now = now;
  }

  /** The task to stop for a subagent; none for one only seen from its own messages. */
  taskId(id: string): string | undefined {
    return this.taskOf.get(id);
  }

  /** A tool call in an assistant message (the chat's own, or a subagent's: `parentTool` is its Agent tool call). */
  toolUse(id: string, name: string, input: unknown, parentTool?: string): void {
    if (!SPAWNERS.has(name) || !input || typeof input !== "object") return;
    const i = input as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
    this.asked.set(id, { description: str(i.description), type: str(i.subagent_type), model: str(i.model), background: i.run_in_background === true, ...(parentTool ? { parentTool } : {}) });
  }

  /** A system message: the task_* events. Other messages are ignored. */
  system(m: SubagentMessage): void {
    if (m.type !== "system" || !m.task_id) return;
    if (m.subtype === "task_started") {
      // Shell commands, monitors and housekeeping are tasks too: only agents are shown.
      if (m.ambient || (m.task_type && m.task_type !== "local_agent")) return;
      const tool = m.tool_use_id;
      const was = tool ? this.byTool.get(tool) : undefined;
      const id = was ?? m.task_id;
      this.idOfTask.set(m.task_id, id);
      this.taskOf.set(id, m.task_id);
      if (tool) this.byTool.set(tool, id);
      const ask = tool ? this.asked.get(tool) : undefined;
      const have = this.subs.get(id);
      this.put({
        id,
        ...this.parent(m.parent_task_id, ask?.parentTool),
        description: m.description || ask?.description || have?.description || "Subagent",
        ...((m.subagent_type ?? ask?.type ?? have?.type) ? { type: m.subagent_type ?? ask?.type ?? have?.type } : {}),
        ...((have?.model ?? ask?.model) ? { model: have?.model ?? ask?.model } : {}),
        status: "running",
        ...((m.is_backgrounded ?? ask?.background) !== undefined ? { background: m.is_backgrounded ?? ask?.background } : {}),
        startedAt: have?.startedAt ?? this.now(),
        calls: have?.calls ?? 0,
        contextTokens: have?.contextTokens ?? 0,
        outputTokens: have?.outputTokens ?? 0,
        ...(have?.toolUses !== undefined ? { toolUses: have.toolUses } : {}),
        ...(have?.lastTool ? { lastTool: have.lastTool } : {}),
      });
      return;
    }
    const id = this.idOfTask.get(m.task_id);
    const s = id ? this.subs.get(id) : undefined;
    if (!s) return;
    if (m.subtype === "task_progress") {
      this.put({
        ...s,
        ...(m.description ? { doing: m.description } : {}),
        ...(m.subagent_type ? { type: m.subagent_type } : {}),
        ...(m.usage?.tool_uses !== undefined ? { toolUses: m.usage.tool_uses } : {}),
        ...(m.last_tool_name ? { lastTool: m.last_tool_name } : {}),
      });
    } else if (m.subtype === "task_updated" && m.patch) {
      const p = m.patch;
      const status = p.status === "completed" ? "completed" : p.status === "failed" ? "failed" : p.status === "killed" ? "stopped" : p.status === "running" ? "running" : s.status;
      this.put({
        ...s,
        ...(p.is_backgrounded !== undefined ? { background: p.is_backgrounded } : {}),
        status,
        ...(status !== "running" ? { endedAt: p.end_time ?? s.endedAt ?? this.now() } : {}),
      });
    } else if (m.subtype === "task_notification") {
      const status = m.status === "failed" ? "failed" : m.status === "stopped" ? "stopped" : "completed";
      this.put({ ...s, status, endedAt: s.endedAt ?? this.now(), ...(m.usage?.tool_uses !== undefined ? { toolUses: m.usage.tool_uses } : {}) });
    }
  }

  /** An assistant message from inside a subagent (its `parent_tool_use_id` is the Agent tool call that started it). */
  sidechain(m: SubagentMessage): void {
    const tool = m.parent_tool_use_id;
    if (m.type !== "assistant" || !tool || !m.message) return;
    for (const b of Array.isArray(m.message.content) ? (m.message.content as { type?: string; id?: string; name?: string; input?: unknown }[]) : []) {
      if (b.type === "tool_use" && b.id && b.name) this.toolUse(b.id, b.name, b.input, tool);
    }
    let id = this.byTool.get(tool);
    // Its messages came before its task event (or this Claude Code sends none): shown from what the tool call asked.
    if (!id) {
      id = tool;
      this.byTool.set(tool, id);
    }
    const s = this.subs.get(id) ?? this.fromAsk(id, tool);
    const u = m.message.usage;
    const read = this.reading.get(id);
    const fresh = Boolean(m.message.id) && read?.msgId !== m.message.id;
    const out = u?.output_tokens ?? 0;
    // A new request closes the previous one: its output is final.
    const before = fresh ? (read?.before ?? 0) + (read?.out ?? 0) : (read?.before ?? 0);
    this.reading.set(id, { msgId: m.message.id ?? read?.msgId ?? "", out: fresh ? out : Math.max(out, read?.out ?? 0), before });
    const context = u ? (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) : s.contextTokens;
    this.put({
      ...s,
      ...(m.message.model ? { model: m.message.model } : {}),
      calls: s.calls + (fresh ? 1 : 0),
      contextTokens: context || s.contextTokens,
      outputTokens: before + this.reading.get(id)!.out,
    });
  }

  private fromAsk(id: string, tool: string): Subagent {
    const ask = this.asked.get(tool);
    return {
      id,
      ...this.parent(undefined, ask?.parentTool),
      description: ask?.description ?? "Subagent",
      ...(ask?.type ? { type: ask.type } : {}),
      ...(ask?.model ? { model: ask.model } : {}),
      status: "running",
      ...(ask?.background !== undefined ? { background: ask.background } : {}),
      startedAt: this.now(),
      calls: 0,
      contextTokens: 0,
      outputTokens: 0,
    };
  }

  /** The parent as the subagent's id: by the task that launched it, else by the Agent tool call inside whose parent it ran. */
  private parent(parentTask?: string, parentTool?: string): { parentId?: string } {
    const id = (parentTask && this.idOfTask.get(parentTask)) || (parentTool && this.byTool.get(parentTool));
    return id ? { parentId: id } : {};
  }

  private put(s: Subagent): void {
    this.subs.set(s.id, s);
    this.report(s);
  }
}
