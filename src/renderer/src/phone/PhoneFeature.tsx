// A feature on the phone: its page (PRs and what can be done with them, then its chats) and the one next step home
// shows under its heading. When each button is offered, and what it does, is the desktop header's (featureActions.ts).
import { useState } from "react";
import { fightOffered } from "../../../shared/autopilot.ts";
import type { Chat } from "../../../shared/chat.ts";
import { awaitingBless } from "../../../shared/github.ts";
import { type ConfigView, copilotPending, copilotWanted, type Feature, type FeatureOverview, type WishRun } from "../../../shared/types.ts";
import { AutopilotWaiting } from "../AutopilotWaiting.tsx";
import { BlessList } from "../Bless.tsx";
import { askConfirm, tell } from "../Dialog.tsx";
import { requestCopilot, startFight, useFeatureActions } from "../featureActions.ts";
import { FeatureCost } from "../FeatureCost.tsx";
import { repoLabel } from "../labels.ts";
import { allMerged, PrChip, PrDetailsPanel, useOverview } from "../Overview.tsx";
import { setMuted } from "./offstage.ts";
import { ChatLine, labelOf, PhoneBar, WishLine } from "./parts.tsx";
import { go } from "./phoneNav.ts";

const api = window.superconductor;

type Actions = ReturnType<typeof useFeatureActions>;
const names = (repos: { name: string }[]) => repos.map((r) => repoLabel(r.name)).join(", ");
const some = (n: number, one: string) => (n === 1 ? one : `${one}s (${n})`);

/** ✈ Autopilot, after saying what it takes on. */
function AutopilotButton({ a }: { a: Actions }) {
  if (!a.autoStart) return null;
  const what = a.toCreate
    ? `Create the PRs for ${names(a.toCreate)}, then take them all the way (conflicts, review comments, CI) and merge once cleared.`
    : "Take the feature on from where it stands: have its PRs opened if there are none, then conflicts, review comments and CI, and merge once cleared.";
  return (
    <button className="primary" title={a.autoStart.title} onClick={() => void askConfirm(`${what} It hands control back only if it gets stuck.`, { title: "Autopilot?", ok: "✈ Autopilot" }).then((ok) => ok && a.autoStart?.onClick())}>
      ✈ Autopilot
    </button>
  );
}

function CreateButton({ a, draft }: { a: Actions; draft?: boolean }) {
  const repos = a.toCreate;
  if (!repos) return null;
  return (
    <button
      className={draft ? "" : "primary"}
      onClick={() => void askConfirm(`Ask the feature's chat to open a ${draft ? "draft " : ""}PR for ${names(repos)}?`, { ok: draft ? "Draft" : "Create" }).then((ok) => void (ok && a.createPrs(Boolean(draft), repos)))}
    >
      {some(repos.length, draft ? "Draft PR" : "Create PR")}
    </button>
  );
}

function MergeButton({ a }: { a: Actions }) {
  const cleared = a.canMergeAll;
  if (!cleared) return null;
  return (
    <button className="primary" disabled={a.merging} onClick={() => void a.mergeAll(cleared)}>
      {a.merging ? "Merging…" : `✓ ${some(cleared.length, "Merge PR")}`}
    </button>
  );
}

const toChat = (id: string) => go({ at: "chat", id });

/** On home, under a feature's heading: its one next step (Merge, Create PRs, ✈ Autopilot, Archive once merged), or nothing. */
export function NextStep({ f, chats, config, ov, reload, onRetire }: { f: Feature; chats: Chat[]; config: ConfigView; ov: FeatureOverview | null; reload: () => void; onRetire: (f: Feature) => void }) {
  const a = useFeatureActions({ feature: f, chats, config, ov, reload, openChat: toChat });
  const step = a.canMergeAll ? (
    <MergeButton a={a} />
  ) : a.toCreate ? (
    <CreateButton a={a} />
  ) : a.autoStart ? (
    <AutopilotButton a={a} />
  ) : allMerged(ov) ? (
    <button className="primary" onClick={() => onRetire(f)}>
      Archive…
    </button>
  ) : null;
  return step && <div className="ph-next">{step}</div>;
}

export function MuteButton({ f }: { f: Feature }) {
  const [busy, setBusy] = useState(false);
  const mute = async () => {
    setBusy(true);
    const r = await setMuted(f, !f.offstageMuted);
    setBusy(false);
    if (!r.ok) void tell(r.error);
  };
  return (
    <button
      disabled={busy}
      title={f.offstageMuted ? "List it in Offstage again" : "Hide it from Offstage's lists, counts and badges (only here: the desktop is unchanged). Undo under Muted on home."}
      onClick={() => void mute()}
    >
      {f.offstageMuted ? "Unmute" : "🔇 Mute in Offstage"}
    </button>
  );
}

/** The feature's PRs, one per repo: open it, ask Copilot, and Fix this per failing check and review thread. */
function Prs({ f, chats, ov, reload }: { f: Feature; chats: Chat[]; ov: FeatureOverview; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const act = async (question: string, what: () => Promise<{ ok: boolean; error?: string }>) => {
    if (!(await askConfirm(question))) return;
    setBusy(true);
    const r = await what();
    setBusy(false);
    if (!r.ok) void tell(r.error);
    reload();
  };
  const withPr = ov.repos.filter((r) => r.pr);
  if (!withPr.length) return <p className="muted small">No PRs yet.</p>;
  return (
    <>
      {withPr.map((r) => {
        const pr = r.pr!;
        const open = pr.state === "OPEN" || pr.state === "DRAFT";
        // The chat a fix goes to, as on the desktop: the repo's own, else the feature's.
        const chat = chats.filter((c) => c.repo === r.name).at(-1) ?? chats.filter((c) => !c.repo).at(-1);
        const to = chat?.repo ? `${repoLabel(r.name)}'s chat` : "the feature's chat";
        return (
          <section key={r.name} className="ph-card">
            <div className="ph-line">
              <button className="link ph-prlink" onClick={() => void api.openUrl(pr.url)}>
                <b>{repoLabel(r.name)}</b> <PrChip pr={pr} still /> ↗
              </button>
              {open && copilotPending(pr) ? (
                <span className="muted small" title="Copilot is reviewing">
                  🤖💭 reviewing
                </span>
              ) : (
                open &&
                copilotWanted(pr) && (
                  <button disabled={busy} onClick={() => void act(`Ask GitHub Copilot to review ${repoLabel(r.name)} #${pr.number}?`, () => requestCopilot(f.id, r.name))}>
                    🤖 Ask Copilot
                  </button>
                )
              )}
            </div>
            <BlessList pr={pr} featureId={f.id} onDone={reload} />
            {open && (
              <PrDetailsPanel
                pr={pr}
                fixBusy={busy}
                fixTo={to}
                {...(chat && !f.archived
                  ? {
                      onFixCheck: (name: string) => void act(`Ask ${to} to fix the failing check ${name}?`, () => api.fixCheck(f.id, r.name, chat.id, name)),
                      onFixThread: (url: string) => void act(`Ask ${to} to answer this comment?`, () => api.sendPrThreads(f.id, r.name, chat.id, [url])),
                    }
                  : {})}
              />
            )}
          </section>
        );
      })}
    </>
  );
}

export function PhoneFeature({ f, chats, wishes, config, onRetire }: { f: Feature; chats: Chat[]; wishes: WishRun[]; config: ConfigView; onRetire: (f: Feature) => void }) {
  const { ov, loading, reload, refresh } = useOverview(f);
  const a = useFeatureActions({ feature: f, chats, config, ov, reload, openChat: toChat });
  const merged = allMerged(ov);
  const fight = !a.fighting && (ov?.repos ?? []).some((r) => r.pr && fightOffered(r.pr, f));
  const bless = (ov?.repos ?? []).reduce((n, r) => n + (r.pr ? awaitingBless(r.pr).length : 0), 0);
  return (
    <>
      <PhoneBar title={labelOf(f)} sub={f.repos.map((r) => repoLabel(r.name)).join(" · ")}>
        <FeatureCost featureId={f.id} />
      </PhoneBar>
      <main className="ph-main">
        {f.autopilot && (
          <div className="ph-pilot">
            <span>
              {a.fighting ? "🥊 Fight" : "✈️ Autopilot"} <AutopilotWaiting a={f.autopilot} />
              {f.autopilot.waitingFor && <span className="small"> waiting for {f.autopilot.waitingFor}</span>}
            </span>
            <button onClick={() => void api.stopAutopilot(f.id)}>Manual control</button>
          </div>
        )}
        {bless > 0 && <p className="ph-note">✋ {bless === 1 ? "A comment" : `${bless} comments`} to bless, below.</p>}
        {merged && <p className="muted small">Every PR is merged: it can be archived.</p>}
        <div className="ph-actions">
          {/* A fight goes on to autopilot from here too, as on the desktop. */}
          <AutopilotButton a={a} />
          <CreateButton a={a} />
          <CreateButton a={a} draft />
          <MergeButton a={a} />
          {fight && (
            <button
              title="Fight Copilot and CI until a human can review: conflicts, failing CI and Copilot's comments are handled; the PR is marked ready, never merged"
              onClick={() =>
                void askConfirm("Keep the PRs free of conflicts, fix CI and answer Copilot's comments until a human can review them? Drafts are then marked ready, never merged.", { title: "Fight?", ok: "🥊 Fight" }).then(async (ok) => {
                  if (!ok) return;
                  const r = await startFight(f.id);
                  if (!r.ok) void tell(r.error);
                })
              }
            >
              🥊 Fight
            </button>
          )}
          <MuteButton f={f} />
          <button className={merged ? "primary" : "del"} onClick={() => onRetire(f)}>
            {merged ? "Archive…" : "Archive or delete…"}
          </button>
        </div>
        {ov ? <Prs f={f} chats={chats} ov={ov} reload={() => void refresh()} /> : <p className="muted small">{loading ? "Looking at its PRs…" : "Its PRs could not be read."}</p>}
        {f.offstageMuted ? (
          <p className="muted small">Muted in Offstage: its chats and wishes are not shown here. Unmute to see them again.</p>
        ) : (
          <>
            {wishes.map((r) => (
              <WishLine key={r.key} r={r} short />
            ))}
            <h2 className="ph-section">Chats</h2>
            {chats.length ? chats.map((c) => <ChatLine key={c.id} c={c} />) : <p className="muted small">No chats.</p>}
          </>
        )}
      </main>
    </>
  );
}
