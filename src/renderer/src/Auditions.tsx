// Auditions: the open PRs whose review is requested of you or your teams (in the configured repos), and the agent
// reviews of them. Review starts one in the background, read-only; its draft (verdict, general comment, line comments)
// waits here to be read, trimmed and posted (or is posted by itself where the repo says so). Its chat sits beside the
// draft, to steer it: drop a comment, look again, be stricter.
import { type ReactNode, useEffect, useRef, useState } from "react";
import { type AuditionAutopilot, auditionCount, auditionKey, type AuditionPostpone, type AuditionRequest, type AuditionRun, type PostedAudition, postedDone, POSTPONE_DAYS, postponedNow, sortPosted } from "../../shared/auditions.ts";
import type { Chat } from "../../shared/chat.ts";
import { agoText } from "../../shared/slack.ts";
import type { AuditionsOverview, Feature } from "../../shared/types.ts";
import { SingleChat } from "./Chat.tsx";
import { askConfirm } from "./Dialog.tsx";
import { repoLabel } from "./labels.ts";

export { auditionCount };

const api = window.superconductor;

/** The Auditions overview (the sidebar's count and the view), read again when it changes and every 5 minutes. */
export function useAuditions(enabled: boolean): { view: AuditionsOverview | null; error: string | null; loading: boolean; reload: (force?: boolean) => Promise<void> } {
  const [view, setView] = useState<AuditionsOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const reload = async (force = false) => {
    const mine = ++seq.current;
    if (force) setLoading(true);
    const r = await api.auditions(force).catch((e: Error) => ({ ok: false as const, error: e.message }));
    if (mine !== seq.current) return; // a newer read answers instead
    setLoading(false);
    if (r.ok) {
      setView(r.value);
      setError(null);
    } else setError(r.error);
  };
  useEffect(() => {
    if (!enabled) return setView(null);
    void reload();
    const off = api.onAuditionsChanged(() => void reload());
    const t = setInterval(() => void reload(), 5 * 60_000);
    return () => {
      off();
      clearInterval(t);
    };
  }, [enabled]);
  return { view, error, loading, reload };
}

const key = auditionKey;

/** "until Fri 12 Dec, 14:00" or "indefinitely". */
export function postponeLabel(p: Pick<AuditionPostpone, "until">): string {
  if (!p.until) return "indefinitely";
  const d = new Date(p.until);
  return `until ${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}, ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
}

/** Puts a review request off: a choice of how long. */
function PostponeControl({ r, onError }: { r: AuditionRequest; onError: (e: string) => void }) {
  return (
    <select
      className="small audition-postpone"
      value=""
      title="Not now? Postpone it: it leaves this list and the sidebar's count until then (see Postponed)"
      onChange={(e) => {
        const v = e.target.value;
        if (!v) return;
        void api.postponeAudition(r.slug, r.number, v === "indefinitely" ? null : Number(v)).then((res) => {
          if (!res.ok) onError(res.error);
        });
      }}
    >
      <option value="">Postpone…</option>
      {POSTPONE_DAYS.map((d) => (
        <option key={d} value={d}>
          {d} day{d === 1 ? "" : "s"}
        </option>
      ))}
      <option value="indefinitely">Indefinitely</option>
    </select>
  );
}

export function AuditionsScreen(props: {
  view: AuditionsOverview | null;
  error: string | null;
  loading: boolean;
  reload: (force?: boolean) => Promise<void>;
  /** Every feature and chat, the hidden ones too: an audition's chat is shown beside its draft. */
  features: Feature[];
  chats: Chat[];
  /** Opens a feature: the Open link on ✈ Autopilot's news line goes to the sketch it made (taking off itself stays on Auditions). */
  onOpenFeature: (id: string) => void;
}) {
  const { view } = props;
  const [open, setOpen] = useState<string | null>(null);
  const [starting, setStarting] = useState<Set<string>>(new Set());
  // The news line; featureId (only after ✈ Autopilot took off) offers an Open link to the sketch it made.
  const [news, setNews] = useState<{ text: string; featureId?: string } | null>(null);
  const say = (text: string | null) => setNews(text === null ? null : { text });
  const [showPostponed, setShowPostponed] = useState(false);
  const [flying, setFlying] = useState<Set<string>>(new Set());
  const now = Date.now();

  const runs = view?.runs ?? [];
  const shown = runs.find((r) => r.id === open);
  useEffect(() => {
    // The audition shown was posted or discarded: back to the list.
    if (open && view && !shown) setOpen(null);
  }, [open, view, shown]);
  if (shown) {
    const host = props.features.find((f) => f.id === shown.id);
    const chat = props.chats.find((c) => c.id === shown.chatId);
    return <AuditionDetail run={shown} host={host} chat={chat} onBack={() => setOpen(null)} onNews={say} />;
  }

  const live = new Map(runs.map((r) => [key(r), r]));
  const postedAt = new Map((view?.posted ?? []).map((p) => [`${key(p)}@${p.headSha}`, p]));
  const allRequests = view?.list.requests ?? [];
  // Postponed requests leave the lists until their time runs out (the overview is read again every 5 minutes).
  const postponed = new Map(postponedNow(view?.postponed ?? [], now).map((p) => [key(p), p]));
  const later = allRequests.filter((r) => postponed.has(key(r)) && !live.has(key(r)));
  const requests = allRequests.filter((r) => !later.includes(r));
  const mine = requests.filter((r) => r.direct);
  const teams = requests.filter((r) => !r.direct);
  const byTeam = new Map<string, AuditionRequest[]>();
  for (const r of teams) {
    const t = r.teams.join(", ") || "your teams";
    byTeam.set(t, [...(byTeam.get(t) ?? []), r]);
  }
  const ready = runs.filter((r) => r.stage !== "auditioning");
  const going = runs.filter((r) => r.stage === "auditioning");
  const count = auditionCount(view?.list ?? null, runs, view?.posted ?? [], view?.postponed ?? [], now);

  const offers = view?.autopilot ?? {};
  const takeOff = async (p: { slug: string; number: number }, repo: string) => {
    const k = key(p);
    setFlying((s) => new Set(s).add(k));
    const res = await api.autopilotAudition(p.slug, p.number);
    setFlying((s) => new Set([...s].filter((x) => x !== k)));
    if (!res.ok) return say(res.error);
    // Stay on Auditions: the news line's Open link goes to the sketch when wanted.
    setNews({ text: `On autopilot: #${p.number} in ${repo}`, featureId: res.value.id });
  };
  const autopilotButton = (p: { slug: string; number: number }, repo: string) => {
    const offer = offers[key(p)];
    if (!offer) return null;
    return <AutopilotButton offer={offer} busy={flying.has(key(p))} onClick={() => void takeOff(p, repo)} />;
  };

  const start = async (r: AuditionRequest) => {
    setStarting((s) => new Set(s).add(key(r)));
    const res = await api.startAudition(r.repo, r.number);
    setStarting((s) => new Set([...s].filter((k) => k !== key(r))));
    if (res.ok) setOpen(res.value.id);
    else say(res.error);
  };

  const row = (r: AuditionRequest) => {
    const run = live.get(key(r));
    const posted = postedAt.get(`${key(r)}@${r.headSha}`);
    return (
      <div key={key(r)} className={`audition-row${r.draft ? " is-draft" : ""}`}>
        <span className="audition-repo">{repoLabel(r.repo)}</span>
        <button className="link audition-title" onClick={() => void api.openUrl(r.url)} title={`Open #${r.number} on GitHub`}>
          #{r.number} {r.title}
        </button>
        {r.draft && <span className="chip">draft</span>}
        <span className="muted small">
          {r.author} · {agoText(r.createdAt, now)} · <span className="add">+{r.additions}</span> <span className="del">−{r.deletions}</span> in {r.changedFiles} file{r.changedFiles === 1 ? "" : "s"}
        </span>
        <span className="spacer" />
        {posted && !run && (
          <span className="chip audition-posted" title={`You posted a review of this commit ${agoText(posted.postedAt, now)}`}>
            {posted.verdict === "approve" ? "approved ✓" : "reviewed ✓"}
          </span>
        )}
        {posted?.verdict === "approve" && !run && autopilotButton(r, repoLabel(r.repo))}
        {run ? (
          <button className="small" onClick={() => setOpen(run.id)}>
            {stageLabel(run)}
          </button>
        ) : (
          <>
            <PostponeControl r={r} onError={say} />
            <button className="primary small" disabled={starting.has(key(r))} onClick={() => void start(r)} title="An agent reviews it in the background, read-only: line comments and a verdict, for you to post">
              {starting.has(key(r)) ? "Starting…" : "Review"}
            </button>
          </>
        )}
      </div>
    );
  };

  const bringBack = async (r: AuditionRequest) => {
    const res = await api.postponeAudition(r.slug, r.number, "off");
    if (!res.ok) say(res.error);
  };

  const newsLine = news && (
    <p className="tuning-news small">
      {news.text}{" "}
      {news.featureId && (
        <button className="link small" onClick={() => props.onOpenFeature(news.featureId!)} title="Open the sketch on autopilot">
          Open
        </button>
      )}{" "}
      <button className="link small" onClick={() => setNews(null)}>
        Dismiss
      </button>
    </p>
  );

  if (showPostponed)
    return (
      <div className="settings auditions-view">
        <header className="ws-header">
          <h1>Postponed auditions</h1>
          <span className="muted">{later.length ? `${later.length} put off` : "Nothing postponed"}</span>
          <span className="spacer" />
          <button onClick={() => setShowPostponed(false)}>Back to auditions</button>
        </header>
        <p className="muted small">Review requests you put off. Each comes back to Auditions by itself when its time runs out; Bring back returns it now.</p>
        {newsLine}
        <section>
          {later.map((r) => (
            <div key={key(r)} className="audition-row is-postponed">
              <span className="audition-repo">{repoLabel(r.repo)}</span>
              <button className="link audition-title" onClick={() => void api.openUrl(r.url)} title={`Open #${r.number} on GitHub`}>
                #{r.number} {r.title}
              </button>
              <span className="muted small">{r.author}</span>
              <span className="spacer" />
              <span className="chip audition-postponed-chip">{postponeLabel(postponed.get(key(r))!)}</span>
              <button className="small" onClick={() => void bringBack(r)} title="Back to the Auditions list and the sidebar's count now">
                Bring back
              </button>
            </div>
          ))}
          {!later.length && <p className="muted small">Nothing is postponed.</p>}
        </section>
      </div>
    );

  return (
    <div className="settings auditions-view">
      <header className="ws-header">
        <h1>Auditions</h1>
        <span className="muted">{view ? (count ? `${count} waiting for you` : "Nothing waiting for you") : props.loading ? "Listening…" : ""}</span>
        <span className="spacer" />
        {later.length > 0 && (
          <button onClick={() => setShowPostponed(true)} title="The review requests you put off, and when each comes back">
            Postponed ({later.length})
          </button>
        )}
        <button onClick={() => void props.reload(true)} disabled={props.loading} title="Read the review requests from GitHub again (they are kept for 5 minutes)">
          {props.loading ? "Listening…" : "Refresh"}
        </button>
      </header>
      <p className="muted small">
        Open PRs whose review is requested of you or one of your teams, in the repos set up here. <b>Review</b> has an agent audition one in the background: it reads
        the change in a checkout of its own and drafts line comments and a general comment, or approves when nothing of note is found. It never changes code. Its
        review waits here for you to read, trim and post, unless the repo posts by itself (Configure → Repositories → auditions).
      </p>
      {(props.error || view?.list.error) && <p className="del">{props.error ?? view?.list.error}</p>}
      {newsLine}
      {ready.length > 0 && (
        <section>
          <h2>Ready for you</h2>
          {ready.map((r) => (
            <RunRow key={r.id} r={r} onOpen={() => setOpen(r.id)} />
          ))}
        </section>
      )}
      {going.length > 0 && (
        <section>
          <h2>Auditioning</h2>
          {going.map((r) => (
            <RunRow key={r.id} r={r} onOpen={() => setOpen(r.id)} />
          ))}
        </section>
      )}
      <section>
        <h2>Requested of you</h2>
        {mine.length ? mine.map(row) : <p className="muted small">{view ? "No reviews requested of you." : ""}</p>}
      </section>
      {byTeam.size > 0 && (
        <section>
          <h2>Requested of your teams</h2>
          {[...byTeam.entries()].map(([team, list]) => (
            <div key={team} className="audition-team">
              <h3>{team}</h3>
              {list.map(row)}
            </div>
          ))}
        </section>
      )}
      {view && view.list.elsewhere > 0 && (
        <p className="muted small">
          {view.list.elsewhere} more in repos not set up here (add them in Configure to review them here).
        </p>
      )}
      {(view?.posted.length ?? 0) > 0 && (
        <section>
          <h2>Posted lately</h2>
          {sortPosted(view!.posted.slice(0, 10)).map((p) => (
            <PostedRow key={`${key(p)}@${p.headSha}`} p={p} now={now} autopilot={p.verdict === "approve" && !postedDone(p) ?autopilotButton(p, p.repo ? repoLabel(p.repo) : p.slug.split("/")[1]) : null} />
          ))}
        </section>
      )}
    </div>
  );
}

function stageLabel(r: AuditionRun): string {
  if (r.stage === "auditioning") return "Auditioning…";
  if (r.stage === "posting") return "Posting…";
  if (r.stage === "failed") return "Stopped";
  return r.draft.verdict === "approve" ? "Approve ready" : `${r.draft.comments.length} comment${r.draft.comments.length === 1 ? "" : "s"} ready`;
}

function RunRow({ r, onOpen }: { r: AuditionRun; onOpen: () => void }) {
  return (
    <div className="audition-row">
      <span className="audition-repo">{repoLabel(r.repo)}</span>
      <button className="link audition-title" onClick={onOpen}>
        #{r.number} {r.title}
      </button>
      <span className="muted small">{r.author}</span>
      {r.error && <span className="del small">{r.error}</span>}
      <span className="spacer" />
      <span className={`chip audition-stage stage-${r.stage}`}>{stageLabel(r)}</span>
      <button className={r.stage === "ready" ? "primary small" : "small"} onClick={onOpen}>
        Open
      </button>
    </div>
  );
}

/** ✈ Autopilot for an approved PR, its tooltip saying why it is offered. */
function AutopilotButton({ offer, busy, onClick }: { offer: AuditionAutopilot; busy: boolean; onClick: () => void }) {
  const why = offer.why === "customer" ? `${offer.author ?? "its author"} is an autopilot customer` : "the repo allows autopilot";
  return (
    <button className="small" disabled={busy} onClick={onClick} title={`Offered because ${why}. A sketch takes over the PR's branch and sees it through to merge on autopilot.`}>
      {busy ? "Starting…" : "✈ Autopilot"}
    </button>
  );
}

function PostedRow({ p, now, autopilot }: { p: PostedAudition; now: number; autopilot: ReactNode }) {
  return (
    <div className={`audition-row posted${postedDone(p) ? " is-done" : ""}`}>
      <span className="chip audition-posted">{p.verdict === "approve" ? "approved" : `${p.comments} comment${p.comments === 1 ? "" : "s"}`}</span>
      {p.state && <span className={`chip audition-pr-state state-${p.state.toLowerCase()}`}>{p.state.toLowerCase()}</span>}
      <button className="link audition-title" onClick={() => void api.openUrl(p.url)}>
        {p.slug.split("/")[1]} #{p.number} {p.title}
      </button>
      <span className="spacer" />
      <span className="muted small">
        {p.by === "itself" ? "posted by itself" : "posted"} {agoText(p.postedAt, now)}
      </span>
      {autopilot}
    </div>
  );
}

/** One audition: its draft to read, trim and post, with its chat beside it to steer. */
function AuditionDetail(props: { run: AuditionRun; host?: Feature; chat?: Chat; onBack: () => void; onNews: (s: string) => void }) {
  const { run } = props;
  const d = run.draft;
  const [body, setBody] = useState(d.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The agent may rewrite the general comment while the user is not editing it.
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setBody(d.body);
  }, [d.body]);

  const edit = async (patch: Parameters<typeof api.editAudition>[1]) => {
    const r = await api.editAudition(run.id, patch);
    setError(r.ok ? null : r.error);
  };
  const post = async () => {
    if (editing.current) await edit({ body });
    setBusy(true);
    const r = await api.postAudition(run.id);
    setBusy(false);
    if (r.ok) {
      props.onNews(`Posted your review of #${run.number} in ${repoLabel(run.repo)}: ${r.value.verdict === "approve" ? "approved" : `${r.value.comments} comment${r.value.comments === 1 ? "" : "s"}`}.`);
      props.onBack();
    } else setError(r.error);
  };
  const discard = async () => {
    if (!(await askConfirm(`Discard the audition of #${run.number}? Nothing is posted; its draft and chat go.`))) return;
    const r = await api.discardAudition(run.id);
    if (r.ok) props.onBack();
    else setError(r.error);
  };
  const auditioning = run.stage === "auditioning";
  const canPost = run.stage === "ready" && Boolean(d.verdict) && (d.verdict === "approve" || d.comments.length > 0 || body.trim().length > 0);

  return (
    <div className="auditions-detail">
      <div className="auditions-draft">
        <div className="auditions-draft-head">
          <button className="link small" onClick={props.onBack}>
            ← Auditions
          </button>
          <h2>
            <button className="link audition-title" onClick={() => void api.openUrl(run.url)} title="Open the PR on GitHub">
              #{run.number} {run.title}
            </button>
          </h2>
          <div className="muted small">
            {repoLabel(run.repo)} · by {run.author} · reviewed at <code>{run.headSha.slice(0, 7)}</code> · instructions: {run.instructionsFrom.join(" + ")} ·{" "}
            {run.post === "auto" ? "posts by itself" : "waits for you to post"}
          </div>
        </div>
        {auditioning && <p className="muted">The agent is reading the change; its comments show here as it drafts them.</p>}
        {run.error && <p className="del small">{run.error}</p>}
        {error && <p className="del small">{error}</p>}
        <div className="segmented small audition-verdict" title="The review's verdict on GitHub">
          <button className={d.verdict === "approve" ? "active" : ""} disabled={auditioning} onClick={() => void edit({ verdict: "approve" })}>
            Approve
          </button>
          <button className={d.verdict === "comment" ? "active" : ""} disabled={auditioning} onClick={() => void edit({ verdict: "comment" })}>
            Comment
          </button>
        </div>
        {!d.verdict && !auditioning && <span className="muted small">No verdict yet: pick one, or ask in the chat.</span>}
        <label className="audition-body">
          <span className="muted small">General comment</span>
          <textarea
            rows={Math.min(12, Math.max(3, body.split("\n").length + 1))}
            value={body}
            disabled={auditioning}
            placeholder={d.verdict === "approve" ? "Optional with an approval" : "The overall take, and what does not belong on one line"}
            onFocus={() => (editing.current = true)}
            onChange={(e) => setBody(e.target.value)}
            onBlur={() => {
              editing.current = false;
              if (body !== d.body) void edit({ body });
            }}
          />
        </label>
        <div className="audition-comments">
          <span className="muted small">
            {d.comments.length} line comment{d.comments.length === 1 ? "" : "s"}
          </span>
          {d.comments.map((c) => (
            <div key={c.id} className="audition-comment">
              <div className="audition-comment-head">
                <code className="audition-where" title={c.side === "LEFT" ? "On the base version (a deleted line)" : "On the PR's version"}>
                  {c.path}:{c.startLine !== undefined ? `${c.startLine}-` : ""}
                  {c.line}
                  {c.side === "LEFT" ? " (old)" : ""}
                </code>
                <span className="spacer" />
                <button className="link small" disabled={auditioning} onClick={() => void edit({ drop: [c.id] })} title="Leave this comment out of the review">
                  Drop
                </button>
              </div>
              {c.lineText !== undefined && <pre className="audition-line">{c.lineText}</pre>}
              <div className="audition-comment-body">{c.body}</div>
            </div>
          ))}
        </div>
        <div className="audition-actions">
          <button className="primary" disabled={!canPost || busy} onClick={() => void post()} title="Posts it to GitHub as your review">
            {busy || run.stage === "posting" ? "Posting…" : d.verdict === "approve" ? "Post approval" : "Post review"}
          </button>
          <button disabled={busy} onClick={() => void discard()}>
            Discard
          </button>
        </div>
      </div>
      <div className="auditions-chat">
        {props.chat && props.host ? <SingleChat chat={props.chat} ws={props.host} /> : <div className="chat-empty muted">Its chat is gone.</div>}
      </div>
    </div>
  );
}
