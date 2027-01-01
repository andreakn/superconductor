// The left pane's rows: a feature (Music, Wishes) and a standalone chat (Chats), with their right-click menu.
import { memo, useState } from "react";
import { AutopilotWaiting } from "./AutopilotWaiting.tsx";
import { featureLine, WaitingLine } from "./attentionUi.tsx";
import type { Chat } from "../../shared/chat.ts";
import { copilotPending, type Feature, type FeatureOverview, type VisitRelease, type RepoOverview, type RunSummary, FEATURE_SIZES, sizeGlyph, featureTheme, sizeOf, type Hall, type HallsView, type WishRun } from "../../shared/types.ts";
import { type Activity, activityOf, attentionOf, chatLine, readChat, useActivitySelect } from "./activity.ts";
import { appState, deepEqual, sameItems, shallowEqual, useAppState } from "./store.ts";
import { MORNING_HOUR, snoozedNow, snoozeLabel, type SnoozeFor } from "../../shared/snooze.ts";
import { dispatch } from "./commands.ts";
import { type MenuAt, type MenuItem, MenuPopup } from "./Menu.tsx";
import { allMerged, useOverview } from "./Overview.tsx";
import { askChoice, askText } from "./Dialog.tsx";
import { NoteToSelf } from "./NoteToSelf.tsx";
import { PausedLine } from "./Pause.tsx";
import { FeaturePlate, PicturePicker } from "./Picture.tsx";
import { liveState, shippedAll } from "./stationState.ts";
import { HUMAN_GLYPH, humanAtGlance, humanDecided, humanSummary } from "../../shared/github.ts";
import { repoLabel, useRepoLabels } from "./labels.ts";
import { AutoStepsMenu } from "./AutoStepsMenu.tsx";
import { prReposOf } from "./featureActions.ts";
import { workingTitle } from "../../shared/working.ts";
import { deployProgress, reachedStages } from "../../shared/stages.ts";
import { autoStepsPassed } from "../../shared/autopilot.ts";
import { nameLabel } from "../../shared/songs.ts";
import { shortSummary } from "../../shared/jirakey.ts";
import { lastMovementReleases, movementName, roman } from "../../shared/movements.ts";

const api = window.superconductor;

/** A sidebar tab's "agents working" mark: a pulsing dot and how many, in the per-row working dot's colour. */
export function WorkingInd(props: { n: number; noun: "feature" | "chat" | "wish" }) {
  const title = workingTitle(props.n, props.noun);
  return (
    <span className="working-ind" title={title} aria-label={title}>
      <span className="working-dot" aria-hidden="true" />
      {props.n}
    </span>
  );
}

/**
 * Renames a feature, wish or chat by hand (a left-pane row's double-click or Rename…). The user's
 * title locks the agents' SetFeatureTitle / SetChatTitle out (titleByUser); an empty one hands it back.
 */
async function renameTitle(f: Feature) {
  const was = f.title ?? "";
  const text = await askText({ title: "Rename", label: "Leave empty to let the agent title it", value: was, placeholder: nameLabel(f.name), ok: "Rename", allowEmpty: true });
  if (text !== null && text.trim() !== was) void api.setFeatureDetails(f.id, { title: text.trim() });
}

/**
 * Right-click → Move to «hall»: after a confirm, the feature or chat moves there with its folder, worktrees and
 * chats (halls:moveFeature). Its agents start fresh sessions there; the transcripts stay. Then an offer to follow it.
 */
async function moveToHall(f: Feature, hall: Hall) {
  const what = f.title || `♪ ${nameLabel(f.name)}`;
  const ok = { id: "ok", label: "OK", primary: true };
  const pick = await askChoice({
    title: `Move to ${hall.name}?`,
    body: `${what} moves to ${hall.name} (${hall.root}): its folder, with its worktrees, documents and chats. Its agents start fresh sessions there; the transcripts stay.`,
    buttons: [
      { id: "cancel", label: "Cancel" },
      { id: "move", label: "Move", primary: true },
    ],
  });
  if (pick?.id !== "move") return;
  const r = await api.moveToHall(f.id, hall.id);
  if (!r.ok) {
    await askChoice({ title: "Could not move", body: r.error, buttons: [ok] });
    return;
  }
  dispatch(`moved:${f.id}`);
  const next = await askChoice({
    title: `Moved to ${hall.name}`,
    body: `${what} is in ${hall.name} now.`,
    buttons: [
      { id: "stay", label: "Stay here" },
      { id: "switch", label: `Switch to ${hall.name}`, primary: true },
    ],
  });
  if (next?.id !== "switch") return;
  const s = await api.switchHall(hall.id);
  if (!s.ok) await askChoice({ title: "Could not switch", body: s.error, buttons: [ok] });
}

/** Snoozes a feature or standalone chat, or wakes it (null). */
async function snooze(f: Feature, kind: SnoozeFor | null): Promise<void> {
  const r = await api.snoozeFeature(f.id, kind);
  if (!r.ok) await askChoice({ title: "Could not snooze it", body: r.error, buttons: [{ id: "ok", label: "OK", primary: true }] });
}
/** Mark done: every chat of it counts as read (out of the 🔔, the badge and the Stream Deck's count). */
function markDone(f: Feature): void {
  for (const c of appState().chats) if (c.featureId === f.id) readChat(c.id);
}

/**
 * A left-pane row's gestures: double-click renames; right-click opens Rename…, Picture…, Update blurb, Note to self… and, when
 * there are other halls, Move to «hall» for each of them (the halls are read as the menu opens). None for archived features.
 * `updating`: Update blurb is asking the agent.
 */
function useRowMenu(f: Feature) {
  const [menu, setMenu] = useState<{ at: MenuAt; halls: HallsView | null } | null>(null);
  const [updating, setUpdating] = useState(false);
  // Note to self…: the dialog, with the name of the hall the feature is in (the shown one: the sidebar lists only its features).
  const [noting, setNoting] = useState<{ hallName?: string } | null>(null);
  const [picking, setPicking] = useState(false);
  if (f.archived) return { handlers: {}, popup: null, updating: false };
  const view = menu?.halls;
  const others = view ? view.halls.filter((h) => h.id !== view.active) : [];
  const updateBlurb = async () => {
    setUpdating(true);
    const r = await api.updateBlurb(f.id).finally(() => setUpdating(false));
    if (!r.ok) await askChoice({ title: "Could not update the blurb", body: r.error, buttons: [{ id: "ok", label: "OK", primary: true }] });
  };
  const items: MenuItem[] = [
    { label: "Rename…", onClick: () => void renameTitle(f) },
    { label: "Picture…", title: "The picture and tint you recognise it by", onClick: () => setPicking(true) },
    {
      label: "Update blurb",
      title: "Ask the agent for a fresh short title, and a picture, from every prompt given in it (replaces a title you typed)",
      onClick: () => void (!updating && updateBlurb()),
    },
    "separator",
    ...(snoozedNow(f.snooze, Date.now())
      ? [{ label: `Wake up (snoozed ${snoozeLabel(f.snooze!, new Date())})`, title: "It calls for you again: sounds, notifications, the 🔔", onClick: () => void snooze(f, null) }]
      : [
          { label: "Snooze 1 hour", title: "No sounds, notifications or 🔔 for it for an hour, or until it asks something", onClick: () => void snooze(f, "hour") },
          { label: `Snooze until tomorrow ${String(MORNING_HOUR).padStart(2, "0")}:00`, title: "Until tomorrow morning, or until it asks something", onClick: () => void snooze(f, "tomorrow") },
          { label: "Snooze until it changes", title: "Until its next answer or question", onClick: () => void snooze(f, "change") },
        ]),
    { label: "Mark done", title: "Its finished chats count as read: out of the 🔔 and the badge", onClick: () => markDone(f) },
    "separator",
    {
      label: "Note to self…",
      title: "Append a dated note to this feature's, a repo's or the hall's note to self (in the scratchpad)",
      onClick: () => setNoting({ hallName: view?.halls.find((h) => h.id === view.active)?.name }),
    },
    ...(others.length ? ["separator" as const, ...others.map((h) => ({ label: `Move to ${h.name}`, title: h.root, onClick: () => void moveToHall(f, h) }))] : []),
  ];
  return {
    handlers: {
      onDoubleClick: () => void renameTitle(f),
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        const at = { x: e.clientX, y: e.clientY };
        // The halls first (a local call, quick), so the menu opens complete.
        api.listHalls().then(
          (halls) => setMenu({ at, halls }),
          () => setMenu({ at, halls: null }),
        );
      },
    },
    popup: (
      <>
        {menu && <MenuPopup at={menu.at} items={items} onClose={() => setMenu(null)} />}
        {noting && <NoteToSelf f={f} hallName={noting.hallName} onClose={() => setNoting(null)} />}
        {picking && <PicturePicker f={f} onClose={() => setPicking(false)} />}
      </>
    ),
    updating,
  };
}

/** 💤 on a snoozed row (shared/snooze.ts), with until when. */
function SnoozeMark({ f }: { f: Feature }) {
  if (!snoozedNow(f.snooze, Date.now())) return null;
  return (
    <span className="snooze-ind" title={`Snoozed ${snoozeLabel(f.snooze!, new Date())}: no sounds or notifications, not in the 🔔, until then or until it asks something (right-click: Wake up)`}>
      💤
    </span>
  );
}

/** A standalone chat in the left pane's Chats tab: what it is about (or its song), and its song. */
function ChatRow(props: { f: Feature; activity?: Activity; chats?: Chat[]; wants?: number; active: boolean; onClick: () => void; onClose: () => void }) {
  const { f, activity: a } = props;
  const [cls, title] = a?.waiting ? ["act-waiting", "Needs you"] : a?.running ? ["act-running", "Working"] : a?.unread ? ["act-unread", "Done"] : ["setup-ok", "Idle"];
  const menu = useRowMenu(f);
  const line = props.chats ? featureLine(f, props.chats, undefined) : undefined;
  return (
    <div className="ws-row-wrap">
      {menu.popup}
      <button
        className={`ws-row${props.active ? " active" : ""}${featureTheme(f) && ` ${featureTheme(f)}`}`}
        onClick={props.onClick}
        {...menu.handlers}
        title={`♪ ${nameLabel(f.name)}\n${f.folder}\nDouble-click to rename`}
      >
        <span className="ws-plate">
          <FeaturePlate f={f} />
          <span className={`dot ${cls}`} title={title} />
        </span>
        <span className="ws-name">
          {f.title ? <span className="ws-title">{f.title}</span> : <span className="ws-title untitled">{nameLabel(f.name)}</span>}
          {(props.wants ?? 0) > 0 && <span className={`wants-ind${a?.waiting ? " needs" : ""}`}>{props.wants}</span>}
          <SnoozeMark f={f} />
        </span>
        {line && <WaitingLine line={line} />}
        <PausedLine id={f.id} />
        {/* The song is only the chat's name: on hover (the row's tooltip), not in the row. */}
        <span className="ws-branch">{menu.updating ? <span className="ws-updating">updating blurb…</span> : new Date(f.createdAt).toLocaleDateString()}</span>
      </button>
      <button
        className="row-close"
        title="Archive or delete this chat"
        aria-label="Close chat"
        onClick={(e) => {
          e.stopPropagation();
          props.onClose();
        }}
      >
        ×
      </button>
    </div>
  );
}

function FeatureRow(props: { f: Feature; activity?: Activity; chats?: Chat[]; run?: RunSummary; wants?: number; paused?: WishRun; active: boolean; onClick: () => void; inStatusSection?: boolean }) {
  const { f, active, onClick, activity: a } = props;
  const { ov } = useOverview(f.archived ? undefined : f);
  // What it waits for (shared/attention.ts): the one-liner under the heading, the same for every view.
  const line = props.chats ? featureLine(f, props.chats, ov) : undefined;
  const menu = useRowMenu(f);
  const setup = f.repos.some((r) => r.setup === "failed") ? "failed" : f.repos.some((r) => r.setup === "running") ? "running" : "ok";
  // Most urgent first: an agent waiting for you, working; every branch merged; finished unseen; else the setup state.
  const blessing = f.autopilot?.blessing;
  const [cls, title] = a?.waiting
    ? ["act-waiting", "Needs you"]
    : blessing
      ? ["act-waiting", `Needs you: ${blessing === 1 ? "a comment" : `${blessing} comments`} by others to bless (autopilot waits for it)`]
      : a?.running
      ? ["act-running", "Working"]
      : allMerged(ov)
        ? ["merged", "Every branch is merged: ready to archive"]
        : ov && liveState(f, ov) === "busy"
          ? ["busy", "GitHub checks are running"]
        : a?.unread
          ? ["act-unread", "Done"]
          : [`setup-${setup}`, `Setup: ${setup}`];
  const repos = f.repos.map((r) => repoLabel(r.name)).join(" · ");
  // The song is only the feature's name, not what it is about: shown on hover, not in the row.
  const tip = [
    f.jiraTask && `${f.jiraTask.key}${f.jiraTask.summary ? `: ${f.jiraTask.summary}` : ""}`,
    f.title && !f.jiraTask && f.title,
    `♪ ${nameLabel(f.name)}`,
    repos,
    f.status === "waiting" && f.waitingFor && `Waiting for deploy: ${f.waitingFor}`,
    !f.archived && "Double-click to rename",
  ].filter(Boolean).join("\n");
  return (
    <>
    {menu.popup}
    <button
      className={`ws-row${active ? " active" : ""}${f.archived ? " is-archived" : ""}${featureTheme(f) && ` ${featureTheme(f)}`}`}
      onClick={onClick}
      {...menu.handlers}
      title={tip}
    >
      <span className="ws-plate">
        <FeaturePlate f={f} />
        <span className={`dot ${cls}`} title={title} />
      </span>
      <span className="ws-name">
        {/* What it is about is the heading: the Jira task, else the title (agents keep it short); the song only without one. */}
        {f.jiraTask ? (
          <span className="ws-task">
            <span className="ws-key">{f.jiraTask.key}</span>
            {f.jiraTask.summary && <span className="ws-summary">{shortSummary(f.jiraTask.summary, f.jiraTask.key)}</span>}
          </span>
        ) : f.title ? (
          <span className="ws-title">{f.title}</span>
        ) : (
          <span className="ws-title untitled">{nameLabel(f.name)}</span>
        )}
        {f.autopilot && (
          <AutoStepsMenu
            featureId={f.id}
            autoSteps={f.autoSteps}
            passed={autoStepsPassed(prReposOf(f, ov), f)}
            taken={f.autoTaken}
            glyph={f.autopilot.goal === "review" ? "🥊" : "✈️"}
            className={f.autopilot.goal === "review" ? "fight-mini" : "autopilot-mini"}
            title={
              f.autopilot.goal === "review"
                ? `Fighting Copilot and CI${f.autopilot.waitingFor ? `: waiting for ${f.autopilot.waitingFor}` : ""}`
                : `On autopilot${f.autopilot.waitingFor ? `: waiting for ${f.autopilot.waitingFor}` : ""}`
            }
          />
        )}
        {f.autopilot && <AutopilotWaiting a={f.autopilot} compact />}
        {sizeOf(f) !== "piece" &&
          (f.wish && sizeGlyph(f) === "🧞" ? (
            <AutoStepsMenu
              featureId={f.id}
              autoSteps={f.autoSteps}
              passed={autoStepsPassed(prReposOf(f, ov), f)}
              wish
              glyph="🧞"
              className={`size-mini size-${sizeOf(f)}`}
              title="A wish, worked unsupervised"
            />
          ) : (
            <span className={`size-mini size-${sizeOf(f)}`} title={f.wish && sizeOf(f) === "sketch" ? "A wish, worked unsupervised" : FEATURE_SIZES.find((s) => s.value === sizeOf(f))?.hint}>
              {sizeGlyph(f)}
            </span>
          ))}
        {!props.inStatusSection && f.status && f.status !== "active" && <span className={`status-mini st-${f.status}`}>{statusLabel(f.status)}</span>}
        {props.paused && (
          <span className="wish-paused" title={`The wish waits for you${props.paused.askingChatId ? ": a click opens the chat that asks" : ""} (🔁 lists it, with Carry on)`}>
            ⏸
          </span>
        )}
        <SnoozeMark f={f} />
        {(props.wants ?? 0) > 0 && (
          <span className={`wants-ind${a?.waiting ? " needs" : ""}`} title={`${props.wants} chat${props.wants === 1 ? "" : "s"} ${a?.waiting ? "need you or finished" : "finished while you were away"} (the 🔔 lists them)`}>
            {props.wants}
          </span>
        )}
        {props.run && props.run.running > 0 && (
          <span
            className={`run-ind${props.run.running >= props.run.total ? " full" : ""}`}
            title={`Running ${props.run.running} of ${props.run.total} programs (they hold their ports):\n${props.run.programs.join("\n")}`}
          >
            ▶ {props.run.running}/{props.run.total}
          </span>
        )}
        {(() => {
          // Copilot asked to review an open PR, and not done yet.
          const reviewing = (ov?.repos ?? []).filter((r) => r.pr && (r.pr.state === "OPEN" || r.pr.state === "DRAFT") && copilotPending(r.pr));
          return reviewing.length > 0 ? (
            <span className="copilot-ind" title={`Copilot is reviewing ${reviewing.map((r) => `${repoLabel(r.name)} #${r.pr!.number}`).join(", ")}`}>
              🤖💭
            </span>
          ) : null;
        })()}
        {(() => {
          // A person is asked to review an open PR, or has reviewed one: 👤 and each state's glyph, most urgent first.
          const involved = humanAtGlance(ov?.repos ?? []);
          if (!involved.length) return null;
          const glyphs = [...new Set(involved.map((x) => HUMAN_GLYPH[x.human.state]))].join("");
          const stale = involved.some((x) => humanDecided(x.human) && !x.human.current);
          return (
            <span className={`human-ind v-${involved[0].human.state}`} title={involved.map((x) => `${repoLabel(x.repo)} #${x.number}: ${humanSummary(x.human)}`).join("\n")}>
              👤{glyphs}
              {stale ? "↻" : ""}
            </span>
          );
        })()}
        {ov && ov.todosOpen > 0 && (
          <span className="todo-ind" title={`${ov.todosOpen} step${ov.todosOpen === 1 ? "" : "s"} waiting for you (the To do tab)`}>
            ☐ {ov.todosOpen}
          </span>
        )}
      </span>
      {line && <WaitingLine line={line} />}
        <PausedLine id={f.id} />
      <span className="ws-branch">
        {menu.updating ? <span className="ws-updating">updating blurb…</span> : f.jiraTask && f.title && f.title !== f.jiraTask.summary ? f.title : repos || "no repos"}
      </span>
      {/* Each repo in one movement only: the last one it matters to (shared/movements.ts). */}
      {lastMovementReleases(f.platforms ?? [], ov?.repos ?? [])
        .map(({ platform: p, releases }) => ({ p, repos: platformRepos(releases) }))
        .filter(({ repos }) => repos.length && !shippedAll(repos) && reachedStages(deployProgress(repos)).length)
        .map(({ p, repos }) => (
          <span key={p.n} className="platform-bars" title={`${movementName(p.n, p.goal)}, still on its way`}>
            <span className="platform-bars-label">{roman(p.n)}</span>
            <DeployBars repos={repos} />
          </span>
        ))}
      {ov && sizeOf(f) !== "sketch" && <DeployBars repos={ov.repos.filter((r) => r.pr && r.pr.state !== "CLOSED")} />}
    </button>
    </>
  );
}

/** A feature's status as shown: plain words, and a fermata for a paused one (held, to go on later). */
export const statusLabel = (s: Feature["status"]) => (s === "paused" ? "𝄐 paused" : s === "waiting" ? "waiting for deploy" : (s ?? "active"));

/** An earlier platform's merged repos, as overview repos for the deploy bars. */
const platformRepos = (releases: VisitRelease[]): RepoOverview[] =>
  releases.map((r) => ({ name: r.repo, branch: "", pr: { state: "MERGED" } as RepoOverview["pr"], stages: r.stages, release: r.release, ...(r.running ? { running: r.running } : {}), ...(r.components ? { components: r.components } : {}) }));

/**
 * How deployed a feature is: per environment (release stage), a segment per
 * repo with tag rules, filled once that repo is tagged for it. Shown once a
 * tracked repo has a PR.
 */
function DeployBars({ repos }: { repos: RepoOverview[] }) {
  if (!repos.some((r) => (r.stages?.length || r.running) && r.pr)) return null;
  // Only the stages someone has reached (or a deploy to them has started); none: no bars.
  const progress = reachedStages(deployProgress(repos));
  if (!progress.length) return null;
  const state = (r: { tagged: boolean; running?: boolean; uncertain?: boolean }) =>
    r.uncertain ? "? unconfirmed" : r.running === true ? "✓ running" : r.running === false ? (r.tagged ? "… tagged, not running yet" : "– not running") : r.tagged ? "✓ tagged" : "–";
  return (
    <span className="deploy-bars">
      {progress.map((p) => (
        <span
          key={p.stage}
          className={`deploy-bar stage-${p.index}${p.done === p.total ? " complete" : ""}`}
          title={`${p.stage}: ${p.done} of ${p.total} repos there${p.pending ? ` (${p.pending} tagged, not running yet)` : ""}\n${p.repos.map((r) => `${state(r)} ${repoLabel(r.name)}`).join("\n")}`}
        >
          <span className="deploy-name">{p.stage}</span>
          <span className="deploy-segments">
            {p.repos.map((r) => (
              <span key={r.name} className={r.done ? "seg done" : r.uncertain ? "seg uncertain" : r.tagged ? "seg pending" : "seg"} />
            ))}
          </span>
          {p.total > 1 && (
            <span className="deploy-count">
              {p.done}/{p.total}
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

/**
 * A feature's chats as its row shows them: the activity of all of them, how many want the user, and each one's line.
 * The row renders again when one of these changes, not at every change of any chat's activity.
 */
function useRowSlices(id: string) {
  const chats = useAppState((s) => s.chats.filter((c) => c.featureId === id), sameItems);
  const activity = useActivitySelect(() => activityOf(chats.map((c) => c.id)), shallowEqual);
  const wants = useActivitySelect(() => chats.filter((c) => attentionOf(c.id)).length);
  useActivitySelect(() => chats.map((c) => chatLine(c.id)), deepEqual);
  return { chats, activity, wants };
}

/**
 * A feature's row in Music or Wishes, by its id: it reads its feature and chats from the store (store.ts), so a
 * state push that leaves them as they were does not render it again. `showPaused`: a wish paused for the user is marked.
 */
export const FeatureRowOf = memo(function FeatureRowOf(props: { id: string; run?: RunSummary; showPaused?: boolean; active: boolean; onOpen: (f: Feature) => void; inStatusSection?: boolean }) {
  useRepoLabels(); // its repos' friendly names: a rename in Configure renders it again
  const f = useAppState((s) => s.features.find((x) => x.id === props.id));
  const { chats, activity, wants } = useRowSlices(props.id);
  const paused = useAppState((s) => (props.showPaused ? s.wishRuns?.find((r) => r.featureId === props.id && r.stage === "needs-human" && !r.handedOff) : undefined));
  if (!f) return null;
  return <FeatureRow f={f} activity={activity} chats={chats} run={props.run} wants={wants} paused={paused} active={props.active} onClick={() => props.onOpen(f)} inStatusSection={props.inStatusSection} />;
});

/** A standalone chat's row in Chats, by its id (as FeatureRowOf). */
export const ChatRowOf = memo(function ChatRowOf(props: { id: string; active: boolean; onOpen: (f: Feature) => void; onClose: (f: Feature) => void }) {
  useRepoLabels();
  const f = useAppState((s) => s.features.find((x) => x.id === props.id));
  const { chats, activity, wants } = useRowSlices(props.id);
  if (!f) return null;
  return <ChatRow f={f} activity={activity} chats={chats} wants={wants} active={props.active} onClick={() => props.onOpen(f)} onClose={() => props.onClose(f)} />;
});
