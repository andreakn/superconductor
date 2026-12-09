// Dropping a repo from a feature: archive it (its worktree goes; its branch and PR stay, to be revived
// in the feature later, and it shows in the repertoire as an orphan), or delete it (PR closed, branch
// deleted here and on origin).
import { useState } from "react";
import type { Feature, FeatureRepo } from "../../shared/types.ts";
import { repoLabel } from "./labels.ts";
import { askConfirm, DialogTitle, tell } from "./Dialog.tsx";

const api = window.superconductor;

export function DropRepoDialog(props: {
  f: Feature;
  repo: FeatureRepo;
  /** What the repo row knows now. */
  uncommitted: number;
  unpushed: number;
  pr?: { number: number; state: string } | null;
  onClose: () => void;
  onDropped: () => void;
}) {
  const { f, repo } = props;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const openPr = props.pr && (props.pr.state === "OPEN" || props.pr.state === "DRAFT") ? props.pr : null;
  const theirs = repo.adopted?.byOther;
  const drop = async (mode: "archive" | "delete") => {
    setBusy(mode === "archive" ? "Archiving…" : "Deleting…");
    setError(null);
    const r = await api.dropRepo(f.id, repo.name, mode);
    setBusy(null);
    if (!r.ok) return setError(r.error);
    if (r.value.warnings.length) void tell(`Dropped, with warnings:\n${r.value.warnings.join("\n")}`);
    props.onDropped();
  };
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && props.onClose()}>
      <div className="dialog drop-repo-dialog" role="dialog">
        <DialogTitle onClose={props.onClose} disabled={Boolean(busy)}>
          Drop {repoLabel(repo.name)} from this feature
        </DialogTitle>
        <p className="muted">
          Its worktree goes (its programs and terminals are stopped). Branch <code>{repo.branch}</code>
          {openPr ? `, PR #${openPr.number} open` : ""}.
        </p>
        {props.uncommitted > 0 && <p className="del">{props.uncommitted} uncommitted change{props.uncommitted === 1 ? "" : "s"} will be lost either way: commit them first to keep them.</p>}
        <div className="drop-choices">
          <button className="drop-choice" disabled={Boolean(busy)} onClick={() => void drop("archive")}>
            <b>Archive it</b>
            <span className="muted small">
              The branch{openPr ? ` and PR #${openPr.number}` : ""} stay{openPr ? "" : "s"}
              {props.unpushed > 0 ? ` (with its ${props.unpushed} unpushed commit${props.unpushed === 1 ? "" : "s"})` : ""}. Add {repoLabel(repo.name)} again to revive it here; until then it is in the repertoire under Dropped repos.
            </span>
          </button>
          <button className="drop-choice danger" disabled={Boolean(busy)} onClick={() => void askConfirm(`Delete ${repoLabel(repo.name)}'s branch ${repo.branch}?`, { danger: true }).then((ok) => void (ok && drop("delete")))}>
            <b>Delete it</b>
            <span className="muted small">
              {theirs
                ? `It is ${repo.adopted?.author ?? "someone else"}'s branch: only the worktree and its chats go; their branch and PR are left alone.`
                : `${openPr ? `PR #${openPr.number} is closed, the` : "The"} branch is deleted here and on origin${props.unpushed > 0 ? ` (${props.unpushed} unpushed commit${props.unpushed === 1 ? "" : "s"} lost)` : ""}, and its chats go.`}
            </span>
          </button>
        </div>
        {error && <div className="del">{error}</div>}
        <div className="row">
          {busy && <span className="muted">{busy}</span>}
          <span className="spacer" />
          <button disabled={Boolean(busy)} onClick={props.onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
