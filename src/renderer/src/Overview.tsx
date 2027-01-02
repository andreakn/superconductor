import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { Chat } from "../../shared/chat.ts";
import { type PrDetails, threadTrust } from "../../shared/github.ts";
import { sendableThread } from "../../shared/prthreads.ts";
import { copilotWanted, type Feature, type FeatureOverview, type JiraStatus, type RepoOverview } from "../../shared/types.ts";
import { activityOf, useActivityVersion } from "./activity.ts";
import { StatusChip } from "./Plan.tsx";
import { repoLabel } from "./labels.ts";
import { nameLabel } from "../../shared/songs.ts";
import { OverlapChips } from "./Overlaps.tsx";
import { featureLine, StateTag, WaitingLine } from "./attentionUi.tsx";
import { rememberOverview } from "./overviewCache.ts";
import { share } from "./store.ts";

const api = window.superconductor;

/**
 * A feature's overview, refreshed every 30 s while shown (GitHub/Jira answers are cached 60 s in main), and when
 * Superconductor moved one of its Jira issues.
 */
export function useOverview(f: Feature | undefined, active = true) {
  const [ov, setOv] = useState<FeatureOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const id = f?.id;
  /** The loads begun, and the latest one shown: an answer that an earlier load gives after it is older, and dropped. */
  const begun = useRef(0);
  const shown = useRef(0);
  const load = useCallback(
    async (fresh = false) => {
      if (!id) return;
      const mine = ++begun.current;
      setLoading(true);
      try {
        const loaded = await api.overview(id, fresh);
        if (mine < shown.current) return;
        shown.current = mine;
        rememberOverview(id, loaded);
        // An unchanged overview stays the same object (store.ts share): its views do not render again for nothing.
        setOv((was) => share(was, loaded));
      } finally {
        setLoading(false);
      }
    },
    [id],
  );
  useEffect(() => {
    setOv(null);
    void load();
  }, [id]);
  useEffect(() => {
    if (!active || !id) return;
    const t = setInterval(() => !document.hidden && void load(), 30_000);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [active, id, load]);
  // Where Superconductor left its issues (Feature.jiraTrack): a move shows in the chips right away, not with the next poll.
  const left = Object.entries(f?.jiraTrack ?? {})
    .map(([key, t]) => `${key} ${t.status ?? ""}`)
    .join("\n");
  const seen = useRef({ id, left });
  useEffect(() => {
    const was = seen.current;
    seen.current = { id, left };
    if (active && was.id === id && was.left !== left) void load();
  }, [active, id, left, load]);
  return { ov, loading, refresh: () => load(true), reload: () => load(false) };
}

export type Health = "attention" | "busy" | "good" | "merged" | "done" | "idle";

/** One colour per repo, most urgent first: needs you / failing / conflicts → attention; working / pending → busy; merged → done. */
export function repoHealth(r: RepoOverview): { health: Health; why: string } {
  const pr = r.pr;
  const s = r.reported?.status;
  // A merged PR settles it: a "blocked" the agent never replaced (its later work reported nothing) is stale.
  const stale = s === "blocked" && pr?.state === "MERGED";
  if ((s === "needs-input" || s === "blocked") && !stale) return { health: "attention", why: `${s}: ${r.reported!.text.split("\n")[0]}` };
  if (pr && (pr.state === "OPEN" || pr.state === "DRAFT")) {
    if (pr.checks.state === "failing") return { health: "attention", why: `${pr.checks.failed.length} failing check(s)` };
    if (pr.mergeable === "CONFLICTING") return { health: "attention", why: "merge conflicts" };
    if (pr.reviewDecision === "CHANGES_REQUESTED") return { health: "attention", why: "changes requested" };
    if (pr.threads.length) return { health: "attention", why: `${pr.threads.length} unresolved review comment(s)` };
    if (pr.checks.state === "pending") return { health: "busy", why: "checks running" };
    return { health: "good", why: pr.reviewDecision === "APPROVED" ? "approved" : "PR open" };
  }
  if (pr?.state === "MERGED") return { health: "merged", why: "merged" };
  if (s === "done") return { health: "done", why: "done" };
  if (s === "working") return { health: "busy", why: "working" };
  if (s === "ready" || s === "in-review") return { health: "good", why: s };
  return { health: "idle", why: s ?? "no report yet" };
}

/** Every repo of the feature has a merged PR: the feature is finished and can be archived. */
export function allMerged(ov: FeatureOverview | null | undefined): boolean {
  return Boolean(ov && ov.repos.length > 0 && ov.repos.every((r) => r.pr?.state === "MERGED"));
}

export function HealthDot({ r }: { r: RepoOverview }) {
  const { health, why } = repoHealth(r);
  return <span className={`hdot h-${health}`} title={`${repoLabel(r.name)}: ${why}`} />;
}

/** "#12 ✓ 💬2" — the PR's number with its checks and open threads; click opens it on GitHub. */
/**
 * What stands between an open PR and its merge, as GitHub has it: conflicts,
 * changes requested, a missing approval, or nothing (ready to merge).
 */
export function mergeMark(pr: PrDetails): { icon: string; text: string } | null {
  if (pr.state !== "OPEN" && pr.state !== "DRAFT") return null;
  if (pr.mergeable === "CONFLICTING") return { icon: "⚠️", text: "conflicts with its base" };
  if (pr.changesRequested.length) return { icon: "✋", text: `changes requested by ${pr.changesRequested.join(", ")}` };
  const blocked = pr.mergeState === "BLOCKED" && pr.checks.state !== "failing" && pr.checks.state !== "pending";
  if (blocked && (pr.reviewDecision === "REVIEW_REQUIRED" || !pr.approvals.length))
    return { icon: "⏳", text: `waiting for approval${pr.requested.length ? ` (asked: ${pr.requested.join(", ")})` : ""}` };
  if (pr.mergeState === "CLEAN" || pr.mergeState === "HAS_HOOKS") return { icon: "🟢", text: "ready to merge" };
  return null;
}

/** `still`: only shown, as part of a row that opens something else (the phone layout's). */
export function PrChip({ pr, still }: { pr: PrDetails; still?: boolean }) {
  const icon = { passing: "✓", failing: "✗", pending: "●", none: "" }[pr.checks.state];
  const mark = mergeMark(pr);
  const look = {
    className: `pr-chip pr-${pr.state.toLowerCase()} checks-${pr.checks.state}`,
    title: `${pr.title}\n${pr.state.toLowerCase()} · checks ${pr.checks.state}${mark ? ` · ${mark.text}` : ""}`,
  };
  const words = (
    <>
      #{pr.number}
      {pr.state === "DRAFT" && " draft"}
      {pr.state === "MERGED" && " merged"}
      {pr.state === "CLOSED" && " closed"}
      {icon && <span className="pr-checks">{icon}</span>}
      {mark && <span className="pr-merge-mark">{mark.icon}</span>}
      {pr.threads.length > 0 && <span className="pr-threads">💬{pr.threads.length}</span>}
    </>
  );
  if (still) return <span {...look}>{words}</span>;
  return (
    <a
      {...look}
      href="#"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void api.openUrl(pr.url);
      }}
    >
      {words}
    </a>
  );
}

export function JiraStatusChip({ j, site }: { j: JiraStatus | { key: string }; site?: string }) {
  const s = "status" in j ? j : null;
  return (
    <a
      className={`jira-status jc-${s?.category ?? "unknown"}`}
      href="#"
      title={s ? `${s.summary}\n${s.status}${s.assignee ? ` · ${s.assignee}` : ""}` : j.key}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const url = s?.url ?? (site ? `${site.replace(/\/+$/, "")}/browse/${j.key}` : null);
        if (url) void api.openUrl(url);
      }}
    >
      {j.key}
      {s && <span className="jira-state">{s.status}</span>}
    </a>
  );
}

// ---- Pull requests tab -----------------------------------------------------

/** The feature's PRs in numbers: open, merged, failing builds, comments, approvals… (the Musicians tab's header). */
export function PrTiles({ ov, loading, refresh, featureId, extra }: { ov: FeatureOverview | null; loading: boolean; refresh: () => void; featureId?: string; extra?: ReactNode }) {
  const [asking, setAsking] = useState<string | null>(null);
  if (!ov) return <div className="muted small">Loading…</div>;
  const prs = ov.repos.filter((r) => r.pr).map((r) => r.pr!);
  const live = prs.filter((p) => p.state === "OPEN" || p.state === "DRAFT");
  const without = ov.repos.filter((r) => r.pr === null);
  const tiles: [string, number, string?][] = [
    ["open", prs.filter((p) => p.state === "OPEN").length],
    ["draft", prs.filter((p) => p.state === "DRAFT").length],
    ["merged", prs.filter((p) => p.state === "MERGED").length, "merged"],
    ["failing builds", live.filter((p) => p.checks.state === "failing").length, "bad"],
    ["unresolved comments", live.reduce((n, p) => n + p.threads.length, 0), "bad"],
    ["approved", live.filter((p) => p.reviewDecision === "APPROVED").length, "good"],
    ["changes requested", live.filter((p) => p.reviewDecision === "CHANGES_REQUESTED").length, "bad"],
    ["repos without a PR", without.length],
  ];
  return (
    <>
      <div className="tiles">
        {tiles.map(([label, n, tone]) => (
          <div key={label} className={`tile${n && tone ? ` ${tone}` : ""}`}>
            <b>{n}</b>
            <span>{label}</span>
          </div>
        ))}
        <span className="spacer" />
        {asking && <span className="muted small">{asking}</span>}
        {extra}
        {featureId && live.some((p) => copilotWanted(p)) && (
          <button
            className="copilot-review"
            disabled={!!asking}
            title={`Ask GitHub Copilot to review every open PR in the feature that it has not reviewed at their latest commit, nor been asked to (${live.filter((p) => copilotWanted(p)).length})`}
            onClick={async () => {
              setAsking("Asking Copilot…");
              const r = await window.superconductor.requestCopilotReview(featureId);
              setAsking(r.ok ? `Asked Copilot to review ${r.value.requested.length} PR${r.value.requested.length === 1 ? "" : "s"}${r.value.failed.length ? `; failed: ${r.value.failed.map((f) => f.repo).join(", ")}` : ""}.` : r.error);
              refresh();
              setTimeout(() => setAsking(null), 6000);
            }}
          >
            Copilot review all ({live.filter((p) => copilotWanted(p)).length})
          </button>
        )}
        <button onClick={refresh} disabled={loading} title="Ask GitHub and Jira again (answers are cached for a minute)">
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {ov.errors.map((e) => (
        <div key={e} className="banner error">
          {e}
        </div>
      ))}
    </>
  );
}

/**
 * A PR's details. With `onFixCheck`/`onFixThread` (an open PR of a live feature), Fix this beside each failing check
 * and each open review thread: others' threads only once blessed, dismissed ones never.
 */
export function PrDetailsPanel({ pr, onFixCheck, onFixThread, fixTo, fixBusy }: { pr: PrDetails; onFixCheck?: (name: string) => void; onFixThread?: (url: string) => void; fixTo?: string; fixBusy?: boolean }) {
  const to = fixTo ?? "the agent";
  return (
    <div className="pr-details">
      <div className="muted">
        <code>{pr.head}</code> → <code>{pr.base}</code> · {pr.changedFiles} file(s) · merge state {pr.mergeState.toLowerCase()}
        {pr.approvals.length > 0 && ` · approved by ${pr.approvals.join(", ")}`}
        {pr.changesRequested.length > 0 && ` · changes requested by ${pr.changesRequested.join(", ")}`}
        {pr.requested.length > 0 && ` · waiting for ${pr.requested.join(", ")}`}
      </div>
      {pr.checks.failed.length > 0 && (
        <div>
          <b className="del">Failing checks</b>
          {pr.checks.failed.map((c) => (
            <div key={c.name}>
              ✗{" "}
              {c.url ? (
                <a href="#" onClick={(e) => (e.preventDefault(), api.openUrl(c.url!))}>
                  {c.name}
                </a>
              ) : (
                c.name
              )}
              {onFixCheck && (
                <button className="link fix-this" disabled={fixBusy} title={`Send this check and the end of its failed log to ${to}`} onClick={() => onFixCheck(c.name)}>
                  Fix this
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {pr.checks.stalled?.length ? (
        <div title="Cancelled, or queued with no runner for over 30 minutes: not waited for, and not something a chat can fix">
          <b className="muted">Stalled checks</b>
          {pr.checks.stalled.map((c) => (
            <div key={c.name}>
              ⏸{" "}
              {c.url ? (
                <a href="#" onClick={(e) => (e.preventDefault(), api.openUrl(c.url!))}>
                  {c.name}
                </a>
              ) : (
                c.name
              )}
            </div>
          ))}
        </div>
      ) : null}
      {pr.threads.length > 0 && (
        <div>
          <b>Unresolved comments</b>
          {pr.threads.map((t, i) => (
            <div key={i} className="thread">
              <a href="#" onClick={(e) => (e.preventDefault(), api.openUrl(t.url))}>
                {t.path}
                {t.line ? `:${t.line}` : ""}
              </a>{" "}
              <span className="muted">
                {t.author}
                {t.outdated ? " · outdated" : ""}
                {t.replies ? ` · ${t.replies} repl${t.replies === 1 ? "y" : "ies"}` : ""}
              </span>
              {onFixThread && threadTrust(t) !== "dismissed" && (
                <button
                  className="link fix-this"
                  disabled={fixBusy || !sendableThread(t)}
                  title={sendableThread(t) ? `Send this review thread to ${to}` : `${t.author || "Someone"}'s comment is not yours: bless it first (✋) to send it to an agent`}
                  onClick={() => onFixThread(t.url)}
                >
                  Fix this
                </button>
              )}
              <div className="one-line">{t.body.split("\n")[0]}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---- Board -----------------------------------------------------------------

/** Every live feature on one screen: a dot per repo, badges only for what needs you. */
export function Board(props: { /** The orchestra `features` are of (the left pane's dropdown), if only one's. */ orchestra?: string; features: Feature[]; chats: Chat[]; onOpen: (id: string) => void; onNew: () => void }) {
  useActivityVersion();
  const live = props.features.filter((f) => !f.archived);
  return (
    <div className="settings board">
      <header className="ws-header">
        <h1>
          Board {props.orchestra && <span className="muted small">{props.orchestra} orchestra</span>}
        </h1>
        <button className="primary" onClick={props.onNew}>
          + Make music
        </button>
      </header>
      {live.length === 0 && <p className="muted">{props.orchestra ? `No music in ${props.orchestra}.` : "No music yet."}</p>}
      <div className="board-rows">
        {live.map((f) => (
          <BoardRow key={f.id} f={f} chats={props.chats.filter((c) => c.featureId === f.id)} onOpen={() => props.onOpen(f.id)} onOpenFeature={props.onOpen} />
        ))}
      </div>
    </div>
  );
}

function BoardRow({ f, chats, onOpen, onOpenFeature }: { f: Feature; chats: Chat[]; onOpen: () => void; onOpenFeature: (id: string) => void }) {
  const { ov } = useOverview(f);
  const [open, setOpen] = useState(false);
  const waiting = chats.filter((c) => activityOf([c.id]).waiting > 0).length;
  const running = chats.some((c) => activityOf([c.id]).running);
  const attention = ov?.repos.filter((r) => repoHealth(r).health === "attention") ?? [];
  const p = ov?.progress;
  // The state and what it waits for are the sidebar's (shared/attention.ts): every view agrees.
  const line = featureLine(f, chats, ov);
  return (
    <div className="board-row">
      <div className="board-line" onClick={onOpen}>
        <button
          className="link twisty"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(!open);
          }}
        >
          {open ? "▾" : "▸"}
        </button>
        <span className="board-name">
          <b>{nameLabel(f.name)}</b>
          {f.title && <span className="muted"> {f.title}</span>}
        </span>
        <StateTag line={line} />
        <WaitingLine line={line} />
        <span className={`status-mini st-${f.status ?? "active"}`}>{f.status ?? "active"}</span>
        {allMerged(ov) && <span className="chip merged-chip" title="Every branch is merged: ready to archive">all merged</span>}
        <OverlapChips featureId={f.id} open={onOpenFeature} />
        {p && p.total > 0 && (
          <span className="mini-progress" title={`plan ${p.done}/${p.total}`}>
            <span style={{ width: `${(100 * p.done) / p.total}%` }} />
          </span>
        )}
        <span className="dots">{ov?.repos.map((r) => <HealthDot key={r.name} r={r} />) ?? f.repos.map((r) => <span key={r.name} className="hdot h-idle" />)}</span>
        <span className="spacer" />
        {running && <span className="dot act-running" title="An agent is working" />}
        {waiting > 0 && <span className="badge-attn">{waiting} asking</span>}
        {attention.length > 0 && (
          <span className="badge-attn" title={attention.map((r) => `${repoLabel(r.name)}: ${repoHealth(r).why}`).join("\n")}>
            {attention.length} need{attention.length === 1 ? "s" : ""} you
          </span>
        )}
        {ov?.task && <JiraStatusChip j={ov.task} />}
      </div>
      {open && ov && (
        <div className="board-repos">
          {ov.repos.map((r) => (
            <div key={r.name} className="board-repo">
              <HealthDot r={r} />
              <b>{repoLabel(r.name)}</b>
              {r.reported?.status && <StatusChip status={r.reported.status} />}
              {r.pr && <PrChip pr={r.pr} />}
              {r.jira && <JiraStatusChip j={r.jira} />}
              <span className="muted one-line">{repoHealth(r).why}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
