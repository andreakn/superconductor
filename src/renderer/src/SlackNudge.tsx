// Nudging a PR's requested reviewers on Slack, beside the 👤: each person asked (not teams) is linked to a
// Slack person (by hand, once per orchestra) and gets a DM from the orchestra's nudge template. Each
// nudge is counted per PR, so the menu tells how often and how long ago someone was nudged.
import { useEffect, useState } from "react";
import type { PrDetails } from "../../shared/github.ts";
import { agoText, loginKey, nudgeMessage, type SlackReviewInfo } from "../../shared/slack.ts";
import { LinkPerson } from "./SlackNotify.tsx";

const api = window.superconductor;

/** Slack's four-colour mark, small enough to sit beside the 👤. */
function SlackMark() {
  return (
    <svg className="slack-mark" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
      <rect x="2" y="8.5" width="9.5" height="3" rx="1.5" fill="#36C5F0" />
      <circle cx="10" cy="4" r="1.6" fill="#36C5F0" />
      <rect x="12.5" y="2" width="3" height="9.5" rx="1.5" fill="#2EB67D" />
      <circle cx="20" cy="10" r="1.6" fill="#2EB67D" />
      <rect x="12.5" y="12.5" width="9.5" height="3" rx="1.5" fill="#ECB22E" />
      <circle cx="14" cy="20" r="1.6" fill="#ECB22E" />
      <rect x="8.5" y="12.5" width="3" height="9.5" rx="1.5" fill="#E01E5A" />
      <circle cx="4" cy="14" r="1.6" fill="#E01E5A" />
    </svg>
  );
}

/** The Slack icon beside the 👤, shown while at least one person is asked to review the PR. */
export function SlackNudgeIcon({ pr, busy, featureId, repo }: { pr: PrDetails; busy: boolean; featureId: string; repo: string }) {
  const [open, setOpen] = useState(false);
  const people = pr.human?.people ?? [];
  if (!people.length) return null;
  return (
    <span className="info-wrap">
      <button className="human-icon link slack-icon" disabled={busy} title={`Nudge ${people.map((p) => `@${p}`).join(", ")} on Slack`} onClick={() => setOpen(!open)}>
        <SlackMark />
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <NudgeMenu pr={pr} featureId={featureId} repo={repo} people={people} onClose={() => setOpen(false)} />
        </>
      )}
    </span>
  );
}

function NudgeMenu({ pr, featureId, repo, people, onClose }: { pr: PrDetails; featureId: string; repo: string; people: string[]; onClose: () => void }) {
  // undefined: loading; null: the orchestra has no Slack.
  const [info, setInfo] = useState<SlackReviewInfo | null | undefined>(undefined);
  const [text, setText] = useState("");
  const [linking, setLinking] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let live = true;
    void api.slackReviewInfo(featureId, pr.url).then((r) => {
      if (!live) return;
      if (!r.ok) {
        setError(r.error);
        return setInfo(null);
      }
      setInfo(r.value);
      if (r.value) setText(nudgeMessage(r.value.nudgeTemplate, pr, repo));
    });
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      live = false;
      clearInterval(tick);
    };
  }, [featureId, pr.url, repo]);

  async function nudge(login: string) {
    setSending(login);
    setError(null);
    const r = await api.slackNudge(featureId, pr.url, login, text.trim());
    setSending(null);
    if (!r.ok) return setError(r.error);
    setNow(Date.now());
    setInfo((i) => i && { ...i, nudges: { ...i.nudges, [loginKey(login)]: r.value } });
  }

  async function unlink(login: string) {
    const r = await api.slackLinkPerson(featureId, login, null);
    if (!r.ok) return setError(r.error);
    setInfo((i) => {
      if (!i) return i;
      const { [loginKey(login)]: _gone, ...people } = i.people;
      return { ...i, people };
    });
  }

  return (
    <div className="popover human-popover slack-notify" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div>
        <b>Nudge on Slack{info?.domain ? ` (${info.domain}.slack.com)` : ""}</b>
      </div>
      {info === undefined && <div className="muted small">Loading…</div>}
      {info === null && !error && <div className="muted small">This feature's orchestra has no Slack yet: add a token in Configure → Orchestras → Slack.</div>}
      {info &&
        people.map((login) => {
          const k = loginKey(login);
          const person = info.people[k];
          const n = info.nudges[k];
          return (
            <div key={k} className="slack-row">
              <div className="row">
                <span className="slack-who" title={person ? `@${login} is ${person.name}${person.handle ? ` (@${person.handle})` : ""} on Slack` : undefined}>
                  @{login}
                  {person ? <span className="muted"> → {person.name}</span> : <span className="muted"> (not linked)</span>}
                </span>
                <span className={`small ${n ? "" : "muted"}`} title={n ? `Last nudged ${new Date(n.at).toLocaleString()}` : undefined}>
                  {n ? `🔔 ${n.count}× · ${agoText(n.at, now)}` : "never nudged"}
                </span>
                <span className="spacer" />
                {person ? (
                  <button className="link small" title={`Forget that @${login} is ${person.name} on Slack`} onClick={() => void unlink(login)}>
                    unlink
                  </button>
                ) : null}
                <button className="link small" onClick={() => setLinking(linking === login ? null : login)}>
                  {linking === login ? "cancel" : person ? "relink…" : "link…"}
                </button>
                <button className="primary" disabled={!person || !text.trim() || sending !== null} title={person ? `DM ${person.name} the message below` : "Link them to a Slack person first"} onClick={() => void nudge(login)}>
                  {sending === login ? "Nudging…" : "Nudge"}
                </button>
              </div>
              {linking === login && (
                <LinkPerson
                  featureId={featureId}
                  login={login}
                  onLinked={(p) => {
                    setInfo((i) => i && { ...i, people: { ...i.people, [k]: p } });
                    setLinking(null);
                  }}
                  onError={setError}
                />
              )}
            </div>
          );
        })}
      {info && <textarea className="wide" rows={2} value={text} onChange={(e) => setText(e.target.value)} />}
      {error && <div className="human-error small">{error}</div>}
      <div className="row">
        {info && <span className="muted small">From the {info.line} orchestra's nudge template.</span>}
        <span className="spacer" />
        <button onClick={onClose}>Close</button>
      </div>
    </div>
  );
}
