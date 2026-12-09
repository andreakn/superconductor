// After asking people to review a PR: tell them on Slack, in the feature's orchestra's workspace. Each
// reviewer gets their DM (once linked to a Slack person, by hand the first time), a channel, or nothing.
import { useEffect, useState } from "react";
import type { PrDetails, ReviewerEntity } from "../../shared/github.ts";
import { reviewerKey } from "../../shared/github.ts";
import { channelLabel, groupSends, loginKey, normalizeChannel, nudgeMessage, type SlackPerson, type SlackReviewInfo, type SlackSent, type SlackTarget } from "../../shared/slack.ts";

const api = window.superconductor;

/** A reviewer's choice: nothing, their DM, linking them first, a recent channel ("ch:<channel>"), or another channel. */
type Choice = "none" | "dm" | "link" | "other" | `ch:${string}`;

const label = (e: ReviewerEntity) => (e.kind === "user" ? `@${e.login}` : `👥 ${e.name ?? e.slug}`);

export function SlackNotify(props: { featureId: string; repo: string; pr: PrDetails; who: ReviewerEntity[]; info: SlackReviewInfo; onDone: () => void }) {
  const { featureId, info } = props;
  const [people, setPeople] = useState(info.people);
  const linked = (e: ReviewerEntity): SlackPerson | undefined => (e.kind === "user" ? people[loginKey(e.login)] : undefined);
  const [choices, setChoices] = useState<Record<string, Choice>>(() => Object.fromEntries(props.who.map((e) => [reviewerKey(e), linked(e) ? "dm" : "none"])));
  const [others, setOthers] = useState<Record<string, string>>({});
  const [text, setText] = useState(() => nudgeMessage(info.nudgeTemplate, props.pr, props.repo));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<SlackSent[]>([]);
  const choose = (k: string, c: Choice) => setChoices((m) => ({ ...m, [k]: c }));

  const target = (e: ReviewerEntity): SlackTarget | null => {
    const c = choices[reviewerKey(e)];
    const person = linked(e);
    if (c === "dm") return person ? { kind: "dm", person } : null;
    if (c?.startsWith("ch:")) return { kind: "channel", channel: c.slice(3) };
    if (c === "other") {
      const channel = normalizeChannel(others[reviewerKey(e)] ?? "");
      return channel ? { kind: "channel", channel } : null;
    }
    return null;
  };
  const sends = groupSends(
    props.who.map((e) => ({ to: target(e), mention: linked(e)?.id })),
    text.trim(),
  );

  async function send() {
    setSending(true);
    setError(null);
    const r = await api.slackSend(featureId, sends);
    setSending(false);
    if (!r.ok) return setError(r.error);
    const bad = r.value.filter((x) => !x.ok);
    if (!bad.length) return props.onDone();
    setFailed(bad);
  }

  return (
    <div className="slack-notify">
      <h4>Tell them on Slack ({info.domain ? `${info.domain}.slack.com` : `the ${info.line} orchestra's`})</h4>
      {props.who.map((e) => {
        const k = reviewerKey(e);
        const person = linked(e);
        const c = choices[k] ?? "none";
        return (
          <div key={k} className="slack-row">
            <div className="row">
              <span className="slack-who">{label(e)}</span>
              <select value={c} onChange={(ev) => choose(k, ev.target.value as Choice)}>
                <option value="none">Don't tell</option>
                {person && <option value="dm">DM {person.name}</option>}
                {e.kind === "user" && <option value="link">{person ? "Link to another Slack person…" : "Link to a Slack person…"}</option>}
                {info.channels.map((ch) => (
                  <option key={ch} value={`ch:${ch}`}>
                    {channelLabel(ch)}
                  </option>
                ))}
                <option value="other">A channel…</option>
              </select>
              {person && c !== "link" && (
                <button
                  className="link small"
                  title={`Forget that @${e.kind === "user" ? e.login : ""} is ${person.name} on Slack`}
                  onClick={() => {
                    if (e.kind !== "user") return;
                    void api.slackLinkPerson(featureId, e.login, null).then((r) => {
                      if (!r.ok) return setError(r.error);
                      setPeople(({ [loginKey(e.login)]: _gone, ...rest }) => rest);
                      if (c === "dm") choose(k, "none");
                    });
                  }}
                >
                  unlink
                </button>
              )}
            </div>
            {c === "link" && e.kind === "user" && (
              <LinkPerson
                featureId={featureId}
                login={e.login}
                onLinked={(p) => {
                  setPeople((m) => ({ ...m, [loginKey(e.login)]: p }));
                  choose(k, "dm");
                }}
                onError={setError}
              />
            )}
            {c === "other" && (
              <input
                className="reviewer-search"
                autoFocus
                value={others[k] ?? ""}
                placeholder="#channel, or its link (Copy link in Slack)"
                onChange={(ev) => setOthers((m) => ({ ...m, [k]: ev.target.value }))}
              />
            )}
          </div>
        );
      })}
      <textarea className="wide" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
      {failed.map((f, i) => (
        <div key={i} className="human-error small">
          {f.to.kind === "dm" ? f.to.person.name : channelLabel(f.to.channel)}: {f.error}
        </div>
      ))}
      {error && <div className="human-error small">{error}</div>}
      <div className="row">
        <span className="muted small">{sends.length ? `${sends.length} message${sends.length === 1 ? "" : "s"}` : "Nobody to tell."}</span>
        <span className="spacer" />
        <button onClick={props.onDone}>{failed.length ? "Done" : "Skip"}</button>
        <button className="primary" disabled={!sends.length || !text.trim() || sending} onClick={() => void send()}>
          {sending ? "Sending…" : failed.length ? "Try again" : "Send"}
        </button>
      </div>
    </div>
  );
}

/** Finds a Slack person by name to link a GitHub login to (searched once typing pauses). */
export function LinkPerson(props: { featureId: string; login: string; onLinked: (p: SlackPerson) => void; onError: (e: string) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<SlackPerson[] | null>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const t = query.trim();
    if (!t) {
      setFound(null);
      setSearching(false);
      return;
    }
    let live = true;
    setSearching(true);
    const timer = setTimeout(() => {
      void api.slackSearchPeople(props.featureId, t).then((r) => {
        if (!live) return;
        setSearching(false);
        if (r.ok) setFound(r.value);
        else props.onError(r.error);
      });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, props.featureId]);
  return (
    <div className="slack-link">
      <input className="reviewer-search" autoFocus value={query} placeholder={`Who is @${props.login} on Slack? Type a name…`} onChange={(e) => setQuery(e.target.value)} />
      {searching ? (
        <div className="muted small">Searching Slack… (the first search reads the workspace's people)</div>
      ) : (
        found &&
        (found.length ? (
          <div className="reviewer-chips">
            {found.map((p) => (
              <button
                key={p.id}
                className="reviewer-chip"
                title={p.handle ? `@${p.handle}` : p.id}
                onClick={() =>
                  void api.slackLinkPerson(props.featureId, props.login, p).then((r) => (r.ok ? props.onLinked(p) : props.onError(r.error)))
                }
              >
                {p.name}
                {p.handle ? <span className="muted"> @{p.handle}</span> : null}
              </button>
            ))}
          </div>
        ) : (
          <div className="muted small">No one found.</div>
        ))
      )}
    </div>
  );
}
