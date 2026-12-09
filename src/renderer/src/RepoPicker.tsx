// Picking repos from a searchable popup, for features with dozens of repos to
// choose from: in New feature, and in a feature's Musicians tab.
import { useAgentChoices } from "./agents.ts";
import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { type Agent, type AgentProfile, type Effort, EFFORTS, profileModel } from "../../shared/chat.ts";
import type { Feature, RepoEntry, StartFrom } from "../../shared/types.ts";
import { StartFromPicker } from "./StartFrom.tsx";
import { repoLabel } from "./labels.ts";
import { choiceLabel, ModelOptions, useAgentModels } from "./Profiles.tsx";
import { DialogTitle } from "./Dialog.tsx";

const api = window.superconductor;

/**
 * "+ Add musician": a popup with a search box; Enter (or a click) adds the
 * highlighted repo, and the popup stays open for the next. `onAdd` may take a
 * while (making a worktree): the popup says so and waits.
 */
export function AddRepo({ repos, onAdd, label = "+ Add musician", title }: { repos: RepoEntry[]; onAdd: (name: string) => void | Promise<unknown>; label?: string; title?: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  // Fixed to the window, not the dialog it sits in: an absolute popover would stretch the
  // dialog's scroll area (scrollbars). Follows the button, which moves as picked chips are added.
  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const next = popoverAt(button.current.getBoundingClientRect());
    if (JSON.stringify(next) !== JSON.stringify(pos)) setPos(next);
  });
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [adding, setAdding] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const matches = repos.filter((r) => !q || `${r.name} ${r.label ?? ""}`.toLowerCase().includes(q));
  const pick = async (name: string) => {
    if (adding) return;
    setAdding(name);
    try {
      await onAdd(name);
    } finally {
      setAdding(null);
      setQuery("");
      setAt(0);
    }
  };
  return (
    <span className="info-wrap">
      <button ref={button} className="repo-chip add" title={title} onClick={() => setOpen(!open)}>
        {label}
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover add-repo-popover" style={pos ?? { visibility: "hidden" }}>
            <input
              autoFocus
              value={query}
              placeholder={`Search ${repos.length} repo${repos.length === 1 ? "" : "s"}…`}
              onChange={(e) => {
                setQuery(e.target.value);
                setAt(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") (e.preventDefault(), setAt(Math.min(at + 1, matches.length - 1)));
                if (e.key === "ArrowUp") (e.preventDefault(), setAt(Math.max(at - 1, 0)));
                if (e.key === "Enter" && matches[at]) (e.preventDefault(), void pick(matches[at].name));
                if (e.key === "Escape") (e.stopPropagation(), setOpen(false));
              }}
            />
            {adding && <span className="muted small">Adding {repoLabel(adding)}…</span>}
            <div className="add-repo-list">
              {matches.map((r, i) => (
                <button key={r.name} className={`add-repo-item${i === at ? " at" : ""}`} disabled={Boolean(adding)} onMouseEnter={() => setAt(i)} onClick={() => void pick(r.name)} title={r.path}>
                  <b>{repoLabel(r.name)}</b>
                  {r.label && r.label !== r.name && <span className="muted small">{r.name}</span>}
                  {r.line && <span className="muted small">{r.line}</span>}
                </button>
              ))}
              {!matches.length && <span className="muted small">No repo matches "{query}".</span>}
            </div>
          </div>
        </>
      )}
    </span>
  );
}

const POPOVER_WIDTH = 380;
const MARGIN = 8;

/** Where the add-musician popover goes: under its button, or above it when there is more room there; inside the window. */
function popoverAt(r: DOMRect): CSSProperties {
  const width = Math.min(POPOVER_WIDTH, window.innerWidth - 2 * MARGIN);
  const left = Math.max(MARGIN, Math.min(r.left, window.innerWidth - width - MARGIN));
  const below = window.innerHeight - r.bottom - 6 - MARGIN;
  const above = r.top - 6 - MARGIN;
  return below >= 240 || below >= above
    ? { left, width, top: r.bottom + 6, maxHeight: below }
    : { left, width, bottom: window.innerHeight - r.top + 6, maxHeight: above };
}

/**
 * The repo tabs' "+": a dialog to add a repo to the feature. Search, pick one
 * (↑/↓, Enter adds it), and if wanted choose the model its chats start on
 * instead of the profile's.
 */
export function AddRepoDialog(props: {
  f: Feature;
  repos: RepoEntry[];
  /** The agent its chats would use (the feature's), and the feature's profile's choice for repo chats. */
  agent: Agent;
  profiles: AgentProfile[];
  onCancel: () => void;
  onAdded: (repo: string) => void;
}) {
  const { f } = props;
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [agent, setAgent] = useState<Agent>(props.agent);
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState<Effort | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** An existing branch or PR to take over (for the chosen repo), instead of a new branch. */
  /** start null: a new branch, chosen explicitly (over reviving a dropped one). */
  const [from, setFrom] = useState<{ repo: string; start: StartFrom | null } | null>(null);
  const models = useAgentModels(agent);
  const agents = useAgentChoices();
  const q = query.trim().toLowerCase();
  const matches = props.repos.filter((r) => !q || `${r.name} ${r.label ?? ""}`.toLowerCase().includes(q));
  const chosen = matches[Math.min(at, matches.length - 1)];
  const fromProfile = profileModel(props.profiles, f.profile, agent, "repo");
  // A repo this feature dropped (archived): reviving its branch is offered, and chosen unless changed.
  const revivable = (repo: string) => (f.dropped ?? []).filter((d) => d.name === repo).reverse();
  const defaultStart = (repo: string): StartFrom | undefined => {
    const d = revivable(repo)[0];
    return d ? { branch: d.branch, revive: true } : undefined;
  };

  const add = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    setError(null);
    const start = from?.repo === chosen.name ? (from.start ?? undefined) : defaultStart(chosen.name);
    const r = await api.addRepoToFeature(f.id, chosen.name, start);
    if (r.ok && model) {
      const m = await api.setRepoModel(f.id, chosen.name, { agent, model, ...(effort ? { effort } : {}) });
      if (!m.ok) setError(m.error);
    }
    setBusy(false);
    if (!r.ok) return setError(r.error);
    props.onAdded(chosen.name);
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onCancel()}>
      <div className="dialog add-repo-dialog" role="dialog">
        <DialogTitle onClose={props.onCancel}>Add a musician</DialogTitle>
        <input
          autoFocus
          value={query}
          placeholder={`Search ${props.repos.length} repo${props.repos.length === 1 ? "" : "s"}…`}
          onChange={(e) => {
            setQuery(e.target.value);
            setAt(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") (e.preventDefault(), setAt(Math.min(at + 1, matches.length - 1)));
            if (e.key === "ArrowUp") (e.preventDefault(), setAt(Math.max(at - 1, 0)));
            if (e.key === "Enter") (e.preventDefault(), void add());
            if (e.key === "Escape") props.onCancel();
          }}
        />
        <div className="add-repo-list">
          {matches.map((r, i) => (
            <button
              key={r.name}
              className={`add-repo-item${r === chosen ? " at" : ""}`}
              onClick={() => setAt(i)}
              onDoubleClick={() => void add()}
              title={r.path}
            >
              <b>{repoLabel(r.name)}</b>
              {r.label && r.label !== r.name && <span className="muted small">{r.name}</span>}
              {r.line && <span className="muted small">{r.line}</span>}
            </button>
          ))}
          {!matches.length && <span className="muted small">No repo matches "{query}".</span>}
        </div>
        {chosen && (
          <div className="add-repo-model">
            <span className="muted">Its branch</span>
            <StartFromPicker
              repo={chosen.name}
              revivable={revivable(chosen.name)}
              value={from?.repo === chosen.name ? from.start : (defaultStart(chosen.name) ?? null)}
              onChange={(v) => setFrom({ repo: chosen.name, start: v })}
            />
          </div>
        )}
        <div className="add-repo-model">
          <span className="muted">Its chats start on</span>
          <div className="segmented small">
            {agents.map((a) => (
              <button key={a.value} className={agent === a.value ? "active" : ""} onClick={() => (setAgent(a.value), setModel(""), setEffort(""))}>
                {a.label}
              </button>
            ))}
          </div>
          <select value={model} onChange={(e) => setModel(e.target.value)}>
            <option value="">{f.profile ? `as the ${f.profile} profile: ${choiceLabel(fromProfile, models)}` : "the agent's usual model"}</option>
            <ModelOptions models={models} omit={["default"]} />
          </select>
          {model && (
            <select value={effort} onChange={(e) => setEffort(e.target.value as Effort | "")}>
              <option value="">effort: default</option>
              {EFFORTS.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          )}
        </div>
        {error && <div className="del">{error}</div>}
        <div className="row">
          <span className="muted small">↑/↓ to pick, Enter adds it</span>
          <span className="spacer" />
          <button onClick={props.onCancel}>Cancel</button>
          <button className="primary" disabled={!chosen || busy} onClick={() => void add()}>
            {busy ? "Adding…" : chosen ? `Add ${repoLabel(chosen.name)}` : "Add"}
          </button>
        </div>
      </div>
    </div>
  );
}
