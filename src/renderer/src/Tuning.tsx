// Tuning: an orchestra's repos and their open security alerts on GitHub (Dependabot), per package. Tune up a repo
// (all its alerts, or the packages ticked) and a sketch fixes them on autopilot (or fights to ready for review where
// autopilot is not allowed). Alerts a live feature is tuning show as such, with a link to it.
import { useEffect, useRef, useState } from "react";
import { useInstanceEpoch } from "./instance.ts";
import { linesOf } from "../../shared/lines.ts";
import { nameLabel } from "../../shared/songs.ts";
import { type RepoTuning, type Severity, SEVERITIES, severityCounts, type TuningMute, type TuningOverview, urgentCount, type TuningPackage, packagesOf, worst } from "../../shared/tuning.ts";
import type { Feature, RepoEntry } from "../../shared/types.ts";
import { repoLabel } from "./labels.ts";
import { askConfirm } from "./Dialog.tsx";

export { urgentCount };

const api = window.superconductor;

/** The orchestra shown, kept across restarts; "" = repos in none. */
const LINE_KEY = "superconductor-tuning-line";

/** Alerts shown per package before "Show all". */
const ALERTS_SHOWN = 5;
const rank = (s: Severity | undefined) => (s ? SEVERITIES.indexOf(s) : SEVERITIES.length);

/** "● 2 critical ● 4 high …": an alert list's counts, worst first, the empty ones left out. */
export function SeverityCounts({ alerts }: { alerts: { severity: Severity }[] }) {
  const n = severityCounts(alerts);
  return (
    <span className="tuning-counts">
      {SEVERITIES.filter((s) => n[s]).map((s) => (
        <span key={s} className={`sev sev-${s}`} title={`${n[s]} ${s}`}>
          {n[s]} {s}
        </span>
      ))}
    </span>
  );
}

/** How long a repo can be muted for, in days (or for good). */
const MUTE_DAYS = [1, 3, 7];

/** "for good" or "until Mon 7 Dec, 14:30". */
export function muteLabel(m: TuningMute): string {
  if (!m.until) return "muted for good";
  const d = new Date(m.until);
  return `muted until ${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}, ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
}

/** A repo's mute: Unmute while muted, else a choice of how long to mute it for. */
function MuteControl({ repo, muted }: { repo: string; muted?: TuningMute }) {
  const [error, setError] = useState<string | null>(null);
  const set = async (days: number | null | "off") => {
    const r = await api.muteTuning(repo, days);
    setError(r.ok ? null : r.error);
  };
  return (
    <>
      {muted ? (
        <>
          <span className="chip tuning-muted-chip" title="Left out of the sidebar's count and listed last">
            {muteLabel(muted)}
          </span>
          <button className="small" onClick={() => void set("off")} title="Count its alerts in the sidebar again and list it with the others">
            Unmute
          </button>
        </>
      ) : (
        <select
          className="small tuning-mute"
          value=""
          title="Not yours to tune? Mute it: its alerts leave the sidebar's count and it is listed last"
          onChange={(e) => {
            const v = e.target.value;
            if (v) void set(v === "good" ? null : Number(v));
          }}
        >
          <option value="">Mute…</option>
          {MUTE_DAYS.map((d) => (
            <option key={d} value={d}>
              for {d} day{d === 1 ? "" : "s"}
            </option>
          ))}
          <option value="good">for good</option>
        </select>
      )}
      {error && <span className="del small">{error}</span>}
    </>
  );
}

/** The kept alerts of every repo (the sidebar's count), read again when they change and every 30 minutes. */
export function useTuning(enabled: boolean) {
  const [view, setView] = useState<TuningOverview | null>(null);
  const epoch = useInstanceEpoch();
  useEffect(() => {
    if (!enabled) return setView(null);
    let alive = true;
    const load = () => void api.tuningOverview().then((r) => alive && r.ok && setView(r.value));
    load();
    const off = api.onTuningChanged(load);
    const t = setInterval(load, 30 * 60_000);
    return () => {
      alive = false;
      off();
      clearInterval(t);
    };
  }, [enabled, epoch]);
  return view;
}

export function TuningScreen({ repos, features, onOpenFeature }: { repos: RepoEntry[]; features: Feature[]; onOpenFeature: (id: string) => void }) {
  const lines = linesOf(repos);
  const noLine = repos.some((r) => !r.line);
  const kept = localStorage.getItem(LINE_KEY);
  const [line, setLineRaw] = useState<string>(kept !== null && (lines.includes(kept) || (kept === "" && noLine)) ? kept : (lines[0] ?? ""));
  const setLine = (l: string) => {
    localStorage.setItem(LINE_KEY, l);
    setLineRaw(l);
  };
  const [data, setData] = useState<TuningOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Set<string>>(new Set());
  /** Per repo: the packages ticked (none: Tune up takes them all). */
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [news, setNews] = useState<string | null>(null);

  const seq = useRef(0);
  const load = async (force = false) => {
    const mine = ++seq.current;
    setLoading(true);
    const r = await api.tuningOverview(line, force);
    if (mine !== seq.current) return; // a newer load (another orchestra, a refresh) answers instead
    setLoading(false);
    if (r.ok) {
      setData(r.value);
      setError(null);
    } else setError(r.error);
  };
  useEffect(() => void load(), [line]);
  useEffect(() => api.onTuningChanged(() => void load()), [line]);

  // Live features tuning a repo up, and the alerts they have taken on.
  const tuners = (repo: string) => features.filter((f) => !f.archived && f.tuneUp?.repo === repo);
  const taken = (repo: string) => new Set(tuners(repo).flatMap((f) => f.tuneUp!.alerts));

  const tuneUp = async (repos: { repo: string; packages?: string[] }[]) => {
    const keys = repos.map((r) => r.repo);
    setBusy((b) => new Set([...b, ...keys]));
    const said: string[] = [];
    for (const r of repos) {
      const res = await api.tuneUp(r.repo, r.packages);
      said.push(res.ok ? `${repoLabel(r.repo)}: ${nameLabel(res.value.feature.name)} ${res.value.goal === "merge" ? "on ✈ autopilot" : "fighting 🥊 (autopilot is not allowed here)"}` : `${repoLabel(r.repo)}: ${res.error}`);
      if (res.ok) setPicked((p) => ({ ...p, [r.repo]: [] }));
    }
    setBusy((b) => new Set([...b].filter((k) => !keys.includes(k))));
    setNews(said.join("\n"));
  };

  const sorted = [...(data?.repos ?? [])].sort((a, b) => rank(worst(a.alerts)) - rank(worst(b.alerts)) || b.alerts.length - a.alerts.length || a.repo.localeCompare(b.repo));
  // Muted repos (not the user's to tune) are listed last, apart, and left out of the counts and "Tune up all".
  const shown = sorted.filter((r) => !r.muted);
  const muted = sorted.filter((r) => r.muted);
  const outOfTune = shown.filter((r) => !r.error && r.alerts.length);
  const failed = shown.filter((r) => r.error);
  const inTune = shown.filter((r) => !r.error && !r.alerts.length);
  // Repos with alerts no live feature is tuning yet: what "Tune up all" starts a sketch for.
  const tunable = outOfTune.filter((r) => r.alerts.some((a) => !taken(r.repo).has(a.number)));
  const total = outOfTune.reduce((n, r) => n + r.alerts.length, 0);

  return (
    <div className="settings tuning-view">
      <header className="ws-header">
        <h1>Tuning</h1>
        <span className="muted">
          {data
            ? outOfTune.length
              ? `${total} open alert${total === 1 ? "" : "s"} in ${outOfTune.length} repo${outOfTune.length === 1 ? "" : "s"} out of tune`
              : failed.length
                ? ""
                : "Every repo is in tune"
            : loading
              ? "Listening…"
              : ""}
          {muted.length > 0 && ` · ${muted.length} muted`}
        </span>
        <span className="spacer" />
        <button onClick={() => void load(true)} disabled={loading} title="Read every repo's alerts from GitHub again (they are kept for 30 minutes)">
          {loading ? "Listening…" : "Refresh"}
        </button>
        {tunable.length > 1 && (
          <button
            className="primary"
            disabled={tunable.some((r) => busy.has(r.repo))}
            onClick={async () => {
              if (await askConfirm(`Tune up ${tunable.length} repos: one sketch each (${tunable.map((r) => repoLabel(r.repo)).join(", ")}), each with an agent working on it at once?`))
                void tuneUp(tunable.map((r) => ({ repo: r.repo })));
            }}
            title="A sketch per out-of-tune repo, fixing every alert not being tuned already"
          >
            Tune up all ({tunable.length})
          </button>
        )}
      </header>
      <p className="muted small">
        Each repo's open Dependabot alerts on GitHub, per package. <b>Tune up</b> starts a sketch that updates the packages (or the ones you tick), runs the build and
        tests, and opens a PR on ✈ autopilot, which merges it once CI and the comments are clear; where the orchestra or repo does not allow autopilot (Configure →
        Orchestras), it fights 🥊 until the PR is ready for review instead. Dependabot closes its alerts and PRs once the fix is merged.
      </p>
      {(lines.length > 1 || (lines.length && noLine)) && (
        <div className="segmented small wishlist-lines">
          {lines.map((l) => (
            <button key={l} className={line === l ? "active" : ""} onClick={() => setLine(l)}>
              {l}
            </button>
          ))}
          {noLine && (
            <button className={line === "" ? "active" : ""} onClick={() => setLine("")}>
              in no orchestra
            </button>
          )}
        </div>
      )}
      {error && <p className="del">{error}</p>}
      {news && (
        <p className="tuning-news small">
          {news}{" "}
          <button className="link small" onClick={() => setNews(null)}>
            Dismiss
          </button>
        </p>
      )}
      {outOfTune.map((r) => (
        <RepoRow
          key={r.repo}
          r={r}
          open={open.has(r.repo)}
          toggle={() => setOpen((o) => (o.has(r.repo) ? new Set([...o].filter((x) => x !== r.repo)) : new Set(o).add(r.repo)))}
          tuners={tuners(r.repo)}
          taken={taken(r.repo)}
          picked={picked[r.repo] ?? []}
          pick={(keys) => setPicked((p) => ({ ...p, [r.repo]: keys }))}
          busy={busy.has(r.repo)}
          onTuneUp={(packages) => void tuneUp([{ repo: r.repo, ...(packages.length ? { packages } : {}) }])}
          onOpenFeature={onOpenFeature}
        />
      ))}
      {failed.length > 0 && (
        <section className="tuning-failed">
          <h3>Not heard</h3>
          {failed.map((r) => (
            <p key={r.repo} className="small tuning-failed-row">
              <b>{repoLabel(r.repo)}</b> <span className="muted">{r.error}</span> <MuteControl repo={r.repo} />
            </p>
          ))}
        </section>
      )}
      {inTune.length > 0 && (
        <p className="muted small tuning-in-tune">
          <span className="ok">In tune ✓</span> {inTune.map((r) => repoLabel(r.repo)).join(", ")}
        </p>
      )}
      {muted.length > 0 && (
        <section className="tuning-muted">
          <h3>Muted</h3>
          {muted.map((r) =>
            r.error || !r.alerts.length ? (
              <section key={r.repo} className="tuning-repo is-muted">
                <div className="tuning-failed-row small">
                  <b>{repoLabel(r.repo)}</b> <span className="muted">{r.error ?? "In tune ✓"}</span> <MuteControl repo={r.repo} muted={r.muted} />
                </div>
              </section>
            ) : (
              <RepoRow
                key={r.repo}
                r={r}
                open={open.has(r.repo)}
                toggle={() => setOpen((o) => (o.has(r.repo) ? new Set([...o].filter((x) => x !== r.repo)) : new Set(o).add(r.repo)))}
                tuners={tuners(r.repo)}
                taken={taken(r.repo)}
                picked={picked[r.repo] ?? []}
                pick={(keys) => setPicked((p) => ({ ...p, [r.repo]: keys }))}
                busy={busy.has(r.repo)}
                onTuneUp={(packages) => void tuneUp([{ repo: r.repo, ...(packages.length ? { packages } : {}) }])}
                onOpenFeature={onOpenFeature}
              />
            ),
          )}
        </section>
      )}
      {data && data.notOnGitHub.length > 0 && <p className="muted small">Not on GitHub: {data.notOnGitHub.map(repoLabel).join(", ")}.</p>}
      {data && !data.repos.length && !data.notOnGitHub.length && <p className="muted">No repos in this orchestra.</p>}
    </div>
  );
}

function RepoRow(props: {
  r: RepoTuning;
  open: boolean;
  toggle: () => void;
  tuners: Feature[];
  taken: Set<number>;
  picked: string[];
  pick: (keys: string[]) => void;
  busy: boolean;
  onTuneUp: (packages: string[]) => void;
  onOpenFeature: (id: string) => void;
}) {
  const { r, taken, picked } = props;
  /** Packages whose every alert is shown (else the first few). */
  const [whole, setWhole] = useState<Set<string>>(new Set());
  const pkgs = packagesOf(r.alerts);
  const tuning = (p: TuningPackage) => p.alerts.every((a) => taken.has(a.number));
  const free = pkgs.filter((p) => !tuning(p));
  const securityUrl = r.alerts[0]?.url.replace(/\/\d+$/, "");
  return (
    <section className={`tuning-repo${r.muted ? " is-muted" : ""}`}>
      <div className="tuning-repo-head">
        <button className="link tuning-toggle" onClick={props.toggle} aria-expanded={props.open} title={props.open ? "Hide the packages" : "Show the packages and their alerts"}>
          {props.open ? "▾" : "▸"} <b>{repoLabel(r.repo)}</b>
        </button>
        <SeverityCounts alerts={r.alerts} />
        <span className="muted small">
          {pkgs.length} package{pkgs.length === 1 ? "" : "s"}
          {r.dependabotPrs > 0 && ` · ${r.dependabotPrs} Dependabot PR${r.dependabotPrs === 1 ? "" : "s"} open`}
        </span>
        {securityUrl && (
          <button className="link small" onClick={() => void api.openUrl(securityUrl)} title="The repo's Dependabot alerts on GitHub">
            GitHub ↗
          </button>
        )}
        <span className="spacer" />
        <MuteControl repo={r.repo} muted={r.muted} />
        {props.tuners.map((f) => (
          <button key={f.id} className="link small tuning-tuner" onClick={() => props.onOpenFeature(f.id)} title={`${f.tuneUp!.alerts.length} alert${f.tuneUp!.alerts.length === 1 ? "" : "s"} being tuned there`}>
            {f.autopilot?.goal === "review" ? "🥊" : f.autopilot ? "✈️" : "♪"} {f.title ?? nameLabel(f.name)}
          </button>
        ))}
        {free.length > 0 && (
          <button className="primary small" disabled={props.busy} onClick={() => props.onTuneUp(picked)} title={picked.length ? "A sketch fixing the alerts of the packages ticked" : "A sketch fixing every alert here not being tuned already"}>
            {props.busy ? "Starting…" : picked.length ? `Tune up ${picked.length} picked` : "Tune up"}
          </button>
        )}
      </div>
      {props.open && (
        <div className="tuning-packages">
          {pkgs.map((p) => {
            const on = picked.includes(p.key);
            const busy = tuning(p);
            return (
              <div key={p.key} className={`tuning-package${busy ? " being-tuned" : ""}`}>
                <label className="tuning-package-head">
                  <input type="checkbox" checked={on} disabled={busy} onChange={() => props.pick(on ? picked.filter((k) => k !== p.key) : [...picked, p.key])} />
                  <span className={`sev sev-${p.severity}`}>{p.severity}</span>
                  <b>{p.package}</b>
                  <span className="muted small">
                    {p.alerts.length} alert{p.alerts.length === 1 ? "" : "s"}
                    {p.patched.length ? ` · fixed in ${p.patched.join(", ")}` : ""}
                    {p.unpatched ? " · some have no fix yet" : ""}
                    {p.runtime ? "" : " · development only"}
                  </span>
                  {busy && <span className="chip">being tuned</span>}
                  <span className="spacer" />
                  <span className="muted small tuning-manifest" title={`${p.ecosystem}: ${p.manifest}`}>
                    {p.manifest}
                  </span>
                </label>
                <ul className="tuning-alerts small">
                  {(whole.has(p.key) ? p.alerts : p.alerts.slice(0, ALERTS_SHOWN)).map((a) => (
                    <li key={a.number}>
                      <button className="link" onClick={() => void api.openUrl(a.url)} title={`${a.ghsa}${a.cve ? ` · ${a.cve}` : ""}\nVulnerable ${a.vulnerable}`}>
                        #{a.number}
                      </button>{" "}
                      <span className={`sev-dot sev-${a.severity}`} title={a.severity} /> {a.summary} <span className="muted">({a.patched ? `→ ${a.patched}` : "no fix yet"})</span>
                    </li>
                  ))}
                  {p.alerts.length > ALERTS_SHOWN && !whole.has(p.key) && (
                    <li>
                      <button className="link small" onClick={() => setWhole((w) => new Set(w).add(p.key))}>
                        Show all {p.alerts.length}
                      </button>
                    </li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
