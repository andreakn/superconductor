// Agent profiles: how much model a feature gets ("easy", "hard",
// "critical"…). Configure → Agents edits them; New feature and the feature
// header pick one. A profile names, per provider, the model (and effort) the
// feature's conductor starts on and the one its repo chats start on.
import { useEffect, useState } from "react";
import { type Agent, type AgentProfile, acpIdOf, DEFAULT_PROFILES, defaultProfileName, EFFORTS, hasEffort, localIdOf, type ModelChoice, type ModelOption } from "../../shared/chat.ts";
import { refreshAgents, useAgentChoices } from "./agents.ts";
import type { Feature } from "../../shared/types.ts";
import { DialogTitle, tell } from "./Dialog.tsx";

const api = window.superconductor;

/** Each agent's models, asked once per window (Copilot's depend on the plan). */
const modelCache = new Map<Agent, Promise<ModelOption[]>>();
/** Several agents' models at once (the profile editor's rows). */
export function useModelsFor(agents: Agent[]): Partial<Record<Agent, ModelOption[]>> {
  const [all, setAll] = useState<Partial<Record<Agent, ModelOption[]>>>({});
  const key = agents.join();
  useEffect(() => {
    for (const agent of agents) {
      let p = acpIdOf(agent) ? undefined : modelCache.get(agent);
      if (!p) {
        p = api.models(agent).then((r) => (r.ok ? r.value : []));
        modelCache.set(agent, p);
      }
      void p.then((list) => setAll((m) => ({ ...m, [agent]: list })));
    }
  }, [key]);
  return all;
}
/** A local source's models are asked again after the config changes (another server, other models). */
export function forgetLocalModels(): void {
  for (const a of [...modelCache.keys()]) if (localIdOf(a)) modelCache.delete(a);
  refreshAgents();
}
export function useAgentModels(agent: Agent): ModelOption[] {
  const [models, setModels] = useState<ModelOption[]>([]);
  useEffect(() => {
    // An ACP agent tells its models in a session: asked each time, as it may know more since.
    let p = acpIdOf(agent) ? undefined : modelCache.get(agent);
    if (!p) {
      p = api.models(agent).then((r) => (r.ok ? r.value : []));
      modelCache.set(agent, p);
    }
    void p.then(setModels);
  }, [agent]);
  return models;
}

/**
 * A model list's <option>s: the ungrouped ones (the default) first, then each
 * group (the kinds that follow new releases; the exact models). `current` is
 * kept even when the agent no longer lists it; `omit` leaves models out.
 */
export function ModelOptions({ models, current, omit = [] }: { models: ModelOption[]; current?: string; omit?: string[] }) {
  const list = [...models.filter((m) => !omit.includes(m.value)), ...(current && !omit.includes(current) && !models.some((m) => m.value === current) ? [{ value: current, label: current }] : [])];
  const groups = [...new Set(list.flatMap((m) => (m.group ? [m.group] : [])))];
  const option = (m: ModelOption) => (
    <option key={m.value} value={m.value}>
      {m.label}
    </option>
  );
  return (
    <>
      {list.filter((m) => !m.group).map(option)}
      {groups.map((g) => (
        <optgroup key={g} label={g}>
          {list.filter((m) => m.group === g).map(option)}
        </optgroup>
      ))}
    </>
  );
}

/** "Opus (high)": a model choice in words, with the model's label where known. */
export function choiceLabel(c: ModelChoice | undefined, models: ModelOption[] = []): string {
  if (!c || c.model === "default") return `default${c?.effort ? ` (${c.effort})` : ""}`;
  const label = models.find((m) => m.value === c.model)?.label.split(" · ")[0] ?? c.model;
  return `${label}${c.effort ? ` (${c.effort})` : ""}`;
}

/** What a profile gives, for one agent: "conductor Opus (high) · musicians Sonnet (high)". */
export function profileSummary(p: AgentProfile | undefined, agent: Agent, models: ModelOption[] = []): string {
  if (!p) return "New chats start on the model of this feature's last chat, else the agent's default.";
  const m = p.models[agent];
  return `Conductor ${choiceLabel(m?.feature, models)} · musicians ${choiceLabel(m?.repo, models)}`;
}

/**
 * "custom": a feature's own models, for one agent: the conductor's and repo chats' model and effort
 * (no effort for a local model). Other agents' choices in `value` are kept.
 */
export function CustomModels(props: { agent: Agent; value: AgentProfile["models"]; onChange: (v: AgentProfile["models"]) => void }) {
  const { agent, value } = props;
  const listed = useAgentModels(agent);
  const models = listed.some((m) => m.value === "default") ? listed : [{ value: "default", label: "Default model" }, ...listed];
  const local = !hasEffort(agent);
  const row = (level: "feature" | "repo", label: string) => {
    const c = value[agent]?.[level];
    const set = (patch: Partial<ModelChoice>) => {
      const next: ModelChoice = { model: "default", ...c, ...patch };
      props.onChange({ ...value, [agent]: { ...value[agent], [level]: next } });
    };
    return (
      <label className="custom-model">
        <span className="muted">{label}</span>
        <select value={c?.model ?? "default"} onChange={(e) => set({ model: e.target.value })}>
          <ModelOptions models={models} current={c?.model} />
        </select>
        {!local && (
          <select value={c?.effort ?? ""} onChange={(e) => set({ effort: (e.target.value || undefined) as ModelChoice["effort"] })}>
            <option value="">effort: default</option>
            {EFFORTS.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        )}
      </label>
    );
  };
  return (
    <div className="custom-models">
      {row("feature", "Conductor (the feature's chat)")}
      {row("repo", "Musicians (the repos' chats)")}
    </div>
  );
}

/** Configure → Agents: the profiles, editable; DEFAULT_PROFILES until the user saves their own. */
export function ProfilesEditor(props: { value: AgentProfile[] | undefined; defaultProfile?: string; onChange: (profiles: AgentProfile[], defaultProfile?: string) => void }) {
  const profiles = props.value?.length ? props.value : DEFAULT_PROFILES;
  const AGENTS = useAgentChoices();
  const all = useModelsFor(AGENTS.map((a) => a.value));
  const modelsOf = (a: Agent) => all[a] ?? [];
  const set = (i: number, p: AgentProfile) => props.onChange(profiles.map((x, j) => (j === i ? p : x)), props.defaultProfile);
  const setChoice = (i: number, agent: Agent, level: "feature" | "repo", patch: Partial<ModelChoice>) => {
    const p = profiles[i];
    const cur = p.models[agent]?.[level] ?? { model: "default" };
    set(i, { ...p, models: { ...p.models, [agent]: { ...p.models[agent], [level]: { ...cur, ...patch } } } });
  };
  const choice = (i: number, agent: Agent, level: "feature" | "repo") => {
    const c = profiles[i].models[agent]?.[level];
    const value = c?.model ?? "default";
    // The agent's models, with its default first and the chosen one even if the agent no longer lists it.
    const listed = modelsOf(agent);
    const models = listed.some((m) => m.value === "default") ? listed : [{ value: "default", label: "Default model" }, ...listed];
    return (
      <span className="profile-choice">
        <select value={value} onChange={(e) => setChoice(i, agent, level, { model: e.target.value })}>
          <ModelOptions models={models} current={value} />
        </select>
        {/* A local model or an ACP agent takes no effort. */}
        {hasEffort(agent) && (
          <select value={c?.effort ?? ""} onChange={(e) => setChoice(i, agent, level, { effort: (e.target.value || undefined) as ModelChoice["effort"] })}>
            <option value="">effort: default</option>
            {EFFORTS.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
        )}
      </span>
    );
  };
  return (
    <div className="profiles">
      <table className="profiles-table">
        <thead>
          <tr>
            <th>Profile</th>
            <th>Agent</th>
            <th>Conductor (the feature's chat)</th>
            <th>Musicians (the repos' chats)</th>
            <th title="Make music picks this one first">Default</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {profiles.map((p, i) =>
            AGENTS.map((a, k) => (
              <tr key={`${i}-${a.value}`} className={k === 0 ? "first" : ""}>
                {k === 0 && (
                  <td rowSpan={AGENTS.length}>
                    <input value={p.name} placeholder="name, e.g. hard" onChange={(e) => set(i, { ...p, name: e.target.value })} />
                  </td>
                )}
                <td className="muted">{a.label}</td>
                <td>{choice(i, a.value, "feature")}</td>
                <td>{choice(i, a.value, "repo")}</td>
                {k === 0 && (
                  <>
                    <td rowSpan={AGENTS.length}>
                      <input type="radio" name="default-profile" checked={defaultProfileName(profiles, props.defaultProfile) === p.name} onChange={() => props.onChange(profiles, p.name)} />
                    </td>
                    <td rowSpan={AGENTS.length}>
                      <button className="icon" title="Remove this profile" onClick={() => props.onChange(profiles.filter((_, j) => j !== i), props.defaultProfile === p.name ? undefined : props.defaultProfile)}>
                        ×
                      </button>
                    </td>
                  </>
                )}
              </tr>
            )),
          )}
        </tbody>
      </table>
      <button className="link" onClick={() => props.onChange([...profiles, { name: "", models: {} }], props.defaultProfile)}>
        + Add a profile
      </button>
    </div>
  );
}

/** The feature's profile in its header: changing it changes the models its next new chats start on. */
export function ProfileChip({ f, profiles }: { f: Feature; profiles: AgentProfile[] }) {
  const claude = useAgentModels("claude");
  const current = profiles.find((p) => p.name === f.profile);
  const [editing, setEditing] = useState(false);
  const custom = f.customModels ? { name: "custom", models: f.customModels } : undefined;
  const CUSTOM = "\u0000custom";
  return (
    <>
      <select
        className="profile-chip"
        value={custom ? CUSTOM : (f.profile ?? "")}
        disabled={f.archived}
        title={`Agent profile. ${profileSummary(custom ?? current, "claude", claude)}. Changing it applies to the chats started after that.`}
        onChange={async (e) => {
          if (e.target.value === CUSTOM) return setEditing(true);
          const r = await api.setFeatureDetails(f.id, { profile: e.target.value || null });
          if (!r.ok) void tell(r.error);
        }}
      >
        <option value="">no profile</option>
        {profiles.map((p) => (
          <option key={p.name} value={p.name}>
            {p.name}
          </option>
        ))}
        {f.profile && !current && <option value={f.profile}>{f.profile} (gone)</option>}
        <option value={CUSTOM}>{custom ? "custom" : "custom…"}</option>
      </select>
      {custom && !f.archived && (
        <button className="link small" title="Change this feature's own models" onClick={() => setEditing(true)}>
          edit
        </button>
      )}
      {editing && <CustomModelsDialog f={f} onClose={() => setEditing(false)} />}
    </>
  );
}

/** A feature's own models ("custom"), changed after it was made: for the chats it starts from then on. */
function CustomModelsDialog({ f, onClose }: { f: Feature; onClose: () => void }) {
  const agents = useAgentChoices();
  const [agent, setAgent] = useState<Agent>(agents.find((a) => f.customModels?.[a.value])?.value ?? "claude");
  const [value, setValue] = useState<AgentProfile["models"]>(f.customModels ?? {});
  const save = async () => {
    const r = await api.setFeatureDetails(f.id, { customModels: value });
    if (!r.ok) return void tell(r.error);
    onClose();
  };
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog custom-models-dialog" role="dialog">
        <DialogTitle onClose={onClose}>This feature's own models</DialogTitle>
        <p className="muted small">Instead of a profile. New chats start on these; chats already open keep theirs (change them under their message box).</p>
        <div className="segmented small">
          {agents.map((a) => (
            <button key={a.value} className={agent === a.value ? "active" : ""} onClick={() => setAgent(a.value)}>
              {a.label}
              {value[a.value] ? " •" : ""}
            </button>
          ))}
        </div>
        <CustomModels agent={agent} value={value} onChange={setValue} />
        <div className="row">
          <span className="spacer" />
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={() => void save()}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
