// "Set status…" beside an issue on the Jira tab, in an orchestra with manual Jira status: the moves Jira offers for the
// issue now (its own workflow, asked when opened), each by the status it leads to. Main checks it all again (core/features.ts).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FeatureOverview, JiraMove, JiraStatus } from "../../shared/types.ts";
import { tell } from "./Dialog.tsx";

const api = window.superconductor;
type Issue = JiraStatus | { key: string };
/** `shown`: an issue as its chip should show it; `note`: the user just moved it. */
export type MovedIssues = { shown: (j: Issue) => Issue; note: (j: Issue, to: JiraMove) => void };

/**
 * The issues just moved here, for every chip of the feature: Jira's search (the overview) can answer with an old
 * status for some seconds after a move, so the new one is shown until the overview has it, or one it did not have before.
 */
export function useMovedIssues(ov: FeatureOverview | null): MovedIssues {
  const [moved, setMoved] = useState<Record<string, { before: string[]; to: JiraMove }>>({});
  useEffect(() => {
    const now: (Issue | undefined)[] = [ov?.task, ...(ov?.repos.map((r) => r.jira) ?? [])];
    setMoved((m) => {
      const caughtUp = (key: string) => {
        const j = now.find((x) => x?.key === key);
        return j !== undefined && "status" in j && (j.status === m[key].to.status || !m[key].before.includes(j.status));
      };
      const left = Object.entries(m).filter(([key]) => !caughtUp(key));
      return left.length === Object.keys(m).length ? m : Object.fromEntries(left);
    });
  }, [ov]);
  return {
    shown: (j) => {
      const m = moved[j.key];
      return m && "status" in j && m.before.includes(j.status) ? { ...j, status: m.to.status, category: m.to.category } : j;
    },
    note: (j, to) => {
      if (!("status" in j)) return;
      // Moved again before the overview caught up: the status in between is an old one too.
      setMoved((m) => ({ ...m, [j.key]: { before: [j.status, ...(m[j.key] ? [...m[j.key].before, m[j.key].to.status] : [])], to } }));
    },
  };
}

const failed = (e: Error) => ({ ok: false as const, error: e.message });

export function JiraSetStatus(props: { featureId: string; issue: string; disabled: boolean; onSet: (to: JiraMove) => void }) {
  const { featureId, issue } = props;
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  /** null: still asking Jira. */
  const [moves, setMoves] = useState<JiraMove[] | null>(null);
  const [setting, setSetting] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  /** Counts the openings: an answer to an earlier one is dropped. */
  const opened = useRef(0);
  const close = () => {
    opened.current++;
    setAt(null);
  };
  useEffect(() => {
    if (!at) return;
    const away = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("mousedown", away);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("mousedown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [at]);
  const open = async () => {
    const b = button.current!.getBoundingClientRect();
    const mine = ++opened.current;
    setMoves(null);
    setAt({ x: Math.max(8, Math.min(b.left, window.innerWidth - 280)), y: b.bottom + 4 });
    const r = await api.jiraMoves(featureId, issue).catch(failed);
    if (mine !== opened.current) return;
    if (r.ok) return setMoves(r.value);
    close();
    void tell(r.error);
  };
  const set = async (to: JiraMove) => {
    close();
    setSetting(true);
    const r = await api.setJiraStatus(featureId, issue, to.id).catch(failed);
    setSetting(false);
    if (r.ok) props.onSet(to);
    else void tell(r.error);
  };
  return (
    <>
      <button
        ref={button}
        className="link jira-set-status"
        disabled={props.disabled || setting}
        aria-expanded={Boolean(at)}
        title={`Move ${issue} to another status in Jira`}
        onClick={() => (at ? close() : void open())}
      >
        {setting ? "Setting…" : "Set status…"}
      </button>
      {at &&
        createPortal(
          <div ref={ref} className="menu jira-moves" style={{ left: at.x, top: at.y }}>
            {!moves && <span className="muted">Asking Jira…</span>}
            {moves?.length === 0 && <span className="muted">Jira offers no other status for {issue} now.</span>}
            {moves?.map((m) => (
              <button key={m.id} onClick={() => void set(m)}>
                {m.status}
                {m.name !== m.status && <span className="muted small"> ({m.name})</span>}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
