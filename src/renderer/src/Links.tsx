// A feature's links to other features (live or archived) for context: chips in its header that
// open them, and "+ link" with a search over every feature. The agents read linked features'
// files and chats (see linkedText in core/mcp.ts).
import { useState } from "react";
import { nameLabel } from "../../shared/songs.ts";
import type { ArchivedFeature, Feature, FeatureLink } from "../../shared/types.ts";
import { dispatch } from "./commands.ts";
import { tell } from "./Dialog.tsx";
import { usePopover } from "./popover.ts";

const api = window.superconductor;

type Candidate = FeatureLink & { archived?: string; folder?: string };

export function LinkedFeatures({ f }: { f: Feature }) {
  const [open, setOpen] = useState(false);
  const [button, place] = usePopover(open, 380);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [archived, setArchived] = useState<ArchivedFeature[]>([]);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const links = f.links ?? [];

  const show = async () => {
    setOpen(true);
    setQuery("");
    setAt(0);
    const [state, ended] = await Promise.all([api.getState(), api.archivedFeatures()]);
    setArchived(ended);
    setCandidates([
      ...state.features.filter((x) => !x.archived).map((x) => ({ featureId: x.id, name: x.name, ...(x.title ? { title: x.title } : {}) })),
      ...ended.map((a) => ({ featureId: a.id, name: a.name, ...(a.title ? { title: a.title } : {}), archived: a.archivedAt, folder: a.folder })),
    ].filter((c) => c.featureId !== f.id && !links.some((l) => l.featureId === c.featureId)));
  };
  const q = query.trim().toLowerCase();
  const matches = (candidates ?? []).filter((c) => !q || `${c.name} ${nameLabel(c.name)} ${c.title ?? ""}`.toLowerCase().includes(q));
  const link = async (c: Candidate) => {
    const r = await api.linkFeature(f.id, { featureId: c.featureId, name: c.name, ...(c.title ? { title: c.title } : {}) });
    if (!r.ok) return void tell(r.error);
    setOpen(false);
  };
  /** A linked feature opens as itself: live, or read-only from the archive. */
  const openLinked = async (l: FeatureLink) => {
    const state = await api.getState();
    if (state.features.some((x) => x.id === l.featureId && !x.archived)) return dispatch(`openFeature:${l.featureId}`);
    const a = (archived.length ? archived : await api.archivedFeatures()).find((x) => x.id === l.featureId);
    if (a) dispatch(`openEnded:${a.folder}`);
    else void tell(`${nameLabel(l.name)} is gone (deleted).`);
  };

  return (
    <span className="linked-features info-wrap">
      {links.map((l) => (
        <span key={l.featureId} className="link-chip" title={`Linked for context${l.title ? `: ${l.title}` : ""}. The agents read its files and chats. Click to open it.`}>
          <button className="link" onClick={() => void openLinked(l)}>
            🔗 {nameLabel(l.name)}
          </button>
          {!f.archived && (
            <button className="link chip-x" title="Unlink it" onClick={() => void api.unlinkFeature(f.id, l.featureId)}>
              ×
            </button>
          )}
        </span>
      ))}
      {!f.archived && (
        <button ref={button} className="link-add" title="Link another feature (live or archived) for context: the agents read its brief, plan, log, artifacts and chats" onClick={() => void show()}>
          🔗 link
        </button>
      )}
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover fixed add-repo-popover" style={place}>
            <input
              autoFocus
              value={query}
              placeholder="Search features, live and archived…"
              onChange={(e) => {
                setQuery(e.target.value);
                setAt(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") (e.preventDefault(), setAt(Math.min(at + 1, matches.length - 1)));
                if (e.key === "ArrowUp") (e.preventDefault(), setAt(Math.max(at - 1, 0)));
                if (e.key === "Enter" && matches[at]) (e.preventDefault(), void link(matches[at]));
                if (e.key === "Escape") setOpen(false);
              }}
            />
            <div className="add-repo-list">
              {!candidates && <span className="muted small">Loading…</span>}
              {matches.map((c, i) => (
                <button key={c.featureId} className={`add-repo-item${i === at ? " at" : ""}`} onMouseEnter={() => setAt(i)} onClick={() => void link(c)}>
                  <b>{nameLabel(c.name)}</b>
                  {c.title && <span className="muted small">{c.title}</span>}
                  {c.archived && <span className="muted small">archived {c.archived.slice(0, 10)}</span>}
                </button>
              ))}
              {candidates && !matches.length && <span className="muted small">No feature matches.</span>}
            </div>
          </div>
        </>
      )}
    </span>
  );
}
