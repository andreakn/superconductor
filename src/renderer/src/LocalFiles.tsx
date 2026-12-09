// The feature's local files (.env, *.local.*) out of step with the repos' main
// checkouts (core/localsync.ts): a banner under the header that offers to take
// the main checkout's copy, send the feature's back (the other features are
// then offered it), or leave it as it is.
import { type ReactNode, useEffect, useState } from "react";
import { changedSpan, foldSame, lineDiff, type SideRow, sideBySide } from "../../shared/linediff.ts";
import type { Feature, LocalDrift } from "../../shared/types.ts";
import { repoLabel } from "./labels.ts";
import { askConfirm, CloseX, tell } from "./Dialog.tsx";

const api = window.superconductor;

const WHAT: Record<LocalDrift["change"], string> = {
  source: "changed in the main checkout",
  feature: "changed here",
  both: "changed here and in the main checkout",
  new: "new in the main checkout",
  differs: "differs from the main checkout",
};

type Row = { repo: string; d: LocalDrift };

export function LocalFilesOffer({ f }: { f: Feature }) {
  const rows: Row[] = f.repos.flatMap((r) => (r.localDrift ?? []).map((d) => ({ repo: r.name, d })));
  const [busy, setBusy] = useState(false);
  // The file in the compare dialog, and where it was in the list (the next one takes its place once it is dealt with).
  const [comparing, setComparing] = useState<{ key: string; at: number } | null>(null);
  const keyOf = (row: Row) => `${row.repo}/${row.d.path}`;
  useEffect(() => {
    if (!comparing || rows.some((r) => keyOf(r) === comparing.key)) return;
    const next = rows[Math.min(comparing.at, rows.length - 1)];
    setComparing(next ? { key: keyOf(next), at: comparing.at } : null);
  });
  if (f.archived || !rows.length) return null;
  const many = f.repos.filter((r) => r.localDrift?.length).length > 1;
  const name = (row: Row) => (many ? `${repoLabel(row.repo)}/${row.d.path}` : row.d.path);

  const act = async (picked: Row[], how: "take" | "send" | "keep") => {
    const names = picked.map(name).join(", ");
    if (how === "send" && !(await askConfirm(`Copy ${names} from this feature into the main checkout, overwriting it there?\nThe other features using it are offered the change.`))) return;
    const overwrites = picked.filter((r) => ["feature", "both", "differs"].includes(r.d.change));
    if (how === "take" && overwrites.length && !(await askConfirm(`Overwrite this feature's ${overwrites.map(name).join(", ")} with the main checkout's? Its changes here are lost.`, { danger: true }))) return;
    setBusy(true);
    try {
      for (const repo of new Set(picked.map((r) => r.repo))) {
        const res = await api.syncLocalFiles(f.id, repo, picked.filter((r) => r.repo === repo).map((r) => r.d.path), how);
        if (!res.ok) void tell(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const updates = rows.filter((r) => r.d.change === "source" || r.d.change === "new");
  const open = comparing ? rows.findIndex((r) => keyOf(r) === comparing.key) : -1;
  return (
    <div className="local-files-offer">
      <div className="local-files-head">
        <span>
          <strong>Local files</strong> out of step with the main checkout
          <span className="muted"> (gitignored files copied into this feature)</span>
        </span>
        <span className="spacer" />
        {updates.length > 1 && (
          <button className="primary" disabled={busy} onClick={() => void act(updates, "take")} title="Copy every file changed or added in the main checkout into this feature">
            Take all {updates.length} updates
          </button>
        )}
      </div>
      {rows.map((row, i) => (
        <div key={keyOf(row)} className="local-file">
          <div className="local-file-row">
            <code>{name(row)}</code>
            <span className={`muted local-${row.d.change}`}>{WHAT[row.d.change]}</span>
            <span className="spacer" />
            <button onClick={() => setComparing({ key: keyOf(row), at: i })} title="See the two copies side by side before choosing">
              Compare…
            </button>
            <Actions row={row} busy={busy} act={act} />
          </div>
        </div>
      ))}
      {open >= 0 && (
        <CompareDialog
          featureId={f.id}
          row={rows[open]}
          name={name(rows[open])}
          at={open}
          count={rows.length}
          onNav={(i) => setComparing({ key: keyOf(rows[i]), at: i })}
          onClose={() => setComparing(null)}
          actions={<Actions row={rows[open]} busy={busy} act={act} />}
        />
      )}
    </div>
  );
}

/** What can be done with a file out of step: take the main checkout's, send the feature's, or leave both. */
function Actions({ row, busy, act }: { row: Row; busy: boolean; act: (rows: Row[], how: "take" | "send" | "keep") => Promise<void> }) {
  const c = row.d.change;
  // Changed only in the main checkout: sending would put the feature's older copy back over it.
  const canSend = c !== "new" && c !== "source";
  return (
    <>
      <button className={c === "source" || c === "new" ? "primary" : ""} disabled={busy} onClick={() => void act([row], "take")} title="Copy the main checkout's file into this feature">
        {c === "new" ? "Copy in" : c === "source" ? "Take update" : "Take main checkout's"}
      </button>
      {canSend && (
        <button
          className={c === "feature" ? "primary" : ""}
          disabled={busy}
          onClick={() => void act([row], "send")}
          title="Copy this feature's file into the main checkout; the other features using it are offered it"
        >
          {c === "feature" ? "Send to main checkout" : "Send this one"}
        </button>
      )}
      <button className="link" disabled={busy} onClick={() => void act([row], "keep")} title="Leave both copies as they are; asked again once either changes">
        Leave as is
      </button>
    </>
  );
}

/** A line with the part that differs from its counterpart marked. */
function Marked({ text, other }: { text: string; other?: string }) {
  if (other === undefined) return <>{text}</>;
  const { head, tail } = changedSpan(text, other);
  if (head + tail >= text.length) return <>{text}</>;
  return (
    <>
      {text.slice(0, head)}
      <mark>{text.slice(head, text.length - tail)}</mark>
      {text.slice(text.length - tail)}
    </>
  );
}

/** The two copies of a file side by side (main checkout left, this feature right), with what to do about it. */
function CompareDialog(props: { featureId: string; row: Row; name: string; at: number; count: number; onNav: (i: number) => void; onClose: () => void; actions: ReactNode }) {
  const { repo, d } = props.row;
  const [pair, setPair] = useState<{ source: string | null; feature: string | null } | string | null>(null);
  const [all, setAll] = useState(false);
  const [shown, setShown] = useState<Set<number>>(new Set());
  useEffect(() => {
    setPair(null);
    setShown(new Set());
    void api.localFilePair(props.featureId, repo, d.path).then((r) => setPair(r.ok ? r.value : r.error));
  }, [props.featureId, repo, d.path, d.change]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") props.onClose();
      if (e.key === "ArrowLeft" && props.at > 0) props.onNav(props.at - 1);
      if (e.key === "ArrowRight" && props.at < props.count - 1) props.onNav(props.at + 1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const diff = pair && typeof pair === "object" ? lineDiff(pair.source ?? "", pair.feature ?? "") : null;
  const rows = diff ? sideBySide(diff) : [];
  const changed = rows.filter((r) => r.kind !== "same").length;
  const items = all ? rows.map((row) => ({ row })) : foldSame(rows);
  const cell = (side: SideRow["left"], other: SideRow["left"], cls: string) =>
    side ? (
      <>
        <td className="ln">{side.n}</td>
        <td className={`code ${cls}`}>
          <Marked text={side.text} other={other?.text} />
        </td>
      </>
    ) : (
      <td className="code none" colSpan={2} />
    );
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="dialog local-compare" role="dialog">
        <div className="local-compare-head">
          <h2>
            <code>{props.name}</code> <span className={`muted local-${d.change}`}>{WHAT[d.change]}</span>
          </h2>
          <span className="spacer" />
          {props.count > 1 && (
            <span className="local-compare-nav">
              <button disabled={props.at === 0} onClick={() => props.onNav(props.at - 1)} title="Previous file (←)">
                ‹
              </button>
              <span className="muted small">
                {props.at + 1} of {props.count}
              </span>
              <button disabled={props.at === props.count - 1} onClick={() => props.onNav(props.at + 1)} title="Next file (→)">
                ›
              </button>
            </span>
          )}
          <CloseX onClose={props.onClose} />
        </div>
        {pair === null && <div className="muted small">Reading…</div>}
        {typeof pair === "string" && <div className="muted small">{pair}</div>}
        {pair && typeof pair === "object" && !diff && <div className="muted small">Too big to compare line by line.</div>}
        {diff && (
          <>
            <div className="local-compare-meta muted small">
              <span>
                {changed} line{changed === 1 ? "" : "s"} differ
              </span>
              <span className="spacer" />
              <label>
                <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show unchanged lines
              </label>
            </div>
            <div className="local-compare-body">
              <table className="diff side-by-side">
                <colgroup>
                  <col className="ln-col" />
                  <col />
                  <col className="ln-col" />
                  <col />
                </colgroup>
                <thead>
                  <tr>
                    <th colSpan={2}>Main checkout{pair && typeof pair === "object" && pair.source === null ? " (no file)" : ""}</th>
                    <th colSpan={2}>This feature{pair && typeof pair === "object" && pair.feature === null ? " (no file)" : ""}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.flatMap((it, i) => {
                    if ("row" in it) {
                      const r = it.row;
                      return [
                        <tr key={i} className={r.kind}>
                          {cell(r.left, r.kind === "change" ? r.right : undefined, r.kind === "same" ? "" : "del")}
                          {cell(r.right, r.kind === "change" ? r.left : undefined, r.kind === "same" ? "" : "add")}
                        </tr>,
                      ];
                    }
                    if (shown.has(it.gap.from))
                      return rows.slice(it.gap.from, it.gap.from + it.gap.hidden).map((r, k) => (
                        <tr key={`${i}-${k}`} className="same">
                          {cell(r.left, undefined, "")}
                          {cell(r.right, undefined, "")}
                        </tr>
                      ));
                    return [
                      <tr key={i} className="hunk">
                        <td colSpan={4}>
                          <button className="link" onClick={() => setShown(new Set([...shown, it.gap.from]))}>
                            ⋯ {it.gap.hidden} unchanged line{it.gap.hidden === 1 ? "" : "s"}
                          </button>
                        </td>
                      </tr>,
                    ];
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="local-compare-actions">
          <span className="muted small">{repoLabel(repo)}</span>
          <span className="spacer" />
          {props.actions}
          <button onClick={props.onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
