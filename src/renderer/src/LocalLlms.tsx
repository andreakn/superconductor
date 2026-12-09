// Configure → Agents → Local LLMs: servers like Ollama, each an agent of its own beside Claude Code
// and GitHub Copilot. Kept only in this machine's gitignored superconductor.local.json.
import { useState } from "react";
import type { LocalLlmInput } from "../../shared/types.ts";

const api = window.superconductor;

const idOf = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function LocalLlmsEditor({ value, onChange }: { value: LocalLlmInput[]; onChange: (v: LocalLlmInput[]) => void }) {
  const [tests, setTests] = useState<Record<number, { busy?: boolean; models?: string[]; anthropic?: boolean; error?: string }>>({});
  const set = (i: number, patch: Partial<LocalLlmInput>) => onChange(value.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const test = async (i: number) => {
    const l = value[i];
    setTests((t) => ({ ...t, [i]: { busy: true } }));
    const r = await api.testLocalLlm({ ...(l.renamedFrom ? { id: l.renamedFrom } : {}), baseUrl: l.baseUrl, ...(typeof l.apiKey === "string" ? { apiKey: l.apiKey } : {}) });
    setTests((t) => ({ ...t, [i]: r.ok ? r.value : { error: r.error } }));
  };
  return (
    <div className="local-llms">
      {value.map((l, i) => {
        const t = tests[i];
        return (
          <div key={i} className="local-llm">
            <div className="row">
              <label>
                <span className="muted small">Name</span>
                <input value={l.name} placeholder="e.g. Ollama (titan)" onChange={(e) => set(i, { name: e.target.value, ...(l.renamedFrom ? {} : { id: idOf(e.target.value) }) })} />
              </label>
              <label>
                <span className="muted small">Base URL (OpenAI style, with /v1)</span>
                <input className="wide-input" value={l.baseUrl} placeholder="http://my-gpu-box.local:11434/v1" onChange={(e) => set(i, { baseUrl: e.target.value })} />
              </label>
              <label>
                <span className="muted small">API key (most need none)</span>
                <input
                  type="password"
                  value={typeof l.apiKey === "string" ? l.apiKey : ""}
                  placeholder={l.hasApiKey ? "•••••••• (saved; type to replace)" : "none"}
                  onChange={(e) => set(i, { apiKey: e.target.value })}
                />
              </label>
              <label>
                <span className="muted small">Default model</span>
                <input list={`local-models-${i}`} value={l.defaultModel ?? ""} placeholder="the first it lists" onChange={(e) => set(i, { defaultModel: e.target.value || undefined })} />
                <datalist id={`local-models-${i}`}>
                  {(t?.models ?? []).map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </label>
              <button disabled={!l.baseUrl.trim() || t?.busy} onClick={() => void test(i)}>
                {t?.busy ? "Testing…" : "Test"}
              </button>
              <button className="link" onClick={() => onChange(value.filter((_, j) => j !== i))}>
                Remove
              </button>
            </div>
            <div className="small">
              <span className="muted">
                Agent <code>local:{l.id || idOf(l.name) || "…"}</code>.{" "}
              </span>
              {t?.error && <span className="del">✗ {t.error}</span>}
              {t?.models && (
                <span className={t.anthropic ? "add" : "del"}>
                  {t.anthropic ? "✓" : "✗"} {t.models.length} model{t.models.length === 1 ? "" : "s"}
                  {t.anthropic ? ", and it speaks Anthropic's Messages API (what Claude Code needs)." : ". It does not answer Anthropic's Messages API, which Claude Code needs (Ollama has it from 0.14)."}
                </span>
              )}
            </div>
          </div>
        );
      })}
      <button className="link" onClick={() => onChange([...value, { id: "", name: "", baseUrl: "" }])}>
        + Add a local LLM
      </button>
    </div>
  );
}
