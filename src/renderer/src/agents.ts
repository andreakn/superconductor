// The agents this machine has: Claude Code, GitHub Copilot, the local LLM sources and the ACP agents configured in
// Configure → Agents (each its own agent, "local:<id>" or "acp:<id>"). Read from the config once and again after a save.
import { useEffect, useState } from "react";
import { type AcpAgentChoice, type Agent, agentChoices, agentShortName, type LocalLlmChoice } from "../../shared/chat.ts";

const api = window.superconductor;

type Lists = { locals: LocalLlmChoice[]; acps: AcpAgentChoice[] };
let cache: Promise<Lists> | null = null;
let known: Lists = { locals: [], acps: [] };
const listeners = new Set<() => void>();
const load = () =>
  (cache ??= api.config().then(
    (c) =>
      (known = {
        locals: (c.config.localLlms ?? []).map((l) => ({ id: l.id, name: l.name })),
        acps: (c.config.acpAgents ?? []).map((a) => ({ id: a.id, name: a.name })),
      }),
  ));

/** After the config is saved: the agent pickers read the local sources and ACP agents again. */
export function refreshAgents(): void {
  cache = null;
  for (const f of listeners) f();
}

/** The local LLM sources and ACP agents (id and name), kept current. */
export function useAgentLists(): Lists {
  const [lists, setLists] = useState<Lists>(known);
  useEffect(() => {
    const get = () => void load().then(setLists);
    get();
    listeners.add(get);
    return () => void listeners.delete(get);
  }, []);
  return lists;
}

/** Every agent to pick from: Claude Code, GitHub Copilot, the local sources, then the ACP agents. */
export function useAgentChoices(): { value: Agent; label: string }[] {
  const { locals, acps } = useAgentLists();
  return agentChoices(locals, acps);
}

/** An agent's name in a sentence, outside React ("Claude", "Copilot", "Ollama (titan)", "OpenCode"). */
export const agentNameNow = (agent: Agent | undefined) => agentShortName(agent, known.locals, known.acps);
void load();
