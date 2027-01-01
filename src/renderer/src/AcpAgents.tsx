// Configure → Agents → ACP agents: programs that speak the Agent Client Protocol on stdio (Copilot CLI, OpenCode,
// Gemini CLI, Codex through its adapter), each an agent of its own. Kept only in this machine's superconductor.local.json.
import { useState } from "react";
import type { AcpAgentConfig, AcpProbe } from "../../shared/types.ts";

const api = window.superconductor;

const idOf = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Known ACP agents: what starts each speaking ACP, and how to get it. */
export const ACP_PRESETS: { name: string; command: string; args: string[]; install: string }[] = [
  { name: "Copilot CLI", command: "copilot", args: ["--acp"], install: "npm install -g @github/copilot (your Copilot plan)" },
  { name: "OpenCode", command: "opencode", args: ["acp"], install: "npm install -g opencode-ai (free models, or Ollama)" },
  { name: "Gemini CLI", command: "gemini", args: ["--acp"], install: "npm install -g @google/gemini-cli" },
  { name: "Codex", command: "codex-acp", args: [], install: "brew install codex-acp, or Zed's adapter release (a ChatGPT plan)" },
];

/** The arguments as typed: split at spaces (no quoting; an argument with a space is not possible here). */
const argsOf = (s: string) => s.split(/\s+/).filter(Boolean);

/** `savedIds`: the agents in the saved config, whose id stays when renamed (their chats name it). */
export function AcpAgentsEditor({ value, savedIds, onChange }: { value: AcpAgentConfig[]; savedIds: string[]; onChange: (v: AcpAgentConfig[]) => void }) {
  const [tests, setTests] = useState<Record<number, { busy?: boolean; probe?: AcpProbe; error?: string }>>({});
  const [argText, setArgText] = useState<Record<number, string>>({});
  const taken = new Set(value.map((a) => a.id));
  const set = (i: number, patch: Partial<AcpAgentConfig>) => onChange(value.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const test = async (i: number) => {
    setTests((t) => ({ ...t, [i]: { busy: true } }));
    const r = await api.testAcpAgent(value[i]);
    setTests((t) => ({ ...t, [i]: r.ok ? { probe: r.value } : { error: r.error } }));
  };
  const add = (p?: (typeof ACP_PRESETS)[number]) => {
    const name = p?.name ?? "";
    let id = idOf(name);
    for (let n = 2; id && taken.has(id); n++) id = `${idOf(name)}-${n}`;
    onChange([...value, { id, name, command: p?.command ?? "", ...(p?.args.length ? { args: p.args } : {}) }]);
  };
  return (
    <div className="local-llms">
      {value.map((a, i) => {
        const t = tests[i];
        return (
          <div key={i} className="local-llm">
            <div className="row">
              <label>
                <span className="muted small">Name</span>
                <input value={a.name} placeholder="e.g. OpenCode" onChange={(e) => set(i, { name: e.target.value, ...(savedIds.includes(a.id) ? {} : { id: idOf(e.target.value) }) })} />
              </label>
              <label>
                <span className="muted small">Command (on PATH, or its full path)</span>
                <input value={a.command} placeholder="opencode" onChange={(e) => set(i, { command: e.target.value })} />
              </label>
              <label>
                <span className="muted small">Arguments</span>
                <input
                  value={argText[i] ?? (a.args ?? []).join(" ")}
                  placeholder="acp"
                  onChange={(e) => {
                    setArgText((x) => ({ ...x, [i]: e.target.value }));
                    set(i, { args: argsOf(e.target.value) });
                  }}
                />
              </label>
              <button disabled={!a.command.trim() || t?.busy} onClick={() => void test(i)}>
                {t?.busy ? "Testing…" : "Test"}
              </button>
              <button
                className="link"
                onClick={() => {
                  setArgText({});
                  setTests({});
                  onChange(value.filter((_, j) => j !== i));
                }}
              >
                Remove
              </button>
            </div>
            <div className="small">
              <span className="muted">
                Agent <code>acp:{a.id || idOf(a.name) || "…"}</code>.{" "}
              </span>
              {t?.error && <span className="del">✗ {t.error}</span>}
              {t?.probe && (
                <span className="add">
                  ✓ {t.probe.agent}
                  {t.probe.version ? ` ${t.probe.version}` : ""} speaks ACP
                  {t.probe.resume ? ", resumes its sessions" : ", cannot resume a session (a restart starts over)"}
                  {t.probe.signIn.length ? `. Signs in with: ${t.probe.signIn.join(", ")} (in its own terminal, never here)` : ""}.
                </span>
              )}
            </div>
          </div>
        );
      })}
      <div className="row">
        {ACP_PRESETS.map((p) => (
          <button key={p.name} className="link" title={`${[p.command, ...p.args].join(" ")}. Install: ${p.install}`} onClick={() => add(p)}>
            + {p.name}
          </button>
        ))}
        <button className="link" onClick={() => add()}>
          + Another
        </button>
      </div>
    </div>
  );
}
