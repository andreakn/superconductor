// The agents this machine has: Claude Code, GitHub Copilot, and the local LLM sources configured in
// Configure → Agents (each its own agent, "local:<id>"). Read from the config once and again after a save.
import { useEffect, useState } from "react";
import { type Agent, agentChoices, agentShortName, type LocalLlmChoice } from "../../shared/chat.ts";

const api = window.superconductor;

let cache: Promise<LocalLlmChoice[]> | null = null;
let known: LocalLlmChoice[] = [];
const listeners = new Set<() => void>();
const load = () =>
  (cache ??= api.config().then((c) => (known = (c.config.localLlms ?? []).map((l) => ({ id: l.id, name: l.name })))));

/** After the config is saved: the agent pickers read the local sources again. */
export function refreshAgents(): void {
  cache = null;
  for (const f of listeners) f();
}

/** The local LLM sources (id and name), kept current. */
export function useLocalLlms(): LocalLlmChoice[] {
  const [locals, setLocals] = useState<LocalLlmChoice[]>(known);
  useEffect(() => {
    const get = () => void load().then(setLocals);
    get();
    listeners.add(get);
    return () => void listeners.delete(get);
  }, []);
  return locals;
}

/** Every agent to pick from: Claude Code, GitHub Copilot, then the local sources. */
export function useAgentChoices(): { value: Agent; label: string }[] {
  return agentChoices(useLocalLlms());
}

/** An agent's name in a sentence, outside React ("Claude", "Copilot", "Ollama (titan)"). */
export const agentNameNow = (agent: Agent | undefined) => agentShortName(agent, known);
void load();
