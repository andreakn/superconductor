// Configure → Jira → Clean up empty subtasks…: the subtasks Superconductor made in the old flow (before
// subtasks were made at PR time, DECISIONS 305) that never got a PR, to close the ones ticked.
import { useEffect, useState } from "react";
import type { EmptySubtask, SubtaskCloseOutcome } from "../../shared/types.ts";
import { askConfirm, DialogTitle } from "./Dialog.tsx";

const api = window.superconductor;

const why = (r: EmptySubtask) =>
  r.reason === "no-pr" ? "No PR" : r.reason === "unchecked" ? `Could not check: ${r.detail ?? "unknown"}` : `Not found in Jira${r.detail ? `: ${r.detail}` : ""}`;

export function EmptySubtasks({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<EmptySubtask[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [outcomes, setOutcomes] = useState<Record<string, SubtaskCloseOutcome>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api.emptySubtasks().then((r) => {
      if (!r.ok) return setError(r.error);
      setRows(r.value);
      setPicked(new Set(r.value.filter((x) => x.reason === "no-pr").map((x) => x.key)));
    });
  }, []);

  const closedOk = (key: string) => outcomes[key]?.ok === true;
  const toClose = [...picked].filter((k) => !closedOk(k));
  const close = async () => {
    const n = toClose.length;
    const ok = await askConfirm(
      `Close ${n} subtask${n === 1 ? "" : "s"} in Jira? Each moves to a done status: Won't Do, Cancelled or Closed where its project has one, else Done.`,
      { title: "Close subtasks", ok: `Close ${n}`, danger: true },
    );
    if (!ok) return;
    setBusy(true);
    const r = await api.closeSubtasks(toClose);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setError(null);
    setOutcomes((was) => ({ ...was, ...Object.fromEntries(r.value.map((o) => [o.key, o])) }));
    setPicked(new Set([...picked].filter((k) => !r.value.some((o) => o.key === k && o.ok))));
  };

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="dialog empty-subtasks" role="dialog" onKeyDown={(e) => e.key === "Escape" && !busy && onClose()}>
        <DialogTitle onClose={onClose} disabled={busy}>
          Clean up empty subtasks
        </DialogTitle>
        <p className="muted">
          Subtasks Superconductor made for a feature's repos (in its <code>jira.txt</code>, live or archived) that never got a PR and are not done
          in Jira. Subtasks made by people are never listed. Rows that could not be checked on GitHub start unticked.
        </p>
        {error && <div className="del">{error}</div>}
        {!rows && !error && <p className="muted">Looking through features, GitHub and Jira…</p>}
        {rows && !rows.length && <p>No empty subtasks.</p>}
        {rows && rows.length > 0 && (
          <table className="jira-repos">
            <thead>
              <tr>
                <th />
                <th>Key</th>
                <th>Summary</th>
                <th>Status</th>
                <th>Feature</th>
                <th>Repo</th>
                <th>Why</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const o = outcomes[r.key];
                return (
                  <tr key={r.key}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Close ${r.key}`}
                        disabled={busy || r.reason === "not-found" || closedOk(r.key)}
                        checked={picked.has(r.key)}
                        onChange={(e) => {
                          const next = new Set(picked);
                          if (e.target.checked) next.add(r.key);
                          else next.delete(r.key);
                          setPicked(next);
                        }}
                      />
                    </td>
                    <td>{r.url ? <button className="link" onClick={() => void api.openUrl(r.url!)}>{r.key}</button> : <code>{r.key}</code>}</td>
                    <td>{r.summary}</td>
                    <td>
                      {o ? o.ok ? <span className="add">✓ {o.status}</span> : <span className="del" title={o.error}>✗ {o.error}</span> : r.status}
                    </td>
                    <td>
                      {r.feature}
                      {r.archived && <span className="muted"> (archived)</span>}
                    </td>
                    <td>{r.repo}</td>
                    <td className={r.reason === "no-pr" ? undefined : "muted"}>{why(r)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <div className="row">
          <span className="spacer" />
          <button onClick={onClose} disabled={busy}>
            Done
          </button>
          {rows && rows.length > 0 && (
            <button className="primary" disabled={busy || !toClose.length} onClick={() => void close()}>
              {busy ? "Closing…" : `Close ${toClose.length} subtask${toClose.length === 1 ? "" : "s"}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
