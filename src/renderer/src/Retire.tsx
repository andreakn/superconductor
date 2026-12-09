import { useEffect, useState } from "react";
import type { Feature, RetireMode, RetirePlan } from "../../shared/types.ts";
import { repoLabel } from "./labels.ts";
import { nameLabel } from "../../shared/songs.ts";
import { askConfirm, DialogTitle } from "./Dialog.tsx";

const api = window.superconductor;

/**
 * Archive or delete a feature. Both close its open PRs and delete its
 * branches; archive moves the folder and chat logs to the archive folder,
 * delete deletes them. Shows first what would be lost.
 */
export function RetireDialog(props: {
  f: Feature;
  /** Called once confirmed: the parent closes this dialog and does the work in the background. */
  onRetire: (mode: RetireMode) => void;
  onCancel: () => void;
}) {
  const { f } = props;
  const [plan, setPlan] = useState<RetirePlan | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api.retirePlan(f.id).then((r) => (r.ok ? setPlan(r.value) : setError(r.error)));
  }, [f.id]);

  async function go(mode: RetireMode) {
    if (mode === "delete" && !(await askConfirm(`Delete ${nameLabel(f.name)} for good? Its folder and chat logs are not kept anywhere.`, { danger: true }))) return;
    props.onRetire(mode);
  }

  const open = plan?.repos.filter((r) => r.pr && (r.pr.state === "OPEN" || r.pr.state === "DRAFT")) ?? [];
  const losing = plan?.repos.filter((r) => r.uncommitted || r.unpushed) ?? [];

  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onCancel()}>
      <div className="dialog retire-dialog" role="dialog" onKeyDown={(e) => e.key === "Escape" && props.onCancel()}>
        <DialogTitle onClose={props.onCancel}>
          Archive or delete {nameLabel(f.name)}
          {f.title ? <span className="muted"> · {f.title}</span> : null}
        </DialogTitle>
        <div className="retire-body">
          {!plan && !error && <div className="muted">Looking at its repos, branches and PRs…</div>}
          {plan && (
            <>
              <p className="muted small">Either way, its open PRs are closed and its branches deleted, here and on GitHub.</p>
              <div className="retire-repos">
                {plan.repos.length === 0 && <div className="muted small">No repos.</div>}
                {plan.repos.map((r) => (
                  <div key={r.repo} className="retire-repo">
                    <div>
                      <b>{repoLabel(r.repo)}</b> <code>{r.branch}</code>{" "}
                      {r.keepBranch ? <span className="muted small">kept ({r.keepBranch})</span> : <span className="muted small">deleted</span>}
                    </div>
                    {r.pr && (
                      <div className="small">
                        PR #{r.pr.number} {r.pr.title ? <span className="muted">{r.pr.title}</span> : null} ·{" "}
                        {r.pr.state === "OPEN" || r.pr.state === "DRAFT" ? (
                          <b className="del">{r.pr.state.toLowerCase()}: will be closed</b>
                        ) : (
                          <span className="muted">{r.pr.state.toLowerCase()}</span>
                        )}
                      </div>
                    )}
                    {r.prError && <div className="small del">PR unknown: {r.prError}</div>}
                    {(r.uncommitted > 0 || r.unpushed > 0) && (
                      <div className="small del">
                        ⚠ lost:{" "}
                        {[r.uncommitted && `${r.uncommitted} uncommitted change(s)`, r.unpushed && `${r.unpushed} unpushed commit(s)`].filter(Boolean).join(", ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              <p className="small">
                <b>Archive</b> moves the feature folder (brief, plan, log) and its chat logs to <code>{plan.archiveTo}</code>.{" "}
                <b>Delete</b> deletes them.
              </p>
              {(open.length > 0 || losing.length > 0) && (
                <p className="small del">
                  {open.length > 0 && `${open.length} open PR(s) will be closed. `}
                  {losing.length > 0 && `Work in ${losing.map((r) => r.repo).join(", ")} is not pushed and will be lost.`}
                </p>
              )}
            </>
          )}
          {error && <div className="del">{error}</div>}
        </div>
        <div className="row">
          <span className="spacer" />
          <button onClick={props.onCancel}>
            Cancel
          </button>
          <button className="danger" disabled={!plan} onClick={() => void go("delete")}>
            Delete
          </button>
          <button className="primary" disabled={!plan} onClick={() => void go("archive")} autoFocus>
            Archive
          </button>
        </div>
      </div>
    </div>
  );
}
