// The feature's Jira tab: its task and each repo's key, with their branches and PRs. Every change
// keeps the rule that a repo's local and remote branch names carry its key (core/features.ts,
// rekeyRepo): a PR moves to the renamed branch only after the user confirms here, and never when a
// human reviews it.
import { useState } from "react";
import { parseKeyLike } from "../../shared/jirakey.ts";
import type { Feature, FeatureJira, FeatureOverview, JiraAlignment, JiraConcert, JiraStatus, RekeyPreview, Result, TaskChangePlan } from "../../shared/types.ts";
import { askChoice, askConfirm, askText, DialogTitle, tell } from "./Dialog.tsx";
import { repoLabel } from "./labels.ts";
import { JiraSetStatus, type MovedIssues } from "./JiraSetStatus.tsx";
import { JiraStatusChip } from "./Overview.tsx";
import { taskKeyFor } from "./jiraCheck.ts";

const api = window.superconductor;

/** What a change did, in lines for the window. */
export function alignmentLines(a: JiraAlignment): string[] {
  return [
    a.created.length ? `Created ${a.created.length === 1 ? "subtask" : "subtasks"} ${a.created.join(", ")}.` : "",
    ...a.renamed.map((x) => `${repoLabel(x.repo)}: branch renamed to ${x.to}.`),
    ...a.repushed.map((x) => `${repoLabel(x.repo)}: branch renamed and pushed as ${x.to}; ${x.from} deleted on origin.`),
    ...a.movedPr.map((x) => `${repoLabel(x.repo)}: PR #${x.from} moved to #${x.to} on the renamed branch; #${x.from} closed with a link.`),
    ...a.skipped.map((r) => `${repoLabel(r)}: a taken-over branch, so its name stays.`),
    ...a.refused.map((x) => `${repoLabel(x.repo)}: key not changed, because ${x.why}.`),
    a.warning ?? "",
  ].filter(Boolean);
}

/** A key typed or pasted (a key, or a Jira URL with one); null when cancelled or not a key. */
async function askKey(title: string, value = ""): Promise<string | null> {
  const typed = await askText({ title, label: "The issue's key or its Jira URL", value, placeholder: "e.g. ABC-1234", ok: "Next" });
  if (!typed) return null;
  const key = parseKeyLike(typed);
  if (!key) void tell(`"${typed}" is not a Jira key.`);
  return key;
}

/**
 * Asks before a repo's key changes: a PR to move is confirmed (named), a refusal is explained.
 * The movePr flag to pass on; null: do not go on.
 */
async function confirmRekey(repo: string, p: RekeyPreview): Promise<{ movePr: boolean } | null> {
  if (p.kind === "refused") {
    void tell(`${repoLabel(repo)} keeps its key: ${p.why}.`);
    return null;
  }
  if (p.kind !== "move") return { movePr: false };
  const c = await askChoice({
    title: `Move PR #${p.pr.number}?`,
    body:
      `${repoLabel(repo)}'s open PR #${p.pr.number} "${p.pr.title}" is on a branch without the new key. ` +
      `Its branch is renamed and pushed, the same PR (title, description, base, draft, labels, assignees) is opened on it, ` +
      `#${p.pr.number} is closed with a link to the new one, and the old branch is deleted on origin. No human reviews it yet.`,
    buttons: [
      { id: "cancel", label: "Cancel" },
      { id: "move", label: `Move PR #${p.pr.number}`, primary: true },
    ],
  });
  return c?.id === "move" ? { movePr: true } : null;
}

export function JiraTab(props: {
  f: Feature;
  ov: FeatureOverview | null;
  jira: FeatureJira;
  site?: string;
  concerts: JiraConcert[];
  /** The orchestra's Jira status is manual: Superconductor moves the issues, and the user can take them over here. */
  manualStatus: boolean;
  moved: MovedIssues;
  onChanged: () => void;
}) {
  const { f, ov, jira, site, concerts } = props;
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<string[] | null>(null);
  const [plan, setPlan] = useState<TaskChangePlan | null>(null);
  const live = !f.archived;
  const settable = live && props.manualStatus;
  const setStatus = (j: JiraStatus | { key: string }) =>
    settable && (
      <JiraSetStatus
        featureId={f.id}
        issue={j.key}
        disabled={!!busy}
        onSet={(to) => {
          props.moved.note(j.key, to);
          props.onChanged();
        }}
        onGivenBack={() => {
          props.moved.forget(j.key);
          props.onChanged();
        }}
      />
    );

  const run = async (what: string, fn: () => Promise<Result<JiraAlignment> | null>) => {
    setBusy(what);
    try {
      const r = await fn();
      if (!r) return;
      if (!r.ok) return void tell(r.error);
      const lines = alignmentLines(r.value);
      setResult(lines.length ? lines : ["Nothing else needed changing."]);
    } finally {
      setBusy(null);
      props.onChanged();
    }
  };

  /** A repo's key changed (null: to the feature's task; "": to a subtask about to be created), asked first where it touches a PR. */
  const rekey = (repo: string, key: string | null, act: (movePr: boolean) => Promise<Result<JiraAlignment>>) =>
    run(`Changing ${repoLabel(repo)}…`, async () => {
      const p = await api.previewRekey(f.id, repo, key);
      if (!p.ok) return p;
      const go = await confirmRekey(repo, p.value);
      return go ? act(go.movePr) : null;
    });

  /** The task-change dialog for this key (it asks per repo). */
  const changeTask = async (key: string) => {
    setBusy("Asking Jira…");
    const p = await api.planTaskChange(f.id, key);
    setBusy(null);
    if (!p.ok) return void tell(p.error);
    setPlan(p.value);
  };

  const ovRepo = (name: string) => ov?.repos.find((r) => r.name === name);
  const taskStatus: JiraStatus | { key: string } | null = ov?.task && ov.task.key === jira.task ? ov.task : jira.task ? { key: jira.task } : null;

  return (
    <div className="plan-view jira-tab">
      <section className="jira-task-row">
        <h3>Feature task</h3>
        <div className="row wrap">
          {taskStatus ? (
            <>
              <JiraStatusChip j={props.moved.shown(taskStatus)} site={site} />
              {setStatus(taskStatus)}
              {(taskStatus as Partial<JiraStatus>).summary && <span className="jira-summary">{(taskStatus as JiraStatus).summary}</span>}
            </>
          ) : (
            <span className="muted">No task: each repo uses its own key, if it has one.</span>
          )}
          <span className="spacer" />
          {live && (
            <>
              <button
                disabled={!!busy}
                onClick={async () => {
                  const typed = await askKey(jira.task ? `Change the task ${jira.task}` : "Link a Jira task");
                  const key = typed && typed !== jira.task ? await taskKeyFor(typed, f.title ?? "", f.line, f.jiraConcert) : null;
                  if (key && key !== jira.task) void changeTask(key);
                }}
              >
                {jira.task ? "Change…" : "Link…"}
              </button>
              <button
                disabled={!!busy}
                onClick={async () => {
                  const summary = await askText({ title: "Create a Jira task", label: "Its summary", value: f.title ?? "", ok: "Create" });
                  if (!summary) return;
                  setBusy("Creating the task…");
                  const r = await api.createFeatureTask(f.id, summary, false);
                  setBusy(null);
                  if (!r.ok) return void tell(r.error);
                  if (r.value.warning) void tell(r.value.warning);
                  void changeTask(r.value.task);
                }}
              >
                Create task
              </button>
              {jira.task && (
                <button
                  disabled={!!busy}
                  onClick={() => void askConfirm(`Unlink ${jira.task}? Repos with their own key keep it; branch names stay as they are.`).then((ok) => void (ok && run("Unlinking…", () => api.setFeatureTask(f.id, null))))}
                >
                  Unlink
                </button>
              )}
              {concerts.length > 0 && (
                <select
                  className={`line-chip${f.jiraConcert ? "" : " none"}`}
                  value={concerts.some((c) => c.name === f.jiraConcert) ? f.jiraConcert : ""}
                  title="The concert (a Jira filter or board) this feature's new Jira task and subtasks are made to match: its project, labels and fields"
                  onChange={async (e) => {
                    const r = await api.setFeatureConcert(f.id, e.target.value || null);
                    if (!r.ok) void tell(r.error);
                  }}
                >
                  <option value="">no concert</option>
                  {concerts.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} concert
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>
      </section>

      <section>
        <h3>Musicians</h3>
        <table className="jira-repos">
          <thead>
            <tr>
              <th>Repo</th>
              <th>Key</th>
              <th>Local branch</th>
              <th>Remote branch</th>
              <th>PR</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {f.repos.map((r) => {
              const own = jira.subtasks[r.name];
              const key = own ?? jira.task;
              const o = ovRepo(r.name);
              const status = own ? (o?.jira ?? { key: own }) : taskStatus;
              const remote = o?.local?.upstream;
              const pr = o?.pr;
              return (
                <tr key={r.name}>
                  <td>
                    <b>{repoLabel(r.name)}</b>
                  </td>
                  <td>
                    {status ? <JiraStatusChip j={props.moved.shown(status)} site={site} /> : <span className="muted">none</span>}{" "}
                    {key && <span className="muted small">{own ? "own" : "feature task"}</span>}{" "}
                    {own && own !== jira.task && status && setStatus(status)}
                  </td>
                  <td>
                    <code>{r.branch}</code>
                  </td>
                  <td>{remote ? <code>{remote}</code> : <span className="muted small">not pushed</span>}</td>
                  <td>
                    {pr ? (
                      <a href="#" onClick={(e) => (e.preventDefault(), void api.openUrl(pr.url))}>
                        #{pr.number}
                        {pr.state !== "OPEN" && ` ${pr.state.toLowerCase()}`}
                      </a>
                    ) : (
                      <span className="muted small">none</span>
                    )}
                  </td>
                  <td className="jira-actions">
                    {live && (
                      <>
                        <button
                          className="link"
                          disabled={!!busy}
                          onClick={async () => {
                            const k = await askKey(`${repoLabel(r.name)}'s Jira key`, own ?? "");
                            if (k && k !== own) void rekey(r.name, k, (movePr) => api.setRepoSubtask(f.id, r.name, k, { movePr }));
                          }}
                        >
                          Change…
                        </button>
                        {own && jira.task && (
                          <button className="link" disabled={!!busy} onClick={() => void rekey(r.name, null, (movePr) => api.setRepoSubtask(f.id, r.name, null, { movePr }))}>
                            Use the feature's task
                          </button>
                        )}
                        {jira.task && (
                          <button className="link" disabled={!!busy} onClick={() => void rekey(r.name, "", (movePr) => api.createSubtask(f.id, r.name, { movePr }))}>
                            Create subtask
                          </button>
                        )}
                        {own && !jira.task && (
                          <button
                            className="link"
                            disabled={!!busy}
                            onClick={() => void askConfirm(`Unlink ${own} from ${repoLabel(r.name)}? Its branch names stay as they are.`).then((ok) => void (ok && run("Unlinking…", () => api.setRepoSubtask(f.id, r.name, null))))}
                          >
                            Unlink
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted small">
          A repo's key goes into its branch names, here and on origin. A pushed branch is pushed again under the new name; an open PR moves to it after you confirm, unless a person
          reviews it already: then the key stays.
        </p>
      </section>

      {busy && <div className="muted small">{busy}</div>}
      {result && (
        <section className="jira-result">
          <div className="row">
            <b>Done</b>
            <span className="spacer" />
            <button className="link" onClick={() => setResult(null)}>
              ×
            </button>
          </div>
          <ul>
            {result.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
      )}
      {plan && (
        <TaskChangeDialog
          f={f}
          plan={plan}
          onCancel={() => setPlan(null)}
          onApply={(choices, movePr) => {
            setPlan(null);
            void run(`Changing the task to ${plan.task}…`, () => api.applyTaskChange(f.id, plan.task, choices, { movePr }));
          }}
        />
      )}
    </div>
  );
}

/** Per repo: which of the new task's subtasks, a new one, the task itself, or (linked by hand) its own key. */
function TaskChangeDialog(props: { f: Feature; plan: TaskChangePlan; onCancel: () => void; onApply: (choices: Record<string, string>, movePr: boolean) => void }) {
  const { plan } = props;
  const [choices, setChoices] = useState<Record<string, string>>(() => Object.fromEntries(plan.repos.map((r) => [r.repo, r.preselect])));
  const moving = plan.repos.filter((r) => r.preview.kind === "move" && choices[r.repo] !== "keep");
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onCancel()}>
      <div className="dialog task-change" role="dialog">
        <DialogTitle onClose={props.onCancel}>
          Change the task to {plan.task}
          {plan.summary ? `: ${plan.summary}` : ""}
        </DialogTitle>
        <p className="muted small">Each repo gets a key under {plan.task}. Pick one of its subtasks, a new one, or the task itself.</p>
        <div className="task-change-list">
          {plan.repos.map((r) => {
            const p = r.preview;
            return (
              <label key={r.repo} className="choice-input">
                <span>
                  <b>{repoLabel(r.repo)}</b> <span className="muted small">now {r.current ?? "no key"}</span>
                </span>
                <select value={choices[r.repo]} onChange={(e) => setChoices({ ...choices, [r.repo]: e.target.value })}>
                  {r.keep && <option value="keep">Keep {r.keep}</option>}
                  {plan.subtasks.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.key}: {s.summary}
                    </option>
                  ))}
                  {plan.canCreate && <option value="create">Create new subtask under {plan.task}</option>}
                  <option value="task">{plan.task} itself</option>
                </select>
                {p.kind === "move" && choices[r.repo] !== "keep" && <span className="small warn-text">Its open PR #{p.pr.number} moves to the renamed branch.</span>}
                {p.kind === "refused" && choices[r.repo] !== "keep" && <span className="small warn-text">Keeps {r.current ?? "its key"}: {p.why}.</span>}
                {p.kind === "repush" && choices[r.repo] !== "keep" && <span className="muted small">Its pushed branch is pushed again under the new name.</span>}
              </label>
            );
          })}
        </div>
        <div className="row">
          <span className="spacer" />
          <button onClick={props.onCancel}>Cancel</button>
          <button className="primary" onClick={() => props.onApply(choices, moving.length > 0)}>
            {moving.length ? `Change task and move ${moving.map((r) => `#${(r.preview as { pr: { number: number } }).pr.number}`).join(", ")}` : "Change task"}
          </button>
        </div>
      </div>
    </div>
  );
}
