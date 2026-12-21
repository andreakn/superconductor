// Live features that change the same files in a repo as this one (core/overlaps.ts): one chip, "X files shared
// with Y features", on the Board row and in the feature header; clicking it opens a dialog that lists each other
// feature by title with its files. Main refreshes them on its own pass and says when they change.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { FileOverlap } from "../../shared/types.ts";
import { nameLabel } from "../../shared/songs.ts";
import { DialogTitle } from "./Dialog.tsx";
import { repoLabel } from "./labels.ts";
import { overlapChipText, overlapLabel, overlapsWith, type OverlapWith } from "./overlapsText.ts";

const api = window.superconductor;

let all: Record<string, FileOverlap[]> = {};
const listeners = new Set<() => void>();
let started = false;
const set = (next: Record<string, FileOverlap[]>) => {
  all = next ?? {};
  for (const l of listeners) l();
};
function start(): void {
  if (started) return;
  started = true;
  api.onOverlapsChanged(set);
  void api.overlaps().then(set, () => {});
}

/** The feature's overlaps with other live features, kept up to date. */
export function useOverlaps(featureId: string): OverlapWith[] {
  const [, bump] = useState(0);
  useEffect(() => {
    start();
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return overlapsWith(all[featureId] ?? []);
}

const files = (n: number) => `${n} file${n === 1 ? "" : "s"}`;

/** The chip: "X files shared with Y features"; clicking it opens the dialog (`open`: its titles open that feature). */
export function OverlapChips({ featureId, open }: { featureId: string; open?: (featureId: string) => void }) {
  const ws = useOverlaps(featureId);
  const [shown, setShown] = useState(false);
  if (!ws.length) return null;
  return (
    <>
      <span
        className="chip overlap-chip clickable"
        title="Other live features change the same files: click for details"
        onClick={(e) => {
          e.stopPropagation();
          setShown(true);
        }}
      >
        {overlapChipText(ws)}
      </span>
      {shown && <OverlapsDialog ws={ws} open={open} onClose={() => setShown(false)} />}
    </>
  );
}

/** Each other feature by title (most shared files first) and, per repo, the files both change. */
function OverlapsDialog({ ws, open, onClose }: { ws: OverlapWith[]; open?: (featureId: string) => void; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  // On the body, out of the header's or Board row's layout; clicks still bubble through React to the row, which opens
  // its feature on click, so they stop at the backdrop.
  return createPortal(
    <div className="dialog-backdrop" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog overlaps-dialog" role="dialog" aria-label="Shared files">
        <DialogTitle onClose={onClose}>Shared files</DialogTitle>
        <p className="muted">Other live features change the same files; whoever merges second resolves the conflicts.</p>
        <div className="overlaps-list">
          {ws.map((w) => (
            <section key={w.featureId} className="overlaps-feature">
              <div className="overlaps-feature-head">
                {open ? (
                  <button
                    className="link overlaps-open"
                    title="Open this feature"
                    onClick={() => {
                      onClose();
                      open(w.featureId);
                    }}
                  >
                    {overlapLabel(w)}
                  </button>
                ) : (
                  <b>{overlapLabel(w)}</b>
                )}
                {w.title?.trim() && <span className="muted small">{nameLabel(w.song)}</span>}
                <span className="spacer" />
                <span className="muted small">{files(w.count)}</span>
              </div>
              {w.byRepo.map((r) => (
                <div key={r.repo} className="overlaps-repo">
                  <span className="small">{repoLabel(r.repo)}</span>
                  <ul>
                    {r.files.map((f) => (
                      <li key={f}>
                        <code>{f}</code>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
