// Automations: the inbox of what waits for the user (automation runs to approve, revise or discard; and the wishes,
// auditions and repos out of tune, which open in their own views), then the automations themselves.
import { useState } from "react";
import {
  type Automation,
  type AutomationInput,
  type AutomationsOverview,
  type AutomationView,
  DAYS,
  type InboxRow,
  NAME_MAX,
  type RunAction,
  type RunState,
  type Schedule,
  scheduleText,
} from "../../shared/automations.ts";
import { DEFAULT_PROFILES } from "../../shared/chat.ts";
import { nameLabel } from "../../shared/songs.ts";
import type { LocalConfig, Result } from "../../shared/types.ts";
import { askConfirm, askText } from "./Dialog.tsx";
import { repoLabel } from "./labels.ts";
import type { RouterActions, Screen } from "./Router.tsx";

const api = window.superconductor;

/** "Mon 7 Dec, 14:30" */
const when = (t: number | string) => {
  const d = new Date(t);
  return `${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}, ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
};

const STATE_LABEL: Record<Exclude<RunState, "working">, string> = {
  asks: "asks you",
  failed: "failed",
  changes: "changes to look at",
  found: "found something",
  "no-report": "ended without a report",
  nothing: "nothing to do",
};

type Open = RouterActions["openInHall"];

export function AutomationsScreen(props: { view: AutomationsOverview | null; error: string | null; reload: () => Promise<void>; config: LocalConfig; onOpenFeature: Open; onScreen: (s: Screen) => void }) {
  const { view, config, reload } = props;
  /** The form: a new automation, one being edited, or closed. */
  const [form, setForm] = useState<Automation | "new" | null>(null);
  const inbox = view?.inbox ?? [];
  const list = view?.automations ?? [];
  const canAdd = (config.repos ?? []).length > 0;
  return (
    <div className="settings automations-view">
      <header className="ws-header">
        <h1>Automations</h1>
        <span className="muted">{view ? (inbox.length ? `${inbox.length} waiting for you` : "Nothing waits for you") : ""}</span>
        <span className="spacer" />
        <button className="primary" disabled={!canAdd || form === "new"} onClick={() => setForm("new")} title={canAdd ? "A prompt that runs by itself on a schedule" : "Add your repositories in Configure first"}>
          + New automation
        </button>
      </header>
      {props.error && <p className="del">{props.error}</p>}
      <section>
        <h2>Inbox</h2>
        {view && !inbox.length && <p className="muted small">Runs that found or changed something come here, with the wishes that need you, the auditions ready to post and the repos out of tune.</p>}
        {inbox.map((r) => (
          <Row key={r.key} r={r} reload={reload} onOpenFeature={props.onOpenFeature} onScreen={props.onScreen} />
        ))}
      </section>
      <section>
        <h2>Your automations</h2>
        <p className="muted small">
          Each run is a sketch of its own with a worktree of the repo. It never pushes: you look at its changes here first, and <b>Approve</b> has its agent open the PR. A run that finds
          nothing and leaves nothing archives itself. A time that comes while the last run is still working or waiting for you is skipped; times missed while Superconductor was closed are made
          up for with one run.
        </p>
        {form === "new" && <Form config={config} onClose={() => setForm(null)} reload={reload} />}
        {view && !list.length && form !== "new" && <p className="muted">No automations yet.</p>}
        {list.map((a) =>
          form !== "new" && form?.id === a.id ? (
            <Form key={a.id} config={config} was={a} onClose={() => setForm(null)} reload={reload} />
          ) : (
            <Item key={a.id} a={a} reload={reload} onEdit={() => setForm(a)} onOpenFeature={props.onOpenFeature} />
          ),
        )}
      </section>
    </div>
  );
}

/** Runs one call at a time, with what went wrong. */
function useAct(reload: () => Promise<void>) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = async (what: string, fn: () => Promise<Result<unknown>>): Promise<boolean> => {
    setBusy(what);
    setError(null);
    const r = await fn().catch((e: Error) => ({ ok: false as const, error: e.message }));
    setBusy(null);
    if (!r.ok) setError(r.error);
    await reload();
    return r.ok;
  };
  return { busy, error, act };
}

function Row({ r, reload, onOpenFeature, onScreen }: { r: InboxRow; reload: () => Promise<void>; onOpenFeature: Open; onScreen: (s: Screen) => void }) {
  const { busy, error, act } = useAct(reload);
  if (r.kind === "run") return <RunRow r={r} reload={reload} onOpen={() => onOpenFeature(r.featureId, r.hall, { changes: r.repo || undefined })} />;
  if (r.kind === "error")
    return (
      <div className="automation-row">
        <div className="automation-head">
          <span className="chip bad">could not start</span>
          <b>{r.automation}</b>
          <span className="muted small">{when(r.at)}</span>
          <span className="spacer" />
          <button className="small" disabled={Boolean(busy)} onClick={() => void act("dismiss", () => api.dismissAutomationError(r.automationId))}>
            Dismiss
          </button>
        </div>
        <p className="small automation-text">{r.text}</p>
        {error && <p className="del small">{error}</p>}
      </div>
    );
  const [label, title, text, open] =
    r.kind === "wish"
      ? (["wish needs you", r.title, r.text, () => (r.featureId ? onOpenFeature(r.featureId, r.hall, { chat: r.chatId }) : onScreen("wishlist"))] as const)
      : r.kind === "audition"
        ? (["audition ready to post", `${repoLabel(r.repo)} #${r.number} ${r.title}`, undefined, () => onScreen("auditions")] as const)
        : (["out of tune", repoLabel(r.repo), [r.critical && `${r.critical} critical`, r.high && `${r.high} high`].filter(Boolean).join(", "), () => onScreen("tuning")] as const);
  return (
    <div className="automation-row">
      <div className="automation-head">
        <span className="chip">{label}</span>
        <span className="automation-title">{title}</span>
        <span className="spacer" />
        <button className="small" onClick={open}>
          Open
        </button>
      </div>
      {text && <p className="small automation-text">{text}</p>}
    </div>
  );
}

function RunRow({ r, reload, onOpen }: { r: Extract<InboxRow, { kind: "run" }>; reload: () => Promise<void>; onOpen: () => void }) {
  const { busy, error, act } = useAct(reload);
  const what = `${r.automation} (${nameLabel(r.song)})`;
  const run: Record<RunAction, () => Promise<unknown>> = {
    approve: () => act("approve", () => api.approveAutomationRun(r.featureId)),
    revise: async () => {
      const text = await askText({ title: `Revise ${what}`, label: "What should it do differently?", multiline: true, ok: "Send" });
      if (text?.trim()) await act("revise", () => api.reviseAutomationRun(r.featureId, text));
    },
    discard: async () => {
      const lost = r.changes === "no" ? "Its branch, folder and chats are deleted" : r.changes === "yes" ? `Its changes in ${repoLabel(r.repo)}, its branch, folder and chats are deleted` : "Its worktree with whatever it changed, its branch, folder and chats are deleted";
      if (await askConfirm(`Discard the run ${what}? ${lost}, for good.`, { danger: true, ok: "Discard" })) await act("discard", () => api.discardAutomationRun(r.featureId));
    },
    archive: () => act("archive", () => api.archiveAutomationRun(r.featureId)),
  };
  const button = (a: RunAction, label: string, title: string, className = "") =>
    r.can.includes(a) && (
      <button className={`small${className ? ` ${className}` : ""}`} disabled={Boolean(busy)} onClick={() => void run[a]()} title={title}>
        {busy === a ? `${label}…` : label}
      </button>
    );
  return (
    <div className="automation-row">
      <div className="automation-head">
        <span className={`chip${r.state === "failed" ? " bad" : r.state === "changes" || r.state === "found" ? " ok" : ""}`}>{STATE_LABEL[r.state]}</span>
        <b>{r.automation}</b>
        <span className="muted small">
          {nameLabel(r.song)}
          {r.repo ? ` · ${repoLabel(r.repo)}` : ""} · {when(r.startedAt)}
        </span>
        <span className="spacer" />
        <button className="small" onClick={onOpen} title="Its feature, on the Changes view">
          Open
        </button>
        {button("approve", "Approve → PR", "Its agent commits the changes, pushes them and opens the PR", "primary")}
        {button("revise", "Revise", "Send its agent back to work with what you want changed")}
        {button("archive", "Archive", "No changes to keep: archive the run (its chat is kept in the repertoire)")}
        {button("discard", "Discard", "Delete the run and whatever it changed", "danger")}
      </div>
      {r.note && <p className="small automation-text automation-note">{r.note}</p>}
      {r.text && <p className="small automation-text">{r.text}</p>}
      {r.changes === "unknown" && r.state === "changes" && <p className="small automation-text automation-note">Its worktree could not be read, so it may hold changes.</p>}
      {error && <p className="del small">{error}</p>}
    </div>
  );
}

const inputOf = (a: Automation): AutomationInput => ({
  id: a.id,
  name: a.name,
  prompt: a.prompt,
  repo: a.repo,
  schedule: a.schedule,
  ...(a.profile ? { profile: a.profile } : {}),
  ...(a.maxUsd ? { maxUsd: a.maxUsd } : {}),
  enabled: a.enabled,
});

function Item({ a, reload, onEdit, onOpenFeature }: { a: AutomationView; reload: () => Promise<void>; onEdit: () => void; onOpenFeature: Open }) {
  const { busy, error, act } = useAct(reload);
  const working = a.starting || a.live.some((r) => r.working);
  return (
    <div className={`automation-row${a.enabled ? "" : " is-off"}`}>
      <div className="automation-head">
        <label className="check" title={a.enabled ? "On: runs on its schedule. Untick to pause it" : "Off: runs only with Run now"}>
          <input type="checkbox" checked={a.enabled} disabled={Boolean(busy)} aria-label={`${a.name} on`} onChange={() => void act("switch", () => api.saveAutomation({ ...inputOf(a), enabled: !a.enabled }))} />
        </label>
        <b>{a.name}</b>
        <span className="muted small">
          {repoLabel(a.repo)} · {scheduleText(a.schedule)}
          {a.profile ? ` · ${a.profile}` : ""}
          {a.maxUsd ? ` · up to $${a.maxUsd} a run` : ""}
        </span>
        <span className="spacer" />
        <button className="small" disabled={Boolean(busy) || a.live.length > 0 || a.starting} onClick={() => void act("run", () => api.runAutomation(a.id))} title={a.live.length ? "Its last run is still working or waits for you" : "Start a run now; its schedule stays as it is"}>
          {busy === "run" || a.starting ? "Starting…" : "Run now"}
        </button>
        <button className="small" disabled={Boolean(busy)} onClick={onEdit}>
          Edit
        </button>
        <button
          className="small danger"
          disabled={Boolean(busy)}
          onClick={async () => {
            if (await askConfirm(`Delete the automation ${a.name}? The runs it has started stay.`, { danger: true, ok: "Delete" })) await act("delete", () => api.removeAutomation(a.id));
          }}
        >
          Delete
        </button>
      </div>
      <p className="small muted automation-text">
        {a.nextRun ? `Next run ${when(a.nextRun)}` : "Off"}
        {a.lastRunAt ? ` · last run ${when(a.lastRunAt)}` : " · not run yet"}
        {working ? " · working now" : ""}
        {a.live.map((r) => (
          <span key={r.featureId}>
            {" · "}
            <button className="link small automation-link" onClick={() => onOpenFeature(r.featureId, r.hall, { changes: a.repo })}>
              {r.working ? "open the run" : "open the run that waits"}
            </button>
          </span>
        ))}
      </p>
      {a.lastSkipped && (
        <p className="small muted automation-text">
          Skipped {when(a.lastSkipped.at)}: {a.lastSkipped.why}
        </p>
      )}
      {a.lastError && (
        <p className="small del automation-text">
          Could not start {when(a.lastError.at)}: {a.lastError.text}
        </p>
      )}
      {error && error !== a.lastError?.text && <p className="small del automation-text">{error}</p>}
    </div>
  );
}

function Form({ config, was, onClose, reload }: { config: LocalConfig; was?: Automation; onClose: () => void; reload: () => Promise<void> }) {
  const repos = config.repos ?? [];
  const profiles = (config.agentProfiles ?? DEFAULT_PROFILES).map((p) => p.name);
  const [name, setName] = useState(was?.name ?? "");
  const [prompt, setPrompt] = useState(was?.prompt ?? "");
  const [repo, setRepo] = useState(was?.repo ?? repos[0]?.name ?? "");
  const [every, setEvery] = useState<Schedule["every"]>(was?.schedule.every ?? "day");
  const [minute, setMinute] = useState(String(was?.schedule.every === "hour" ? was.schedule.minute : 0));
  const [at, setAt] = useState(was && was.schedule.every !== "hour" ? was.schedule.at : "07:00");
  const [day, setDay] = useState(was?.schedule.every === "week" ? was.schedule.day : 1);
  const [profile, setProfile] = useState(was?.profile ?? "");
  const [maxUsd, setMaxUsd] = useState(was?.maxUsd ? String(was.maxUsd) : "");
  const [enabled, setEnabled] = useState(was?.enabled ?? true);
  const { busy, error, act } = useAct(reload);
  const save = async () => {
    const schedule: Schedule = every === "hour" ? { every, minute: minute.trim() ? Number(minute) : -1 } : every === "day" ? { every, at } : { every, day, at };
    const input: AutomationInput = { ...(was ? { id: was.id } : {}), name, prompt, repo, schedule, ...(profile ? { profile } : {}), ...(maxUsd.trim() ? { maxUsd: Number(maxUsd.replace(",", ".")) } : {}), enabled };
    if (await act("save", () => api.saveAutomation(input))) onClose();
  };
  return (
    <form
      className="form automation-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label>
        <span>Name</span>
        <input autoFocus value={name} maxLength={NAME_MAX} placeholder="e.g. Changelog" onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="top">
        <span>What it should do</span>
        <textarea className="wide" rows={6} value={prompt} placeholder="e.g. Look at the commits merged since the last entry in CHANGELOG.md, and add what users notice." onChange={(e) => setPrompt(e.target.value)} />
      </label>
      <label>
        <span>Repo</span>
        <select value={repo} onChange={(e) => setRepo(e.target.value)}>
          {was && !repos.some((r) => r.name === was.repo) && <option value={was.repo}>{was.repo} (not configured any more)</option>}
          {repos.map((r) => (
            <option key={r.name} value={r.name}>
              {repoLabel(r.name)}
            </option>
          ))}
        </select>
      </label>
      <div className="automation-schedule">
        <span>Schedule</span>
        <div className="row">
          <select value={every} aria-label="How often" onChange={(e) => setEvery(e.target.value as Schedule["every"])}>
            <option value="hour">Every hour</option>
            <option value="day">Every day</option>
            <option value="week">Every week</option>
          </select>
          {every === "week" && (
            <select value={day} aria-label="Day" onChange={(e) => setDay(Number(e.target.value))}>
              {/* Monday first */}
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <option key={d} value={d}>
                  on {DAYS[d]}
                </option>
              ))}
            </select>
          )}
          {every === "hour" ? (
            <>
              <span className="muted">at minute</span>
              <input type="number" min={0} max={59} value={minute} aria-label="Minute" onChange={(e) => setMinute(e.target.value)} />
            </>
          ) : (
            <>
              <span className="muted">at</span>
              <input type="time" value={at} aria-label="Time" onChange={(e) => setAt(e.target.value)} />
            </>
          )}
          <span className="muted small">this machine's time</span>
        </div>
      </div>
      <label>
        <span>Profile</span>
        <select value={profile} onChange={(e) => setProfile(e.target.value)}>
          <option value="">The default one</option>
          {was?.profile && !profiles.includes(was.profile) && <option value={was.profile}>{was.profile} (gone)</option>}
          {profiles.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>At most, per run ($)</span>
        <input inputMode="decimal" value={maxUsd} placeholder="no cap" onChange={(e) => setMaxUsd(e.target.value)} />
        <small className="muted">Counts Claude's cost only: a run on Copilot is not capped. Approving or revising a run gives it the same again.</small>
      </label>
      <label className="check">
        <span>On</span>
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
      </label>
      {error && <p className="del small">{error}</p>}
      <div className="row">
        <span className="spacer" />
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={Boolean(busy) || !name.trim() || !prompt.trim() || !repo}>
          {was ? "Save" : "Create"}
        </button>
      </div>
    </form>
  );
}
