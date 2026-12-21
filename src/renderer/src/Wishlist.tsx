// The wishlist: each repo's own GitHub issues with its orchestra's wish label. Add a wish here; where
// each stands (sc:* labels) is shown, and unsupervised orchestras pick them by themselves. With several
// instances on one wishlist: who holds each (its claim), what it needs (sc:on:*), Take over and Let go.
import { useEffect, useState } from "react";
import { canTakeOver, type InstanceIdentity, DEFAULT_MAX_TAKEOVERS, isStale, missingTags, needsOf, notByOf } from "../../shared/claims.ts";
import { PersonIcon } from "./OsLogos.tsx";
import type { RepoEntry, Wish, WishList, WishRun, WishStage } from "../../shared/types.ts";
import { AcceptRisk, WishFacts } from "./WishFacts.tsx";
import { linesOf } from "../../shared/lines.ts";
import { agentNameNow } from "./agents.ts";
import { repoLabel } from "./labels.ts";
import { askConfirm, tell } from "./Dialog.tsx";
import { blockersOf, wishKey } from "../../shared/wishes.ts";

/** How a wish is named in the list: an issue by its number, a Commission (a Slack thread) by 💬. */
const wishRef = (w: Wish) => (w.carrier === "slack" ? "💬" : `#${w.number}`);

const api = window.superconductor;

/** "triage: Copilot · verifier: Claude (opus)": the agents a wish names of its own. */
const pickText = (w: Wish) =>
  (["triage", "verifier"] as const)
    .flatMap((role) => {
      const p = w.agents?.[role];
      return p ? [`${role}: ${agentNameNow(p.agent)}${p.model ? ` (${p.model})` : ""}`] : [];
    })
    .join(" · ");

/** "3 h" / "40 min": how long ago. */
const ago = (iso: string, now: number) => {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  return min < 90 ? `${min} min` : min < 48 * 60 ? `${Math.round(min / 60)} h` : `${Math.round(min / 1440)} d`;
};

export const STAGE_TEXT: Record<WishStage, string> = {
  new: "new",
  triaging: "reading it",
  planned: "planned",
  implementing: "in progress",
  verifying: "checking",
  pr: "PR open",
  merged: "done",
  "needs-human": "needs you",
};

/** The orchestra shown (kept while the app runs); "" = repos in none, undefined = all. */
let keptLine: string | undefined;

export function WishlistView({
  repos,
  onOpenFeature,
  onAdd,
  reload,
  featureOf,
  runOf,
  onLoaded,
}: {
  repos: RepoEntry[];
  onOpenFeature: (id: string) => void;
  /** Opens the Add-a-wish dialog (AddWish.tsx); `reload` changes when one was added. */
  onAdd: () => void;
  reload: number;
  featureOf: (w: Wish) => string | undefined;
  /** The run working a wish here, for what the verifier said of it and what it cost. */
  runOf?: (w: Wish) => WishRun | undefined;
  /** Every open wish, after a load of all orchestras (the sidebar's tally); a filtered view is not reported. */
  onLoaded?: (all: { wishes: Wish[]; repos: string[] }) => void;
}) {
  const lines = linesOf(repos);
  const [line, setLineRaw] = useState<string | undefined>(keptLine);
  const setLine = (l: string | undefined) => setLineRaw((keptLine = l));
  const [data, setData] = useState<WishList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [me, setMe] = useState<(InstanceIdentity & { repoNeeds: Record<string, string[]> }) | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => void api.wishMe().then(setMe), [reload]);
  const act = async (key: string, what: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(key);
    const r = await what();
    setBusy(null);
    if (!r.ok) void tell(r.error);
    void load();
  };
  const load = async () => {
    setLoading(true);
    const shown = line;
    const r = await api.wishes(shown);
    setLoading(false);
    if (r.ok) {
      setData(r.value);
      setError(null);
      if (shown === undefined) onLoaded?.(r.value);
    } else setError(r.error);
  };
  useEffect(() => void load(), [line, reload]);

  const byRepo = new Map<string, Wish[]>();
  for (const w of data?.wishes ?? []) byRepo.set(w.repo, [...(byRepo.get(w.repo) ?? []), w]);

  return (
    <div className="settings wishlist-page">
      <header className="ws-header">
        <h1>Wishlist</h1>
        <span className="muted">{data ? `${data.wishes.length} open wish${data.wishes.length === 1 ? "" : "es"}` : loading ? "Looking…" : ""}</span>
        <span className="spacer" />
        <button onClick={() => void load()} disabled={loading}>
          {loading ? "Looking…" : "Refresh"}
        </button>
        <button className="primary" onClick={onAdd}>
          + Add a wish
        </button>
      </header>
      <p className="muted small">
        Wishes are each repo's own GitHub issues with the wish label. An orchestra working unsupervised picks them by itself (Configure →
        Orchestras); where each stands is a label on the issue (sc:…), and what it decided is in the issue's comments. 🎵 says which
        Superconductor is on it{me ? ` (this one is ${me.name}: ${me.tags.join(", ")})` : ""}; a wish labelled sc:on:&lt;tag&gt; is taken only by one with that tag. Only wishes written by the GitHub login this machine is logged in as (and not edited by anyone else) are worked on:
        other people's stay listed, marked, and never reach an agent.
      </p>
      <div className="segmented small wishlist-lines">
        <button className={line === undefined ? "active" : ""} onClick={() => setLine(undefined)}>
          All
        </button>
        {lines.map((l) => (
          <button key={l} className={line === l ? "active" : ""} onClick={() => setLine(l)}>
            {l}
          </button>
        ))}
        {repos.some((r) => !r.line) && lines.length > 0 && (
          <button className={line === "" ? "active" : ""} onClick={() => setLine("")}>
            in no orchestra
          </button>
        )}
      </div>
      {error && <p className="del">{error}</p>}
      {data?.errors.map((e) => (
        <p key={e.repo} className="del small">
          {repoLabel(e.repo)}: {e.error}
        </p>
      ))}
      {data && !data.wishes.length && !loading && <p className="muted">No open wishes{data.repos.length ? "" : " (no repos here are on GitHub)"}.</p>}
      {[...byRepo.entries()].map(([r, list]) => (
        <section key={r} className="wish-repo">
          <h3>{repoLabel(r)}</h3>
          {list.map((w) => {
            const f = featureOf(w);
            const now = Date.now();
            const key = wishKey(w);
            const needs = needsOf(w.labels, me?.repoNeeds[w.repo]);
            const lacks = me ? missingTags(needs, me.tags) : [];
            const notBy = notByOf(w.labels);
            const mine = Boolean(me && w.claim?.by === me.name);
            const quiet = Boolean(me && w.claim && !mine && isStale(w.claim, now, me.staleAfterMs));
            const run = runOf?.(w);
            const blockers = w.stage === "new" ? blockersOf(w.body) : [];
            // Its orchestra's takeover cap (Configure → Orchestras → Unsupervised).
            const cap = data?.maxTakeovers?.[w.repo] ?? DEFAULT_MAX_TAKEOVERS;
            const takeable = canTakeOver(w.claim, cap);
            return (
              <div key={key} className={`wish-row${w.trusted ? "" : " wish-foreign"}`}>
                <span className={`wish-stage stage-${w.stage}`}>{STAGE_TEXT[w.stage]}</span>
                <button className="link wish-title" onClick={() => void api.openUrl(w.url)} title={w.body.slice(0, 400)}>
                  {wishRef(w)} {w.title}
                </button>
                <span className="muted small">
                  {w.author} · {w.createdAt.slice(0, 10)}
                </span>
                {!w.trusted && (
                  <span className="small del" title="Superconductor only works wishes written by the GitHub login this machine's gh is logged in as, and that nobody else edited. This one is shown, and never worked on (and never read by an agent) here.">
                    not this instance's · {w.untrustedWhy}
                  </span>
                )}
                {w.agents && <span className="muted small" title="The agents this wish names of its own">{pickText(w)}</span>}
                {blockers.length > 0 && (
                  <span className="muted small" title={`Its description says "Blocked by ${blockers.map((n) => `#${n}`).join(", ")}": it is not started while any of them is open (or cannot be looked up), and is once they are closed`}>
                    blocked by {blockers.map((n) => `#${n}`).join(", ")}
                  </span>
                )}
                {run && <WishFacts run={run} />}
                {run && <AcceptRisk run={run} />}
                {needs.length > 0 && (
                  <span className={`small ${lacks.length ? "del" : "muted"}`} title={lacks.length ? `This instance lacks ${lacks.join(", ")}: it does not take this wish` : "Only an instance with these tags takes it"}>
                    needs {needs.join(", ")}
                  </span>
                )}
                {notBy.length > 0 && (
                  <span className="muted small wish-not-by" title={`Preferably not handled by ${notBy.join(", ")}: it takes the wish only if no other instance has within its Take over after (label sc:not-by:…)`}>
                    <PersonIcon slashed size={12} /> not by {notBy.join(", ")}
                  </span>
                )}
                {w.claim && (
                  <span
                    className={`small wish-holder${quiet ? " del" : " muted"}`}
                    title={`Claimed ${w.claim.at.slice(0, 16).replace("T", " ")}${w.claim.over ? `, taken over from ${w.claim.over}` : ""}${w.claim.n ? `; taken over ${w.claim.n} of ${cap} times` : ""}; last alive ${ago(w.claim.beat, now)} ago`}
                  >
                    🎵 {mine ? "here" : w.claim.by}
                    {quiet ? ` · quiet ${ago(w.claim.beat, now)}` : ""}
                    {w.claim.n ? ` · taken over ${w.claim.n}×` : ""}
                  </span>
                )}
                {w.trusted && me && !mine && !lacks.length && (
                  <button
                    className="link small"
                    disabled={busy === key || !takeable}
                    title={!takeable ? `Taken over ${w.claim?.n} times already (the limit is ${cap}): repeated takeovers point to a larger problem, so it needs a person to look` : w.claim ? `Work on it here instead of ${w.claim.by} (it stops there), from triage` : "Work on it here now, from triage, whatever the orchestra's limits"}
                    onClick={async () => {
                      if (w.claim && !(await askConfirm(`Take ${wishRef(w)} ${w.title} over from ${w.claim.by}? It stops there (its feature is kept) and starts here again from triage.`))) return;
                      void act(key, () => api.takeOverWish(w.repo, w.number, w.carrier));
                    }}
                  >
                    {busy === key ? "taking…" : w.claim ? "take over" : "take"}
                  </button>
                )}
                {w.trusted && mine && (
                  <button
                    className="link small"
                    disabled={busy === key}
                    title="Stop working on it here and give it back: another Superconductor may take it"
                    onClick={() => void askConfirm(`Let go of ${wishRef(w)} ${w.title}? Its chats stop here, its feature is kept, and it is new again for the other instances.`).then((ok) => void (ok && act(key, () => api.releaseWish(key))))}
                  >
                    let go
                  </button>
                )}
                {f && (
                  <button className="link small" onClick={() => onOpenFeature(f)}>
                    feature →
                  </button>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
