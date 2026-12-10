// What runs where: a chip per environment in the repo's row (✓ once every
// tracked component runs a release with the merged change), from the repo's
// .devtools/running.sh, else its GitHub deployments. Behind them, the repo's
// components (tag prefixes): which ones this feature tracks (suggested from
// the changed files, or chosen by the agent or the user), each one's latest
// release per environment, and the others, folded away.
import { useState } from "react";
import { chooserText, sharedSummary, shownComponents } from "../../shared/components.ts";
import { isUncertain, relevantVersions } from "../../shared/stages.ts";
import type { Feature, RepoComponents, RepoOverview, RunningVersion } from "../../shared/types.ts";
import { tell } from "./Dialog.tsx";

const api = window.superconductor;

/** The environments in the order they are reported. */
const envsOf = (vs: RunningVersion[]) => [...new Set(vs.map((v) => v.env))];
const mark = (v: RunningVersion) => (v.contains === true ? "✓" : v.contains === false ? "–" : "");
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "");
const nextText = (v: RunningVersion) => (v.next ? ` · ${v.next.version} ${v.next.state.toLowerCase().replace(/_/g, " ")}` : "");

/** What the row's components chip says: what counts, and why. */
function componentsLabel(info: RepoComponents): string {
  if (info.all.length <= 1) return info.all[0]?.name ?? "";
  if (info.tracked.length) return info.tracked.join(", ");
  return info.by === "all" && info.changed > 0 ? "choose components" : `all ${shownComponents(info).length} components`;
}

export function RunningChips({ feature, ov, onChanged }: { feature: Feature; ov: RepoOverview; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const running = ov.running;
  const info = ov.componentInfo;
  const several = Boolean(info && info.all.length > 1);
  if (!running && !several) return null;
  const shown = relevantVersions(running, ov.components);
  const uncertain = isUncertain(running);

  const chip = (env: string) => {
    const vs = shown.filter((v) => v.env === env);
    const counted = vs.filter((v) => !v.preMerge);
    const pre = !counted.length;
    const known = vs.every((v) => v.contains !== undefined) && !(ov.components ?? []).some((c) => !vs.some((v) => v.component === c || v.component === ""));
    const ok = known && vs.every((v) => v.contains);
    const text = vs.length === 1 ? vs[0].version : `${vs.length} components`;
    return (
      <span
        key={env}
        className={`chip running${!known ? "" : ok ? (pre ? " pre" : " ok") : " behind"}${uncertain ? " uncertain" : ""}`}
        title={`${uncertain ? `Could not confirm what runs here: ${running?.error}. Showing last known data.

` : ""}In ${env}:\n${vs.map((v) => `${mark(v)} ${v.component ? `${v.component}: ` : ""}${v.version}${v.preMerge ? " (pre-merge build)" : ""}${nextText(v)}`).join("\n")}${!known ? "" : ok ? (pre ? "\nA pre-merge build of this branch runs here." : "\nThis feature's change runs here.") : "\nNot deployed here yet."}`}
      >
        ▶ {env} {known ? (ok ? (pre ? "✓ pre-merge" : "✓") : "–") : <span className="running-version">{text}</span>}
        {uncertain && <span className="running-uncertain"> ?</span>}
      </span>
    );
  };

  return (
    <span className="info-wrap running-chips" onClick={(e) => e.stopPropagation()}>
      <button className="link chip-button" onClick={() => setOpen(!open)} title="Components and what runs where (running.sh, GitHub deployments)">
        {several && info && (
          <span className={`chip components${info.by === "all" && info.changed > 0 ? " behind" : ""}`} title={`Tracked components: ${info.tracked.length ? info.tracked.join(", ") : "all"} (${chooserText(info.by)})`}>
            ⌗ {componentsLabel(info)}
            {info.by === "suggested" && <span className="muted"> · suggested</span>}
            {info.by === "agent" && <span className="muted"> · by agent</span>}
          </span>
        )}
        {running?.error && !shown.length ? <span className="chip running behind uncertain" title={`Could not confirm what runs where: ${running.error}`}>▶ ?</span> : envsOf(shown).map(chip)}
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover running-popover">
            {info && info.all.length === 1 && (
              <div className="small">
                Component: <b>{info.all[0].name}</b>
              </div>
            )}
            {info && several && <ComponentPicker feature={feature} repo={ov.name} info={info} onChanged={onChanged} />}
            <ComponentStatus versions={running?.versions ?? []} info={info} tracked={ov.components} />
            {running?.error && <div className="del small">Status may be out of date: couldn't reach everything running.sh needs (a VPN, say). {running.error}</div>}
          </div>
        </>
      )}
    </span>
  );
}

/** Per tracked component and environment, the latest release there and whether it has the change; the other components folded away. */
function ComponentStatus({ versions, info, tracked }: { versions: RunningVersion[]; info?: RepoComponents; tracked?: string[] }) {
  const fresh = info ? shownComponents(info).map((c) => c.name) : [];
  const reported = [...new Set(versions.map((v) => v.component))];
  const counted = tracked?.length ? tracked : [...new Set([...fresh, ...reported.filter((c) => c && (!info || fresh.includes(c) || !info.all.some((x) => x.name === c)))])];
  const rows = [...(reported.includes("") ? [""] : []), ...counted];
  const others = tracked?.length ? fresh.filter((c) => !tracked.includes(c)) : [];
  const envs = envsOf(versions);
  if (!versions.length) return <div className="muted small">No deployments or running versions known.</div>;
  return (
    <>
      <StatusTable rows={rows} envs={envs} versions={versions} />
      {others.length > 0 && (
        <details className="other-components">
          <summary className="muted small">Other components ({others.length}): not tracked</summary>
          <StatusTable rows={others} envs={envs} versions={versions} plain />
        </details>
      )}
    </>
  );
}

function StatusTable({ rows, envs, versions, plain }: { rows: string[]; envs: string[]; versions: RunningVersion[]; plain?: boolean }) {
  return (
    <table className="running-table">
      <thead>
        <tr>
          <th />
          {envs.map((e) => (
            <th key={e}>{e}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c || "-"}>
            <th>{c || (versions.some((v) => v.component === "" && v.preMerge && v.source) ? "branch" : "running")}</th>
            {envs.map((e) => {
              const v = versions.find((x) => x.component === c && x.env === e);
              return <StatusCell key={e} v={v} plain={plain} />;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StatusCell({ v, plain }: { v?: RunningVersion; plain?: boolean }) {
  if (!v) return <td className="muted">{plain ? "" : "unknown"}</td>;
  const from = v.source === "deployment" ? `deployed ${day(v.at)}` : "from running.sh";
  const title = [v.tag ? `release tag ${v.tag}` : v.commit ? `commit ${v.commit.slice(0, 12)}` : "", from, v.next ? `newer: ${v.next.version}, ${v.next.state.toLowerCase()} (${day(v.next.at)})` : ""].filter(Boolean).join("\n");
  let text = v.version;
  if (!plain && v.contains === true) text = `✓ ${v.version}${v.preMerge ? " (pre-merge build)" : ""}`;
  else if (!plain && v.contains === false) text = `not yet: latest is ${v.version}${v.at ? ` from ${day(v.at)}` : ""}`;
  return (
    <td className={plain ? "muted" : v.contains === true ? "add" : v.contains === false ? "muted" : ""} title={title}>
      {text}
      {v.next && <span className="muted">{nextText(v)}</span>}
    </td>
  );
}

/** Which of the repo's components this feature tracks: ticked by the suggestion, the agent or the user. */
function ComponentPicker(props: { feature: Feature; repo: string; info: RepoComponents; onChanged: () => void }) {
  const { info } = props;
  const [all, setAll] = useState(false);
  const tracked = new Set(info.tracked);
  const list = shownComponents(info, all);
  const hidden = info.all.length - shownComponents(info).length;
  const save = async (next: string[] | null | "suggest") => {
    const r = await api.setComponents(props.feature.id, props.repo, next);
    if (!r.ok) void tell(r.error);
    props.onChanged();
  };
  const chosen = info.by === "user" || info.by === "agent" || info.by === "chosen";
  return (
    <div className="component-picker">
      <div className="small">
        <b>Tracked components</b>{" "}
        <span className="muted">
          {info.by === "all"
            ? info.changed > 0
              ? "· choose which components this feature changes (all count until then)"
              : "· all count until you choose"
            : `· ${chooserText(info.by)}`}
        </span>
      </div>
      {list.map((c) => (
        <label key={c.name} title={`${c.sources.join(", ")}${c.lastAt ? ` · last ${day(c.lastAt)}` : ""}${c.stale ? " (old)" : ""}`}>
          <input
            type="checkbox"
            checked={tracked.has(c.name)}
            disabled={props.feature.archived}
            onChange={(e) => {
              // With none tracked all count: the first tick starts from none.
              const next = new Set(info.tracked);
              if (e.target.checked) next.add(c.name);
              else next.delete(c.name);
              void save([...next]);
            }}
          />
          <span className={c.stale ? "muted" : ""}>{c.name}</span>
          {info.suggested.includes(c.name) && <span className="badge suggested">suggested</span>}
        </label>
      ))}
      <div className="row small">
        {hidden > 0 && (
          <label title="Components whose last tag or deployment is more than 180 days old">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> show all ({hidden} old)
          </label>
        )}
        {chosen && !props.feature.archived && (
          <button className="link" onClick={() => void save("suggest")} title="Forget the choice: the components the changed files belong to count again, also after later commits">
            Re-suggest
          </button>
        )}
        {!chosen && info.tracked.length > 0 && !props.feature.archived && (
          <button className="link" onClick={() => void save(null)} title="Count every component">
            Track all
          </button>
        )}
      </div>
      {sharedSummary(info.shared).map((g) => (
        <div key={g.mayAffect.join(",")} className="small warn-text" title={g.paths.join("\n")}>
          Shared: {g.paths.length === 1 ? g.paths[0] : `${g.paths.length} files (${g.paths[0]}…)`} may affect {g.mayAffect.join(", ")}
        </div>
      ))}
    </div>
  );
}
