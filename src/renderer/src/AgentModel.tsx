// Who does an unsupervised step (triage, verification): an agent and (optionally) its model. Used for an
// orchestra (Unsupervised), a repo (its row there) and a wish (Add a wish).
import type { Agent } from "../../shared/chat.ts";
import { acpIdOf, localIdOf } from "../../shared/chat.ts";
import type { AgentPick } from "../../shared/types.ts";
import { useAgentChoices } from "./agents.ts";
import { ModelOptions, useAgentModels } from "./Profiles.tsx";

/**
 * `inherit`: the label of a first choice that sets nothing (the next layer's pick applies), and the
 * value is cleared with it. Without it, nothing set shows (and means) Claude.
 */
export function AgentModel({ value, onChange, inherit }: { value: AgentPick | undefined; onChange: (v: AgentPick | undefined) => void; inherit?: string }) {
  const agents = useAgentChoices();
  const agent = value?.agent ?? (inherit ? undefined : "claude");
  const models = useAgentModels(agent ?? "claude");
  const list = models.some((m) => m.value === "default") ? models : [{ value: "default", label: "Default model" }, ...models];
  return (
    <span className="agent-model">
      <select value={agent ?? ""} onChange={(e) => onChange(e.target.value ? { agent: e.target.value as Agent } : undefined)}>
        {inherit && <option value="">{inherit}</option>}
        {agents.map((a) => (
          <option key={a.value} value={a.value}>
            {a.label}
          </option>
        ))}
      </select>
      {agent && (
        <select value={value?.model ?? "default"} onChange={(e) => onChange({ agent, ...(e.target.value === "default" ? {} : { model: e.target.value }) })}>
          <ModelOptions models={list} current={value?.model} />
        </select>
      )}
      {agent && localIdOf(agent) && <span className="muted small">local</span>}
      {agent && acpIdOf(agent) && <span className="muted small">ACP</span>}
    </span>
  );
}
