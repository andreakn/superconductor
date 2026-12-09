// The Agents overview: every chat at work, in every hall, with its agent, model and effort, so a feature left on
// "critical" (Opus at max) is seen before it eats the plan's quota. DOM-free, so it is tested under node.
import { type Agent, type Effort, localIdOf } from "./chat.ts";
import { type Subagent, subagentTree } from "./subagents.ts";
import { describeWorking, type WorkingChat } from "./working.ts";

/** A working chat with what it runs on. */
export type AgentRow = WorkingChat & {
  agent: Agent;
  model: string;
  /** None for a local LLM source (it has no effort). */
  effort?: Effort;
  /** The chat's own name ("Triage", "Verify 1", a repo's name…), unless it is still "New chat". */
  chatTitle?: string;
  /** The feature's agent profile; "custom": its own models; absent: none. */
  profile?: string;
  /** The hall it is in; `shown`: the one on screen. */
  hall: { id: string; name: string; shown: boolean };
  /** The subagents it started that are running or ended lately, each under the one that started it. */
  subagents: { s: Subagent; depth: number }[];
};

/** Efforts that cost the most: the overview marks them. */
export const HEAVY_EFFORTS: Effort[] = ["xhigh", "max"];
export const isHeavy = (r: { effort?: Effort }): boolean => Boolean(r.effort && HEAVY_EFFORTS.includes(r.effort));

type Feature = Parameters<typeof describeWorking>[1]["features"][number] & { profile?: string; customModels?: unknown };
type ChatRef = Parameters<typeof describeWorking>[1]["chats"][number] & { agent?: Agent; model: string; effort: Effort; title?: string };

/** The working chats (main's list) with their agent, model, effort, profile and hall, sorted as describeWorking sorts. */
export function describeAgents(
  working: { chatId: string; queued?: boolean }[],
  state: { features: Feature[]; chats: ChatRef[] },
  hallOf: (featureId: string) => { id: string; name: string; shown: boolean },
  subagentsOf: (chatId: string) => Subagent[] = () => [],
): AgentRow[] {
  return describeWorking(working, state).map((w) => {
    const chat = state.chats.find((c) => c.id === w.chatId)!;
    const f = state.features.find((x) => x.id === w.featureId)!;
    const agent = chat.agent ?? "claude";
    const profile = f.customModels ? "custom" : f.profile;
    const chatTitle = chat.title && chat.title !== "New chat" ? chat.title : undefined;
    return { ...w, agent, model: chat.model, ...(localIdOf(agent) ? {} : { effort: chat.effort }), ...(chatTitle ? { chatTitle } : {}), ...(profile ? { profile } : {}), hall: hallOf(w.featureId), subagents: subagentTree(subagentsOf(w.chatId)) };
  });
}

/** "3 × opus · max": how many chats run on each agent, model and effort, the heaviest first, then the most. */
export function agentTally(rows: AgentRow[]): { agent: Agent; model: string; effort?: Effort; count: number; heavy: boolean }[] {
  const out = new Map<string, { agent: Agent; model: string; effort?: Effort; count: number; heavy: boolean }>();
  for (const r of rows) {
    const key = `${r.agent}\u0000${r.model}\u0000${r.effort ?? ""}`;
    const t = out.get(key);
    if (t) t.count++;
    else out.set(key, { agent: r.agent, model: r.model, ...(r.effort ? { effort: r.effort } : {}), count: 1, heavy: isHeavy(r) });
  }
  return [...out.values()].sort((a, b) => Number(b.heavy) - Number(a.heavy) || b.count - a.count || a.model.localeCompare(b.model));
}

/** "4 × opus 5.5": the running subagents by the model they run on, the heaviest (most context) first. */
export function subagentTally(rows: AgentRow[]): { model: string; count: number; contextTokens: number }[] {
  const out = new Map<string, { model: string; count: number; contextTokens: number }>();
  for (const r of rows) {
    for (const { s } of r.subagents) {
      if (s.status !== "running") continue;
      const model = s.model ?? "";
      const t = out.get(model) ?? { model, count: 0, contextTokens: 0 };
      t.count++;
      t.contextTokens += s.contextTokens;
      out.set(model, t);
    }
  }
  return [...out.values()].sort((a, b) => b.contextTokens - a.contextTokens || b.count - a.count);
}
