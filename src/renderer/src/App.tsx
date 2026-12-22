import { useEffect, useMemo, useRef, useState } from "react";
import { QuotaResumesChip } from "./Quota.tsx";
import { StackedTabs } from "./StackedTabs.tsx";
import { ArchiveIcon, CodaIcon, HandIcon, PlaneIcon, PullRequestIcon } from "./Icons.tsx";
import { AutopilotHolds } from "./AutopilotHolds.tsx";
import { AutopilotWaiting, autopilotWaitingTitle } from "./AutopilotWaiting.tsx";
import { WishlistView } from "./Wishlist.tsx";
import { usageText } from "../../shared/linernotes.ts";
import { PlanningScreen } from "./Planning.tsx";
import { CodaScreen, useCoda } from "./Coda.tsx";
import { TuningScreen, urgentCount, useTuning } from "./Tuning.tsx";
import { auditionCount, AuditionsScreen, useAuditions } from "./Auditions.tsx";
import { AgentsScreen, useAgentsOverview } from "./AgentsOverview.tsx";
import { isHeavy } from "../../shared/agentsview.ts";
import { TodoListScreen, useTodoList } from "./TodoList.tsx";
import { localDay, markBecame, type TodoNode } from "../../shared/todolist.ts";
import { AddWish } from "./AddWish.tsx";
import { afterWish, type FailedWish, wishClosed, wishFailed, type WishForm } from "../../shared/wishsubmit.ts";
import { RemoteIndicator } from "./Remote.tsx";
import { HallSwitcher } from "./Halls.tsx";
import { RadioSwitcher } from "./Radio.tsx";
import { instanceSwitched, useInstanceEpoch } from "./instance.ts";
import { updateBlockedHint, updateCount, updateHintMode } from "../../shared/update.ts";
import { runOfWish, TALLY_BUCKETS, tallyText, type WishTally, wishTally } from "../../shared/wishes.ts";
import { anyAutoHandled, type Pane, paneOf } from "../../shared/panes.ts";
import { attentionTitle, nextUnreadKey, waitingText } from "../../shared/attention.ts";
import { featureLine, Inbox, WaitingLine } from "./attentionUi.tsx";
import { UnsupervisedIndicator } from "./Unsupervised.tsx";
import { agentNameNow } from "./agents.ts";
import type { Chat } from "../../shared/chat.ts";
import type { DiffComment } from "../../shared/diff.ts";
import {
  type ArchivedFeature,
  type ConfigInfo,
  copilotPending,
  type Feature,
  type FeatureOverview,
  type FeatureRepo,
  type VisitRelease,
  type RepoOverview,
  type RepoEntry,
  DEFAULT_REVISIONS,
  type RunSummary,
  type UpdateInfo,
  type UpdateRun,
  FEATURE_SIZES,
  FEATURE_STATUSES,
  isChat,
  type FeatureSize,
  sizeGlyph,
  featureTheme,
  sizeOf,
  type FeatureJira,
  type Hall,
  type HallsView,
  type JiraAlignment,
  type LogEntry,
  type Result,
  type RetireMode,
  type State,
  type StationVisit,
  type Terminal,
  type Wish,
  type WishRun,
} from "../../shared/types.ts";
import { type Activity, activityOf, attentionOf, chatLine, nextUnreadEntry, onActivityNotice, readChat, useActivityVersion } from "./activity.ts";
import { ChangesView, useFeatureChanges } from "./Changes.tsx";
import { CommitsView } from "./Commits.tsx";
import { activeChat, ChatArea, rememberChat } from "./Chat.tsx";
import { dispatch, useCommand } from "./commands.ts";
import { OverlapChips } from "./Overlaps.tsx";
import { Configure } from "./Configure.tsx";
import { JiraChip, RepoRow } from "./GitHub.tsx";
import { ActivityView } from "./Activity.tsx";
import { WinSelectPopup } from "./WinSelect.tsx";
import { type MenuAt, MenuButton, type MenuItem, MenuPopup, OpenAppButton } from "./Menu.tsx";
import { allMerged, Board, HealthDot, JiraStatusChip, PrTiles, useOverview } from "./Overview.tsx";
import { askChoice, askConfirm, askText, DialogHost, tell } from "./Dialog.tsx";
import { NoteToSelf } from "./NoteToSelf.tsx";
import { NewFeature } from "./NewFeature.tsx";
import type { Prefill } from "../../shared/prefill.ts";
import { PlanView, StatusChip, useDocs } from "./Plan.tsx";
import { notificationsOn, restoreOwnLook, showLook } from "./prefs.ts";
import { FilesView } from "./Files.tsx";
import { liveState, shippedAll, TimelineView } from "./Timeline.tsx";
import { UsageView } from "./Usage.tsx";
import { PlaybillView } from "./Playbill.tsx";
import { BackForward } from "./BackForward.tsx";
import { BrandIcons } from "./BrandIcons.tsx";
import { ArchivedView } from "./Archived.tsx";
import { jiraBeforePrs, taskKeyFor } from "./jiraCheck.ts";
import { alignmentLines, JiraTab } from "./JiraTab.tsx";
import { allCanCreatePr, allCanMerge, createPrsMessage, type FeatureRepoPr, fixCiMessage, HUMAN_GLYPH, humanAtGlance, humanDecided, humanSummary, type MergeMethod, pickMergeMethod, prsToCreate } from "../../shared/github.ts";
import { TodoView } from "./Todos.tsx";
import { places, useCanGo, useHistoryInput, useReportPlace, useRestorePlace } from "./viewHistory.ts";
import { repoLabel, setRepoLabels } from "./labels.ts";
import { notifySound } from "./sounds.ts";
import { RetireDialog } from "./Retire.tsx";
import { hide, retireReport, unhide, withoutHidden } from "./hiding.ts";
import { canQuickDrop } from "./quickDrop.ts";
import { setAppState, useAppState, useRawState } from "./store.ts";
import { expireFailure } from "./failureBanner.ts";
import { AutoStepsMenu } from "./AutoStepsMenu.tsx";
import { featureOrder, normalize, placeInFolder } from "../../shared/sidebar.ts";
import { WORKING_CONCEPTS, type WorkingChat, workingCount, workingTitle } from "../../shared/working.ts";
import { deployProgress, reachedStages, repoDeploy, stageEmoji, stageReached } from "../../shared/stages.ts";
import { filterRepos, isRepoFilter, REPO_FILTERS, type RepoFilter } from "../../shared/repofilter.ts";
import { FeatureTree, type SidebarGroup } from "./Sidebar.tsx";
import { overviewOf } from "./overviewCache.ts";
import { LocalFilesOffer } from "./LocalFiles.tsx";
import { RunView, useRunOverview } from "./Run.tsx";
import { PagePreview } from "./PagePreview.tsx";
import { previewUrlOf } from "../../shared/pageurls.ts";
import { TerminalPanel, useTerminalDrawer, useTerminals } from "./Terminals.tsx";
import { lineConfig, linesOf, reposFor } from "../../shared/lines.ts";
import { autopilotStage, autoStepsPassed, featureAutopilotAllowed } from "../../shared/autopilot.ts";
import { nameLabel } from "../../shared/songs.ts";
import { shortSummary } from "../../shared/jirakey.ts";
import { NextPlatformDialog, PlatformStrip } from "./Platforms.tsx";
import { ForkDialog, hasTurns } from "./Turns.tsx";
import { AddRepoDialog } from "./RepoPicker.tsx";
import { ArtifactsView, AttachmentsView, useArtifacts, useAttachments } from "./Artifacts.tsx";
import { LessonsView } from "./Lessons.tsx";
import { LinkedFeatures } from "./Links.tsx";
import { RepertoireView } from "./Repertoire.tsx";
import { LinerNotesView } from "./LinerNotes.tsx";
import { ProfileChip } from "./Profiles.tsx";
import { DEFAULT_PROFILES } from "../../shared/chat.ts";
import { SongName } from "./SongName.tsx";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { NowPlaying } from "./NowPlaying.tsx";
import { lastMovementReleases, movementName, roman } from "../../shared/movements.ts";
import { checkAgainMessage, defaultRepoChat, repoChatTabs } from "../../shared/repochat.ts";

const api = window.superconductor;
/**
 * In a browser: Offstage's desktop layout on a tablet (webapi.ts). Like a peer shown over the radio, the machine
 * is elsewhere: its terminals, halls, radio and remote access stay there.
 */
const inBrowser = Boolean(api.browser);

type Screen = "feature" | "configure" | "board" | "playbill" | "timeline" | "archived" | "repertoire" | "linernotes" | "wishlist" | "planning" | "coda" | "tuning" | "auditions" | "todolist" | "agents" | "usage";

export function App() {
  const terminals = useTerminals();
  const runSummary = useRunSummary(terminals);
  // The instance's state lives in the store (store.ts): pushes and fetches go there, the window reads it from there.
  const rawState = useRawState((s) => s);
  const setState = setAppState;
  // Coda runs work in the background: their hosts and chats are never listed (the Coda view shows the runs).
  const state = useAppState((s) => s);
  const codaRunsKey = rawState.features
    .filter((f) => f.codaFor)
    .map((f) => f.id)
    .join(",");
  // Bumped once the window shows another instance (a radio peer, or this one again): what was loaded once loads again.
  const epoch = useInstanceEpoch();
  const coda = useCoda(codaRunsKey);
  // The agents at work in every hall (the Agents icon's count, and its screen).
  const agentRows = useAgentsOverview();
  const heavyAgents = (agentRows ?? []).filter(isHeavy).length;
  const [config, setConfig] = useState<ConfigInfo | null>(null);
  const [screen, setScreen] = useState<Screen>("feature");
  const screenRef = useRef(screen);
  screenRef.current = screen;
  // Ended features moved out of the state file (state-archive.json): the timeline still draws them. Read only while
  // the Timeline is on screen, and again when a feature ends (the visits' count) or another hall (its first visit
  // differs) or instance is shown. Not keyed on the state object itself: every state:changed is a fresh copy.
  const [archivedVisits, setArchivedVisits] = useState<StationVisit[]>([]);
  const onTimeline = screen === "timeline";
  const visitsKey = `${rawState.visits.length}:${rawState.visits[0]?.featureId ?? ""}`;
  useEffect(() => {
    if (!onTimeline) return;
    let live = true;
    api
      .archivedVisits()
      .then((v) => live && setArchivedVisits(v))
      // A radio peer from before the archive does not know the call: it has none.
      .catch(() => live && setArchivedVisits([]));
    return () => {
      live = false;
    };
  }, [onTimeline, visitsKey, epoch]);
  const timelineVisits = useMemo(() => {
    const live = new Set(state.visits.map((v) => v.featureId));
    return [...archivedVisits.filter((v) => !live.has(v.featureId)), ...state.visits];
  }, [archivedVisits, state.visits]);
  /** Jira issues newly assigned while Planning was not open (its icon's count); `planningFresh`: those marked there. */
  const [planningNew, setPlanningNew] = useState<string[]>([]);
  const [planningFresh, setPlanningFresh] = useState<string[]>([]);
  useEffect(() => {
    if (screen !== "planning" || !planningNew.length) return;
    setPlanningFresh(planningNew);
    setPlanningNew([]);
  }, [screen, planningNew]);
  const [creating, setCreating] = useState(false);
  /** A Planning issue the Make music dialog was opened on (null: opened plainly, with its saved draft). */
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  /** The sidebar folder Make music was opened on (its folder menu's Make music here); null: the top level. */
  const [creatingIn, setCreatingIn] = useState<string | null>(null);
  /** The Add-a-wish dialog is open; `wishesAdded` counts the wishes added, so the Wishlist reloads. */
  const [wishing, setWishing] = useState(false);
  const wishingRef = useRef(false);
  wishingRef.current = wishing;
  const [wishesAdded, setWishesAdded] = useState(0);
  /** The personal Todo list, and the item being turned into a wish or music (checked off once that is done). */
  const todo = useTodoList();
  const [wishFrom, setWishFrom] = useState<TodoNode | null>(null);
  /** A wish that failed in the background, shown again in the dialog (null: a fresh dialog); `wishKey` remounts it. */
  const [wishAgain, setWishAgain] = useState<FailedWish<TodoNode> | null>(null);
  const [wishKey, setWishKey] = useState(0);
  /** Failed wishes waiting for the open dialog to close. */
  const wishQueue = useRef<FailedWish<TodoNode>[]>([]);
  const [musicFrom, setMusicFrom] = useState<string | null>(null);
  /** The sidebar's count of open wishes per bucket; null before the first load, or when it fails. */
  const [tally, setTally] = useState<WishTally | null>(null);
  const [selected, setSelectedRaw] = useState<string | null>(() => localStorage.getItem("superconductor-selected"));
  /** The instance the window shows: a peer on the radio station (null: this one). Its calls, state and events go there. */
  const [peerId, setPeerId] = useState<string | null>(null);
  /** The instance being switched to (undefined: none): the window keeps showing the one it shows until the switch is done,
   *  then shows the new one's state, name and everything else at once, never half of each. */
  const [switchingTo, setSwitchingTo] = useState<string | null | undefined>(undefined);
  const switchingRef = useRef(switchingTo);
  switchingRef.current = switchingTo;
  /** The window wears the peer's look while it shows the peer (nothing saved); this machine's own look otherwise or when the peer does not tell. */
  const followPeerLook = async (id: string | null) => {
    const look = id ? await api.radioPeerLook().catch(() => null) : null;
    if (look) showLook(look.scheme, look.theme);
    else restoreOwnLook();
  };
  const showInstance = (id: string | null) => {
    if (switchingRef.current !== undefined) return;
    setSwitchingTo(id);
    switchingRef.current = id;
    api.radioSelect(id).then(
      async () => {
        const s = await api.getState().catch(() => null);
        setSwitchingTo(undefined);
        switchingRef.current = undefined;
        setPeerId(id);
        if (s) setState(s);
        instanceSwitched();
        void loadConfig();
        void followPeerLook(id);
      },
      (e: Error) => {
        setSwitchingTo(undefined);
        switchingRef.current = undefined;
        // Electron prefixes errors from the main process ("Error invoking remote method '…': Error: "): drop it.
        setError(e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ""));
      },
    );
  };
  /** The left pane's tab: features, standalone chats, or (when some orchestra works its wishlist unsupervised) wishes. */
  const [pane, setPaneRaw] = useState<Pane>(() => {
    const p = localStorage.getItem("superconductor-pane");
    return p === "chats" || p === "wishes" ? p : "features";
  });
  const setPane = (p: Pane) => {
    setPaneRaw(p);
    localStorage.setItem("superconductor-pane", p);
  };
  /** The Wishes tab is shown: some repo's wishes are worked unsupervised. A ref too, for callbacks made earlier. */
  const wishesTab = anyAutoHandled(config?.config.repos ?? [], config?.config.lines);
  const wishesTabRef = useRef(wishesTab);
  wishesTabRef.current = wishesTab;
  /** The tab shown: a remembered Wishes tab falls back to Music while it is not there. */
  const shownPane: Pane = pane === "wishes" && !wishesTab ? "features" : pane;
  const select = (id: string) => {
    setSelectedRaw(id);
    localStorage.setItem("superconductor-selected", id);
    setScreen("feature");
    // Opening a chat or a feature (from the bell, a notification, the board…) shows its tab in the left pane.
    const f = stateRef.current.features.find((x) => x.id === id);
    if (f) setPane(paneOf(f, wishesTabRef.current));
  };
  /** Opens a chat wherever it is: its feature, its repo's tab (or the feature's), its chat tab. */
  const openChatAnywhere = (featureId: string, chatId: string) => {
    select(featureId);
    setTimeout(() => dispatch(`openChat:${chatId}`), 50);
  };
  /**
   * "Next unread" (the inbox): the most urgent unread attention event's chat, opened as the bell opens one (so Back
   * returns to where the user was). Says so when nothing is unread.
   */
  const openNextUnread = () => {
    const live = new Set(stateRef.current.chats.filter((c) => stateRef.current.features.some((f) => f.id === c.featureId && !f.archived)).map((c) => c.id));
    const e = nextUnreadEntry((id) => live.has(id));
    const c = e && stateRef.current.chats.find((x) => x.id === e.chatId);
    if (!c) {
      setNotice("Nothing unread.");
      setTimeout(() => setNotice((n) => (n === "Nothing unread." ? null : n)), 4_000);
      return;
    }
    readChat(c.id);
    openChatAnywhere(c.featureId, c.id);
  };
  /** The wish run of a feature, while it is paused for the user here. */
  const pausedWish = (featureId: string) => state.wishRuns?.find((r) => r.featureId === featureId && r.stage === "needs-human" && !r.handedOff);
  /** A feature picked in the left pane: its central chat (the conductor), whatever repo or tab was open in it before. */
  const openMainChat = (f: Feature) => {
    const chats = stateRef.current.chats.filter((c) => c.featureId === f.id);
    const main = chats.find((c) => !c.repo) ?? chats[0];
    // Remembered before it mounts, so it opens there rather than switching after.
    localStorage.setItem(`superconductor-scope-${f.id}`, "feature");
    if (main) rememberChat(f, main.id);
    select(f.id);
    setTimeout(() => dispatch(`mainChat:${f.id}`), 50);
  };
  /** The Music tab's grouping: by status (sections and folders) or by attention (what features want of the user). */
  const [sidebarGroup, setSidebarGroup] = useState<SidebarGroup>(() => (localStorage.getItem("superconductor-sidebar-group") === "attention" ? "attention" : "status"));
  const [busy, setBusy] = useState<string | null>(null);
  // The failure in the red banner: closed with its ×, or gone by itself after five minutes (`expireFailure`). A new object
  // for every failure (`n` is the banner's key), so the same text again starts the five minutes again and never shows half-faded.
  const [failure, setFailure] = useState<{ text: string; n: number } | null>(null);
  const setError = (text: string | null) => setFailure((f) => (text === null ? null : { text, n: (f?.n ?? 0) + 1 }));
  // The failure that is fading out. Kept apart from `failure`, which would start its clock again if it changed.
  const [fadingOf, setFadingOf] = useState<typeof failure>(null);
  useEffect(() => (failure ? expireFailure(() => setFadingOf(failure), () => setFailure(null)) : undefined), [failure]);
  const [notice, setNotice] = useState<string | null>(null);
  const [retiring, setRetiring] = useState<Feature | null>(null);
  // Features being archived or deleted in the background: gone from every list at once, back if it fails.
  const [hiding, setHiding] = useState<ReadonlySet<string>>(new Set());
  // Archived features, read from the archive folders; re-read when a feature ends or is continued.
  const [ended, setEnded] = useState<ArchivedFeature[]>([]);
  const [openEnded, setOpenEnded] = useState<string | null>(null);
  useEffect(() => void api.archivedFeatures().then(setEnded), [state.visits.length, state.features.length, epoch]);
  const showEnded = (folder: string) => {
    setOpenEnded(folder);
    setScreen("archived");
  };
  // The liner notes: which archived features have one (their path in the site), and the note shown.
  const [notesOf, setNotesOf] = useState<Record<string, string>>({});
  const [notesPath, setNotesPath] = useState<string | null>(null);
  const [notesVersion, setNotesVersion] = useState(0);
  useEffect(() => api.onLinerNotes((p) => p === null && setNotesVersion((v) => v + 1)), []);
  useEffect(() => void api.linerNotesOfArchived(ended.map((a) => a.folder)).then(setNotesOf), [ended, notesVersion]);
  const showNotes = (path: string | null) => {
    setNotesPath(path);
    setScreen("linernotes");
  };
  const activityVersion = useActivityVersion();

  const loadConfig = () =>
    api.config().then((c) => {
      setRepoLabels(c.config.repos);
      setConfig(c);
    });
  useEffect(() => {
    void api.getState().then(setState);
    void loadConfig();
    // While switching instance, the new one's state waits for the switch to be done (showInstance sets it with the rest).
    return api.onStateChanged((s) => switchingRef.current === undefined && setState(s));
  }, []);
  // The peer shown was lost: the main process is back on this instance already; so is the window, and it says why.
  useEffect(
    () =>
      api.onRemoteLost((why) => {
        setPeerId(null);
        restoreOwnLook();
        setSwitchingTo(undefined);
        switchingRef.current = undefined;
        instanceSwitched();
        setError(why);
        void api.getState().then(setState);
        void loadConfig();
      }),
    [],
  );

  // A change of look on the peer shown follows (polled: the peer's look rides no event of this window's feed).
  useEffect(() => {
    if (!peerId) return;
    const t = setInterval(() => void followPeerLook(peerId), 15000);
    return () => clearInterval(t);
  }, [peerId]);

  // System notifications while Superconductor is in the background; clicking one opens the chat.
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(
    () =>
      onActivityNotice(({ chatId, kind, what, body }) => {
        const s = stateRef.current;
        const chat = s.chats.find((c) => c.id === chatId);
        const f = chat && s.features.find((x) => x.id === chat.featureId);
        // A wish worked unsupervised finishes a step now and then: that is progress, not a call for you.
        notifySound(kind === "done" && f?.wish ? "progress" : kind);
        if (!notificationsOn() || document.hasFocus()) return;
        if (!chat || !f) return;
        const who = agentNameNow(chat.agent);
        // "Torup · shop: Claude asks", and in the body what it is about, not the chat's first message.
        const where = `${nameLabel(f.name)}${chat.repo ? ` · ${repoLabel(chat.repo)}` : ""}`;
        const happened = { question: `${who} asks`, approval: `${who} needs your approval`, done: `${who} is done`, stopped: `${who} stopped` }[what];
        const n = new Notification(`${where}: ${happened}`, { body, silent: kind === "done" });
        n.onclick = () => {
          api.focusWindow();
          openChatAnywhere(f.id, chat.id);
        };
      }),
    [],
  );

  // A feature reached a release stage (test, prod…): a notification and the "done" sound, even in the foreground.
  useEffect(
    () =>
      api.onReleaseNews((n) => {
        notifySound("done");
        if (!notificationsOn()) return;
        const what = `${nameLabel(n.station)}${n.title ? ` (${n.title})` : ""}`;
        const note = new Notification(`${what}: ${stageReached(n.stage)}`, {
          body: n.running
            ? `It runs in ${n.stage} (${n.repos === 1 ? "its repo" : `all ${n.repos} repos`}).`
            : `${n.repos === 1 ? "Its repo is" : `All ${n.repos} repos are`} tagged for ${n.stage}.`,
          silent: true,
        });
        note.onclick = () => {
          api.focusWindow();
          if (stateRef.current.features.some((f) => f.id === n.featureId)) select(n.featureId);
        };
      }),
    [],
  );

  // A sketch (merged) or a piece (in prod) archived itself: say so, it is gone from the list.
  useEffect(
    () =>
      api.onAutoArchived((n) => {
        if (!notificationsOn()) return;
        const what = `${nameLabel(n.station)}${n.title ? ` (${n.title})` : ""}`;
        const note = new Notification(`${what}: archived`, { body: `The ${n.size} is ${n.reason}, so it archived itself. It is in the repertoire.`, silent: true });
        note.onclick = () => api.focusWindow();
      }),
    [],
  );

  // A Coda run ended with lessons to look at (runs with nothing worth keeping say nothing).
  useEffect(
    () =>
      api.onCodaFinished((n) => {
        if (!notificationsOn()) return;
        const note = new Notification(`${nameLabel(n.station)}${n.title ? ` (${n.title})` : ""}: coda`, {
          body: `${n.proposed} lesson${n.proposed === 1 ? "" : "s"} to learn or forget.`,
          silent: true,
        });
        note.onclick = () => {
          api.focusWindow();
          setScreen("coda");
        };
      }),
    [],
  );

  // Unsupervised work: a wish merged, or one that needs you.
  useEffect(
    () =>
      api.onSupervisorNews((text) => {
        if (!notificationsOn()) return;
        const note = new Notification("Unsupervised", { body: text, silent: !/needs you/.test(text) });
        note.onclick = () => (api.focusWindow(), setScreen("wishlist"));
      }),
    [],
  );

  // Jira issues newly assigned to the user: a notification each (one for many), and a count on Planning's icon.
  useEffect(
    () =>
      api.onPlanningNew(({ issues }) => {
        const keys = issues.map((i) => i.key);
        if (screenRef.current === "planning") setPlanningFresh((f) => [...new Set([...f, ...keys])]);
        else setPlanningNew((n) => [...new Set([...n, ...keys])]);
        if (!notificationsOn()) return;
        const notes =
          issues.length <= 3
            ? issues.map((i) => new Notification(`New task assigned: ${i.key}`, { body: i.line ? `${i.summary}\n${i.line}` : i.summary }))
            : [new Notification(`${issues.length} new tasks assigned`, { body: issues.map((i) => `${i.key} ${i.summary}`).join("\n") })];
        for (const note of notes)
          note.onclick = () => {
            api.focusWindow();
            setScreen("planning");
          };
      }),
    [],
  );

  // Autopilot: a feature landed, or handed control back.
  useEffect(
    () =>
      api.onAutopilotNews((n) => {
        if (!notificationsOn()) return;
        const f = stateRef.current.features.find((x) => x.id === n.featureId);
        const what = f ? `${nameLabel(f.name)}${f.title ? ` (${f.title})` : ""}` : n.fight ? "Fight" : "Autopilot";
        const title = n.fight ? `🥊 ${what}: ${n.landed ? "ready for review" : "Fight needs you"}` : `✈ ${what}: ${n.landed ? "landed" : "needs you"}`;
        const note = new Notification(title, { body: n.text, silent: n.landed });
        note.onclick = () => {
          api.focusWindow();
          if (f) select(f.id);
        };
      }),
    [],
  );

  // A revision started by itself (Copilot's comments, failing CI), or the revisions ran out.
  useEffect(
    () =>
      api.onRevision((n) => {
        if (!notificationsOn()) return;
        const what = `${nameLabel(n.station)} · ${repoLabel(n.repo)}`;
        const note = new Notification(`${what}: ${n.kind === "usedUp" ? "no revisions left" : "revising"}`, { body: n.text, silent: n.kind !== "usedUp" });
        note.onclick = () => {
          api.focusWindow();
          if (stateRef.current.features.some((f) => f.id === n.featureId)) select(n.featureId);
        };
      }),
    [],
  );

  // Chats that want the user: waiting for an answer, or finished unseen (in live features only).
  const liveChatList = state.chats.filter((c) => state.features.some((f) => f.id === c.featureId && !f.archived && !hiding.has(f.id)));
  const attention = liveChatList.filter((c) => attentionOf(c.id));
  // Dock/taskbar badge: how many; the 🔔 in the sidebar says which.
  useEffect(() => {
    const count = attention.length;
    api.setBadge(count);
  }, [activityVersion, state.chats, state.features]);

  /** Runs an action, showing `label` while it runs and any error after. */
  async function act<T>(label: string, fn: () => Promise<Result<T> | null>): Promise<T | undefined> {
    setBusy(label);
    setError(null);
    try {
      const r = await fn();
      if (r && !r.ok) setError(r.error);
      return r?.ok ? r.value : undefined;
    } finally {
      setBusy(null);
    }
  }

  const live = withoutHidden(state.features, hiding).filter((f) => !f.archived);
  /** Live features, live standalone chats (features of kind "chat") and live wish features: one tab each in the left pane (wishes stay in Music without a Wishes tab). */
  const liveFeatures = live.filter((f) => paneOf(f, wishesTab) === "features");
  const liveChats = live.filter(isChat);
  const liveWishes = live.filter((f) => paneOf(f, wishesTab) === "wishes");
  const archived = state.features.filter((f) => f.archived);
  // Fall back to the newest live feature (or chat) when the remembered one is gone.
  const feature = state.features.find((f) => f.id === selected && !hiding.has(f.id)) ?? liveFeatures.at(-1) ?? live.at(-1);
  // A chat promoted while on screen (by its own agent too, PromoteChat) leaves the Chats tab: follow it to the features.
  const shownKind = feature ? (isChat(feature) ? "chat" : "feature") : undefined;
  const lastShown = useRef<{ id?: string; kind?: string }>({});
  useEffect(() => {
    const was = lastShown.current;
    lastShown.current = { id: feature?.id, kind: shownKind };
    if (feature && was.id === feature.id && was.kind === "chat" && shownKind === "feature") setPane(paneOf(feature, wishesTabRef.current));
  }, [feature?.id, shownKind]);
  // Back and forward (viewHistory.ts): the screen and the feature on it are App's part of the place; FeatureView and
  // ChatArea tell the rest.
  const shownDetail = screen === "archived" ? (openEnded ?? undefined) : screen === "linernotes" ? (notesPath ?? undefined) : undefined;
  useReportPlace("app", { screen, ...(shownDetail ? { detail: shownDetail } : {}), ...(screen === "feature" && feature ? { feature: feature.id } : {}) });
  useRestorePlace((p) => {
    if (p.screen === "feature" && p.feature) select(p.feature);
    else if (p.screen === "archived" && p.detail) showEnded(p.detail);
    else if (p.screen === "linernotes" && p.detail) showNotes(p.detail);
    else setScreen(p.screen as Screen);
  });
  // A feature or chat since ended or deleted, or in another hall or instance, is stepped over.
  const featureIds = state.features.filter((f) => !hiding.has(f.id)).map((f) => f.id).join(",");
  const endedFolders = ended.map((a) => a.folder).join(",");
  useEffect(() => {
    const ids = new Set(featureIds.split(","));
    const folders = new Set(endedFolders.split(","));
    places.setCheck((p) => (p.screen === "feature" ? !p.feature || ids.has(p.feature) : p.screen === "archived" ? !p.detail || folders.has(p.detail) : true));
  }, [featureIds, endedFolders]);
  useHistoryInput();
  // Next unread: the menu's accelerator on the desktop; a browser page (Offstage's desktop layout) has no menu, so it reads the key.
  const nextUnreadRef = useRef(openNextUnread);
  nextUnreadRef.current = openNextUnread;
  useEffect(() => {
    if (!inBrowser) return;
    const mac = window.navigator.platform.toLowerCase().includes("mac");
    const onKey = (e: KeyboardEvent) => {
      if (!nextUnreadKey(e, mac)) return;
      e.preventDefault();
      nextUnreadRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // Looking time (core/watching.ts): the feature on screen while the window is visible and focused.
  const watchedId = screen === "feature" && feature && !isChat(feature) && !feature.archived && !peerId ? feature.id : null;
  useEffect(() => {
    const report = () => api.reportWatching(document.visibilityState === "visible" && document.hasFocus() ? watchedId : null);
    report();
    window.addEventListener("focus", report);
    window.addEventListener("blur", report);
    document.addEventListener("visibilitychange", report);
    return () => {
      window.removeEventListener("focus", report);
      window.removeEventListener("blur", report);
      document.removeEventListener("visibilitychange", report);
    };
  }, [watchedId]);
  /** A new standalone chat, opened in the Chats tab. */
  const newChat = async () => {
    const f = await act("Starting a chat…", () => api.createStandaloneChat());
    if (f) {
      setPane("chats");
      setSelectedRaw(f.id);
      localStorage.setItem("superconductor-selected", f.id);
      setScreen("feature");
    }
  };
  /** A chat on screen leaves (closed, archived or moved to another hall): the newest other chat takes its place. */
  const showNextChat = (id: string) => {
    const next = liveChats.filter((c) => c.id !== id).at(-1);
    setSelectedRaw(next?.id ?? null);
    if (next) localStorage.setItem("superconductor-selected", next.id);
    else localStorage.removeItem("superconductor-selected");
  };
  /**
   * Archives or deletes a feature or chat (already confirmed) without making the user wait: it leaves every
   * list at once and the work runs in the background. If it fails, the item comes back with the error.
   */
  const retireInBackground = (f: Feature, mode: RetireMode) => {
    const label = nameLabel(f.name);
    const wasOpen = screen === "feature" && feature?.id === f.id;
    // A chat that was open gives way to the newest other chat; a feature to the usual fallback (the newest live one).
    if (wasOpen && isChat(f)) showNextChat(f.id);
    setHiding((ids) => hide(ids, f.id));
    const show = async (outcome: Parameters<typeof retireReport>[2]) => {
      const report = retireReport(label, mode, outcome);
      // Wait for the state without it before the item may show again, so it never flashes back.
      if (!report.unhide) await api.getState().then(setState, () => undefined);
      setHiding((ids) => unhide(ids, f.id));
      if (report.error) setError(report.error);
      if (report.notice) {
        setNotice(report.notice);
        setTimeout(() => setNotice(null), 10_000);
      }
    };
    api.retireFeature(f.id, mode).then(show, (thrown) => show({ thrown }));
  };
  /** Opens the Add-a-wish dialog again on a wish that failed, with its form, its error and its Todo item. */
  const reopenWish = (f: FailedWish<TodoNode>) => {
    setWishAgain(f);
    setWishFrom(f.from);
    setWishKey((k) => k + 1);
    setWishing(true);
    wishingRef.current = true;
  };
  /** The dialog closed (cancelled or submitted): a failed wish waiting behind it opens next. */
  const closeWish = () => {
    setWishing(false);
    wishingRef.current = false;
    setWishFrom(null);
    setWishAgain(null);
    const next = wishClosed(wishQueue.current);
    wishQueue.current = next.queue;
    if (next.reopen) reopenWish(next.reopen);
  };
  /**
   * Adds a wish without making the user wait: the dialog has closed, the issue is created in the background.
   * Success: a short notice, the Wishlist reloads, a Todo item it came from is checked off. Failure: the dialog
   * opens again with the form and the error (after the dialog open then, if one is).
   */
  const submitWishInBackground = (w: WishForm) => {
    const from = wishFrom;
    const done = (outcome: Parameters<typeof afterWish>[2]) => {
      const after = afterWish(w, from, outcome, repoLabel(w.repo));
      if (after.kind === "failed") {
        const next = wishFailed(wishingRef.current, wishQueue.current, after.failed);
        wishQueue.current = next.queue;
        if (next.reopen) reopenWish(next.reopen);
        return;
      }
      setWishesAdded((n) => n + 1);
      // A wish made from a Todo item checks it off, once it exists.
      if (after.from) {
        const id = after.from.id;
        todo.update((l) => markBecame(l, id, "wish", localDay(new Date()), after.url));
      }
      setNotice(after.notice);
      setTimeout(() => setNotice((n) => (n === after.notice ? null : n)), 10_000);
    };
    api.createWish(w.repo, w.title, w.body, w.agents, w.needs, w.by).then(done, (thrown) => done({ thrown }));
  };
  /** The × on a row in the Chats tab: one dialog to archive or delete the chat. */
  const closeChat = async (f: Feature) => {
    const label = nameLabel(f.name);
    const pick = await askChoice({
      title: `Close the chat ${label}?`,
      body: "Archive moves its folder and transcript to the archive (the Repertoire). Delete throws them away.",
      buttons: [
        { id: "archive", label: "Archive", primary: true },
        { id: "delete", label: "Delete" },
        { id: "cancel", label: "Cancel" },
      ],
    });
    if (pick?.id === "archive" || pick?.id === "delete") retireInBackground(f, pick.id);
  };
  /** A Todo item becomes a chat, a wish or music: each opens the existing flow on the item's text. */
  const turnTodoInto = async (kind: "chat" | "wish" | "music", n: TodoNode) => {
    if (kind === "wish") return (setWishFrom(n), setWishing(true));
    if (kind === "music") {
      setMusicFrom(n.id);
      setPrefill({ summary: n.title });
      return setCreating(true);
    }
    const r = await act("Starting a chat…", () => api.todoToChat(n.title));
    if (!r) return;
    todo.update((l) => markBecame(l, n.id, "chat", localDay(new Date()), r.id));
    setPane("chats");
    setSelectedRaw(r.id);
    localStorage.setItem("superconductor-selected", r.id);
    setScreen("feature");
  };
  const activity = (f: Feature) => activityOf(state.chats.filter((c) => c.featureId === f.id).map((c) => c.id));
  /** How many of a feature's chats want the user. */
  const wants = (f: Feature) => attention.filter((c) => c.featureId === f.id).length;
  /** How many features, and standalone chats, have an agent working: their tabs say so, so quitting is never a surprise. */
  const isRunning = (chatId: string) => activityOf([chatId]).running;
  const musicWorking = workingCount(liveFeatures.map((f) => f.id), state.chats, isRunning);
  const chatsWorking = workingCount(liveChats.map((f) => f.id), state.chats, isRunning);
  const wishesWorking = workingCount(liveWishes.map((f) => f.id), state.chats, isRunning);
  const chatsWant = liveChats.reduce((n, f) => n + wants(f), 0);
  const wishesWant = liveWishes.reduce((n, f) => n + wants(f), 0);

  useCommand((c) => {
    if (c === "settings" || c === "addRepo") setScreen((s) => (s === "configure" ? "feature" : "configure"));
    if (c === "newFeature") setCreating(true);
    if (c === "addWish" && (config?.config.repos ?? []).length) setWishing(true);
    if (c.startsWith("openFeature:")) select(c.slice("openFeature:".length));
    if (c === "openCoda") setScreen("coda");
    if (c === "back" || c === "forward") places.go(c === "back" ? -1 : 1);
    if (c === "nextUnread") openNextUnread();
    if (c.startsWith("openEnded:")) showEnded(c.slice("openEnded:".length));
    // The chat on screen moved to another hall (its row is in the Chats tab): the newest other chat takes its place, as
    // when one is closed. A feature that moved falls back to the newest live one by itself.
    if (c.startsWith("moved:") && selected === c.slice("moved:".length) && shownPane === "chats") showNextChat(selected);
    if (c === "nextFeature" || c === "prevFeature") {
      // In the order the sidebar shows them: the Wishes tab's (newest first) when it is open, else Music's.
      const order = shownPane === "wishes" ? [...liveWishes].reverse().map((f) => f.id) : featureOrder(normalize(state.sidebar, liveFeatures), liveFeatures);
      if (!order.length) return;
      const i = order.indexOf(feature?.id ?? "");
      select(order[(i + (c === "nextFeature" ? 1 : -1) + order.length) % order.length]);
    }
  });

  // The Wishlist link's tally of open wishes (all orchestras, as the Wishlist shows under All). Each fetch is
  // one gh call per repo: on start, when a wish is added, when an unsupervised run changes stage, every 5 min.
  const repoCount = (config?.config.repos ?? []).length;
  // Tuning's count in the sidebar: the critical and high alerts of every repo (kept 30 min in the main process).
  const tuningUrgent = urgentCount(useTuning(repoCount > 0));
  // Auditions' count: PRs requested of you or your teams waiting for a review, and reviews ready to post.
  const auditions = useAuditions(repoCount > 0);
  const auditionsWaiting = auditionCount(auditions.view?.list ?? null, auditions.view?.runs ?? [], auditions.view?.posted ?? [], auditions.view?.postponed ?? []);
  const stagesKey = (state.wishRuns ?? []).map((r) => `${r.repo}#${r.number}:${r.stage}`).join(",");
  const tallySeq = useRef(0);
  const tallyFrom = (v: { wishes: Wish[]; repos: string[] }) => setTally(v.repos.length ? wishTally(v.wishes) : null);
  const loadTally = async () => {
    const seq = ++tallySeq.current;
    const r = await api.wishes(undefined).catch(() => null);
    if (seq !== tallySeq.current) return; // a newer fetch answers instead
    if (r?.ok) tallyFrom(r.value);
    else setTally(null);
  };
  useEffect(() => {
    if (!repoCount) return setTally(null);
    void loadTally();
    const t = setInterval(() => void loadTally(), 5 * 60_000);
    return () => clearInterval(t);
  }, [repoCount, wishesAdded, stagesKey, epoch]);

  if (!config) return null;
  /** The Wishlist link with its tally and the Add-a-wish button: in Wishes when that tab is shown, else under Music. */
  const wishlistLink = (config.config.repos ?? []).length > 0 && (
    <div className="wishlist-link">
      <button
        className={`repertoire-link${screen === "wishlist" ? " active" : ""}`}
        onClick={() => setScreen("wishlist")}
        title="Wishes: each repo's own GitHub issues with the wish label. Add them, and see where unsupervised work stands"
      >
        Wishlist
      </button>
      {tally && (
        <span className="wishlist-tally" title={tallyText(tally)} onClick={() => setScreen("wishlist")}>
          {TALLY_BUCKETS.map(([k], i) => (
            <span key={k}>
              {i > 0 && <span className="wishlist-tally-sep">·</span>}
              <span className={tally[k] ? "" : "zero"}>{tally[k]}</span>
            </span>
          ))}
          {tally.needsHuman > 0 && <span className="del">❗{tally.needsHuman}</span>}
        </span>
      )}
      <button className="wishlist-add" onClick={() => setWishing(true)} title="Add a wish (also in the File menu)" aria-label="Add a wish">
        +
      </button>
    </div>
  );
  if (config.firstRun) {
    return (
      <div className="app">
        <main className="main">
          <Configure onDone={() => void loadConfig()} />
        </main>
        <DialogHost />
      </div>
    );
  }

  return (
    <div className="app">
      <aside className="sidebar">
        {/* In a browser: the other instances on the radio, each its own desktop layout (webapi.ts). */}
        <RadioSwitcher selected={peerId} switchingTo={switchingTo} onSelect={showInstance} />
        {!peerId && !inBrowser && <HallSwitcher />}
        <div className="brand">
          <BackForward />
          <BrandIcons
            items={[
              {
                key: "playbill",
                label: "Playbill",
                title: "Playbill: per repo, the version in test and in prod, and the merged changes not there yet",
                active: screen === "playbill",
                onClick: () => setScreen((s) => (s === "playbill" ? "feature" : "playbill")),
                icon: (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4Z M15 7v2 M15 11v2 M15 15v2" />
                  </svg>
                ),
              },
              {
                key: "planning",
                label: "Planning",
                title: `Planning: your open Jira tasks, assigned and to test${planningNew.length ? ` (${planningNew.length} newly assigned)` : ""}`,
                active: screen === "planning",
                onClick: () => setScreen((s) => (s === "planning" ? "feature" : "planning")),
                icon: (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M8 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-2 M9 3h6v3H9Z M8.5 11l1.5 1.5 3-3 M8.5 16.5l1.5 1.5 3-3 M15 11.5h1 M15 17h1" />
                  </svg>
                ),
                ...(planningNew.length > 0 ? { badge: <span className="bell-count planning-count">{planningNew.length}</span>, badgeText: String(planningNew.length) } : {}),
              },
              {
                key: "coda",
                label: "Coda",
                title: `Coda: lessons finished features teach their repos, to learn or forget${coda?.proposals.length ? ` (${coda.proposals.length} to look at)` : ""}`,
                active: screen === "coda",
                onClick: () => setScreen((s) => (s === "coda" ? "feature" : "coda")),
                icon: (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 2v20 M12 6.5a5.5 5.5 0 1 0 0.01 0Z M3 12h18" />
                  </svg>
                ),
                ...(coda && coda.proposals.length > 0 ? { badge: <span className="bell-count planning-count">{coda.proposals.length}</span>, badgeText: String(coda.proposals.length) } : {}),
              },
              {
                key: "tuning",
                label: "Tuning",
                title: `Tuning: each orchestra's repos and their open security alerts on GitHub, to tune up${tuningUrgent ? ` (${tuningUrgent} critical or high)` : ""}`,
                active: screen === "tuning",
                onClick: () => setScreen((s) => (s === "tuning" ? "feature" : "tuning")),
                icon: (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M8 2v8a4 4 0 0 0 8 0V2 M12 14v8 M10 22h4" />
                  </svg>
                ),
                ...(tuningUrgent > 0 ? { badge: <span className="bell-count tuning-count">{tuningUrgent}</span>, badgeText: String(tuningUrgent) } : {}),
              },
              {
                key: "auditions",
                label: "Auditions",
                title: `Auditions: PRs whose review is requested of you or your teams, reviewed by an agent for you to post${auditionsWaiting ? ` (${auditionsWaiting} waiting for you)` : ""}`,
                active: screen === "auditions",
                onClick: () => setScreen((s) => (s === "auditions" ? "feature" : "auditions")),
                icon: (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z M19 10v1a7 7 0 0 1-14 0v-1 M12 18v4 M8 22h8" />
                  </svg>
                ),
                ...(auditionsWaiting > 0 ? { badge: <span className="bell-count planning-count">{auditionsWaiting}</span>, badgeText: String(auditionsWaiting) } : {}),
              },
              {
                key: "todolist",
                label: "Todo",
                title: "Todo: your own list, in folders; turn an item into a chat, a wish or music",
                active: screen === "todolist",
                onClick: () => setScreen((s) => (s === "todolist" ? "feature" : "todolist")),
                icon: (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 6.5l1.5 1.5 3-3 M4 13.5l1.5 1.5 3-3 M4 20.5l1.5 1.5 3-3 M12 6.5h8 M12 13.5h8 M12 20.5h8" transform="translate(0 -3)" />
                  </svg>
                ),
              },
              {
                key: "agents",
                label: "Agents",
                title: `Agents: which agents work where, on which model and effort${agentRows?.length ? ` (${agentRows.length} working${heavyAgents ? `, ${heavyAgents} on xhigh or max` : ""})` : ""}`,
                active: screen === "agents",
                onClick: () => setScreen((s) => (s === "agents" ? "feature" : "agents")),
                icon: (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3.5 17a8.5 8.5 0 1 1 17 0 M12 17l4-5.5 M12 17a1 1 0 1 0 0.01 0 M6.2 12.5l1.2.7 M12 8.5v1.4 M17.8 12.5l-1.2.7" />
                  </svg>
                ),
                ...(agentRows && agentRows.length > 0 ? { badge: <span className={`bell-count agents-count${heavyAgents ? " heavy" : ""}`}>{agentRows.length}</span>, badgeText: String(agentRows.length) } : {}),
              },
              {
                key: "usage",
                label: "Usage",
                title: "Usage: what the agents used, by model, orchestra, repo and week, from the liner notes and the live features",
                active: screen === "usage",
                onClick: () => setScreen((s) => (s === "usage" ? "feature" : "usage")),
                icon: (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M3 21h18 M6 17v-5 M11 17V5 M16 17V9 M21 17v-3" />
                  </svg>
                ),
              },
              {
                key: "timeline",
                label: "Timeline",
                title: "Timeline: every feature at the year of its song, and your favourite year",
                active: screen === "timeline",
                onClick: () => setScreen("timeline"),
                more: true,
                icon: (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M2 16h20 M5 13v6 M10 13v6 M15 13v6 M20 13v6 M8 10a1.6 1.6 0 1 0 0.01 0 M13 6a1.6 1.6 0 1 0 0.01 0 M13 9.5a1.6 1.6 0 1 0 0.01 0" />
                  </svg>
                ),
              },
              {
                key: "board",
                label: "Board",
                title: "Board: every feature at a glance",
                more: true,
                active: screen === "board",
                onClick: () => setScreen("board"),
                icon: (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 4h7v7H4Z M13 4h7v7h-7Z M4 13h7v7H4Z M13 13h7v7h-7Z" />
                  </svg>
                ),
              },
            ]}
          />
          <Inbox chats={liveChatList} features={state.features} wanting={attention.length} onOpen={(c) => openChatAnywhere(c.featureId, c.id)} onNext={openNextUnread} />
        </div>
        <div className="pane-tabs" role="tablist">
          <button role="tab" className={shownPane === "features" ? "active" : ""} onClick={() => setPane("features")} title="Music: features, work in repos named after songs">
            Music <span className="pane-count">{liveFeatures.length || ""}</span>
            {musicWorking > 0 && <WorkingInd n={musicWorking} noun="feature" />}
          </button>
          <button role="tab" className={shownPane === "chats" ? "active" : ""} onClick={() => setPane("chats")} title="Chats not connected to a feature (yet): promote, archive or delete them">
            Chats <span className="pane-count">{liveChats.length || ""}</span>
            {chatsWorking > 0 && <WorkingInd n={chatsWorking} noun="chat" />}
            {chatsWant > 0 && <span className="wants-ind">{chatsWant}</span>}
          </button>
          {wishesTab && (
            <button
              role="tab"
              className={shownPane === "wishes" ? "active" : ""}
              onClick={() => setPane("wishes")}
              title="Wishes: each repo's GitHub issues with the wish label, worked unsupervised. The features made from them, and the Wishlist"
            >
              Wishes <span className="pane-count">{liveWishes.length || ""}</span>
              {wishesWorking > 0 && <WorkingInd n={wishesWorking} noun="wish" />}
              {wishesWant > 0 && <span className="wants-ind">{wishesWant}</span>}
            </button>
          )}
        </div>
        {shownPane === "wishes" ? (
          <>
            {wishlistLink}
            <section className="repo wish-list">
              {liveWishes.length === 0 && <p className="muted small">No wishes being worked. Wishes picked up unsupervised show here while they are worked.</p>}
              {[...liveWishes].reverse().map((f) => {
                // A wish paused for the user: marked, and a click opens the chat that asks.
                const paused = pausedWish(f.id);
                return (
                  <FeatureRow
                    key={f.id}
                    f={f}
                    activity={activity(f)}
                    chats={state.chats.filter((c) => c.featureId === f.id)}
                    run={runSummary[f.id]}
                    wants={wants(f)}
                    paused={paused}
                    active={screen === "feature" && f.id === feature?.id}
                    onClick={() => (paused?.askingChatId ? openChatAnywhere(f.id, paused.askingChatId) : openMainChat(f))}
                  />
                );
              })}
            </section>
          </>
        ) : shownPane === "chats" ? (
          <>
            <button className="new-feature" onClick={() => void newChat()} title="A chat in its own folder (Configure: Chats folder), named after a song; promote it to a feature when it turns into work">
              + New chat
            </button>
            <section className="repo chat-list">
              {liveChats.length === 0 && <p className="muted small">No chats yet. A chat is for thinking out loud before there is a feature: promote it when it becomes one.</p>}
              {[...liveChats].reverse().map((f) => (
                <ChatRow key={f.id} f={f} activity={activity(f)} chats={state.chats.filter((c) => c.featureId === f.id)} wants={wants(f)} active={screen === "feature" && f.id === feature?.id} onClick={() => openMainChat(f)} onClose={() => void closeChat(f)} />
              ))}
            </section>
          </>
        ) : (
          <>
        <button className="new-feature" onClick={() => setCreating(true)}>
          + Make music
        </button>
        <section className="repo">
          <FeatureTree
            sidebar={state.sidebar}
            features={liveFeatures}
            wants={wants}
            groupBy={sidebarGroup}
            onGroupBy={(g) => {
              setSidebarGroup(g);
              localStorage.setItem("superconductor-sidebar-group", g);
            }}
            lineOf={(f) => featureLine(f, state.chats.filter((c) => c.featureId === f.id), overviewOf(f.id))}
            working={(f) => Boolean(activity(f).running)}
            programs={(f) => runSummary[f.id]?.running ?? 0}
            onMakeMusic={(folderId) => {
              setCreatingIn(folderId);
              setCreating(true);
            }}
            renderFeature={(f) => (
              <FeatureRow f={f} activity={activity(f)} chats={state.chats.filter((c) => c.featureId === f.id)} run={runSummary[f.id]} wants={wants(f)} active={screen === "feature" && f.id === feature?.id} onClick={() => openMainChat(f)} inStatusSection />
            )}
          />
          {archived.length + ended.length + state.features.reduce((n, f) => n + (f.dropped?.length ?? 0), 0) > 0 && (
            <button
              className={`repertoire-link${screen === "repertoire" || screen === "archived" ? " active" : ""}`}
              onClick={() => setScreen("repertoire")}
              title="Archived features: what you have played. Search them by name, date or repo"
            >
              Repertoire ({archived.length + ended.length})
            </button>
          )}
          {ended.length > 0 && (
            <button className={`repertoire-link${screen === "linernotes" ? " active" : ""}`} onClick={() => showNotes(null)} title="Liner notes: what each archived feature was about, its PRs and what it took, with trends">
              Liner notes
            </button>
          )}
          {!wishesTab && wishlistLink}
        </section>
          </>
        )}
        <NowPlaying />
        <div className="sidebar-foot">
          {/* Keyed by the instance shown: switching checks that instance's version. */}
          <UpdateHint key={peerId ?? "here"} peer={Boolean(peerId) || inBrowser} onOpen={(w) => (w.lessons ? select(w.featureId) : openChatAnywhere(w.featureId, w.chatId))} />
          <div className="row sidebar-foot-row">
            <button
              className={`link${screen === "configure" ? " active" : ""}`}
              onClick={() => setScreen(screen === "configure" ? "feature" : "configure")}
            >
              ⚙ Configure
            </button>
            <span className="spacer" />
            <UnsupervisedIndicator runs={state.wishRuns ?? []} onOpenFeature={select} onOpenChat={openChatAnywhere} />
            {inBrowser ? (
              // Back to Offstage's phone layout (remembered on this device: see remote-page.ts).
              <button className="link" title="Offstage's phone layout" onClick={() => location.assign("../?layout=phone")}>
                📱 Phone layout
              </button>
            ) : (
              <RemoteIndicator
                onSettings={() => {
                  localStorage.setItem("superconductor-config-tab", "system");
                  setScreen("feature");
                  setTimeout(() => setScreen("configure"));
                }}
              />
            )}
          </div>
        </div>
      </aside>

      <main className="main">
        <ErrorBoundary pane="This view" resetKey={`${screen}:${feature?.id ?? ""}`}>
        {busy ? (
          <div className="banner">{busy}</div>
        ) : (
          failure && (
            <div key={failure.n} className={`banner error${fadingOf === failure ? " fading" : ""}`}>
              <span className="banner-text">{failure.text}</span>
              <button className="banner-close" title="Dismiss" aria-label="Dismiss" onClick={() => setError(null)}>
                ×
              </button>
            </div>
          )
        )}
        {!busy && !failure && notice && <div className="banner">{notice}</div>}
        {peerId && (
          <div className="banner remote-banner">
            Viewing a peer on your radio station: its features, chats and agents run there. Terminals, previews, file pickers and opening files stay on this instance. <button className="link" onClick={() => showInstance(null)}>Back to this instance</button>
          </div>
        )}
        {screen === "agents" ? (
          <AgentsScreen rows={agentRows} onOpen={(r) => (!r.hall.shown ? void api.switchHall(r.hall.id) : r.lessons ? select(r.featureId) : openChatAnywhere(r.featureId, r.chatId))} />
        ) : screen === "todolist" ? (
          <TodoListScreen list={todo.list} update={todo.update} onTransform={(k, n) => void turnTodoInto(k, n)} canWish={(config.config.repos ?? []).length > 0} onOpenFeature={select} onOpenArchived={showEnded} orchestras={Object.keys(config.config.lines ?? {})} />
        ) : screen === "coda" ? (
          <CodaScreen view={coda} />
        ) : screen === "auditions" ? (
          <AuditionsScreen view={auditions.view} error={auditions.error} loading={auditions.loading} reload={auditions.reload} features={rawState.features} chats={rawState.chats} onOpenFeature={select} />
        ) : screen === "tuning" ? (
          <TuningScreen repos={config.config.repos ?? []} features={state.features} onOpenFeature={select} />
        ) : screen === "planning" ? (
          <PlanningScreen
            fresh={planningFresh}
            onConfigure={() => {
              localStorage.setItem("superconductor-config-tab", "features"); // Configure opens on its Jira settings
              setScreen("configure");
            }}
            onMakeMusic={(p) => {
              setPrefill(p);
              setCreating(true);
            }}
          />
        ) : screen === "wishlist" ? (
          <WishlistView
            repos={config.config.repos ?? []}
            onOpenFeature={select}
            onAdd={() => setWishing(true)}
            reload={wishesAdded}
            featureOf={(w) => runOfWish(state.wishRuns ?? [], w)?.featureId}
            runOf={(w) => runOfWish(state.wishRuns ?? [], w)}
            onLoaded={(v) => {
              tallySeq.current++; // this answer is newer than any fetch still under way
              tallyFrom(v);
            }}
          />
        ) : screen === "repertoire" ? (
          <RepertoireView
            items={[
              ...archived.map((f) => ({ key: f.id, name: f.name, ...(f.title ? { title: f.title } : {}), date: f.createdAt, created: f.createdAt, repos: f.repos.map((r) => r.name), open: () => select(f.id) })),
              ...ended.map((a) => ({
                key: a.folder,
                name: a.name,
                ...(a.title ? { title: a.title } : {}),
                date: a.archivedAt,
                created: a.createdAt,
                repos: a.repos.map((r) => r.name),
                open: () => showEnded(a.folder),
                ...(notesOf[a.folder] ? { notes: () => showNotes(notesOf[a.folder]) } : {}),
              })),
            ]}
            orphans={[
              ...state.features.flatMap((f) =>
                (f.dropped ?? []).map((d) => ({ key: `${f.id}:${d.name}:${d.branch}`, repo: d.name, branch: d.branch, date: d.droppedAt, ...(d.pr ? { pr: d.pr } : {}), feature: f.name, ...(f.title ? { title: f.title } : {}), featureArchived: f.archived, open: () => select(f.id) })),
              ),
              ...ended.flatMap((a) =>
                (a.dropped ?? []).map((d) => ({ key: `${a.folder}:${d.name}:${d.branch}`, repo: d.name, branch: d.branch, date: d.droppedAt, ...(d.pr ? { pr: d.pr } : {}), feature: a.name, ...(a.title ? { title: a.title } : {}), featureArchived: true, open: () => showEnded(a.folder) })),
              ),
            ]}
          />
        ) : screen === "linernotes" ? (
          <LinerNotesView path={notesPath} onPath={setNotesPath} />
        ) : screen === "usage" ? (
          <UsageView />
        ) : screen === "playbill" ? (
          <PlaybillView
            repos={config.config.repos ?? []}
            onOpenFeature={(f) => {
              if (state.features.some((x) => x.id === f.id)) return select(f.id);
              const a = ended.find((x) => x.id === f.id);
              if (a) showEnded(a.folder);
            }}
          />
        ) : screen === "timeline" ? (
          <TimelineView
            features={state.features}
            visits={timelineVisits}
            favourite={config.config.favouriteYear}
            onFavourite={(y) => void api.setFavouriteYear(y).then(loadConfig)}
            onOpen={select}
            onOpenEnded={(id) => {
              const a = ended.find((x) => x.id === id);
              if (a) showEnded(a.folder);
            }}
          />
        ) : screen === "archived" && ended.some((a) => a.folder === openEnded) ? (
          <ArchivedView
            key={openEnded}
            a={ended.find((a) => a.folder === openEnded)!}
            config={config.config}
            continuedAs={state.features.find((f) => f.continuedFrom?.folder === openEnded)}
            onNotes={notesOf[openEnded!] ? () => showNotes(notesOf[openEnded!]) : undefined}
            onContinued={(f) => select(f.id)}
          />
        ) : screen === "board" ? (
          <Board features={state.features.filter((f) => !isChat(f))} chats={state.chats} onOpen={select} onNew={() => setCreating(true)} />
        ) : screen === "configure" ? (
          <Configure
            // A different instance's config: the form is loaded again from it.
            key={peerId ?? "here"}
            peer={Boolean(peerId) || inBrowser}
            onSaved={() => void loadConfig()}
            onDone={() => {
              void loadConfig();
              setScreen("feature");
            }}
          />
        ) : feature && isChat(feature) && !feature.archived ? (
          <StandaloneChatView
            key={feature.id}
            f={feature}
            chats={state.chats.filter((c) => c.featureId === feature.id)}
            terminals={terminals.filter((t) => t.featureId === feature.id)}
            onPromote={async () => {
              const pick = await askChoice({
                title: "Promote to a feature",
                body: "The chat becomes the feature's central chat, in the same folder; add musicians (repos) to it as to any feature. How big is it?",
                input: { label: "Title", value: feature.title ?? "", placeholder: "What the feature is about (optional)" },
                buttons: FEATURE_SIZES.map((s) => ({ id: s.value, label: s.label, primary: s.value === "piece" })),
              });
              if (!pick) return;
              const f = await act("Promoting…", () => api.promoteChat(feature.id, { size: pick.id as FeatureSize, title: pick.value }));
              if (f) select(f.id);
            }}
            onRetire={async (mode) => {
              const label = nameLabel(feature.name);
              if (!(await askConfirm(mode === "archive" ? `Archive the chat ${label}? Its folder and transcript go to the archive (the Repertoire).` : `Delete the chat ${label}? Its folder and transcript are thrown away.`, { danger: mode !== "archive" }))) return;
              retireInBackground(feature, mode);
            }}
          />
        ) : feature ? (
          <FeatureView
            key={feature.id}
            feature={feature}
            config={config}
            chats={state.chats.filter((c) => c.featureId === feature.id && !c.lessons)}
            lessonsChats={state.chats.filter((c) => c.featureId === feature.id && c.lessons)}
            comments={state.comments.filter((c) => c.featureId === feature.id)}
            terminals={terminals.filter((t) => t.featureId === feature.id)}
            asking={pausedWish(feature.id)?.askingChatId}
            remote={Boolean(peerId) || inBrowser}
            onArchive={() => setRetiring(feature)}
            onRestore={() => act(`Restoring ${nameLabel(feature.name)}…`, () => api.restoreFeature(feature.id))}
          />
        ) : (
          <Empty hasRepos={(config.config.repos ?? []).length > 0} onNew={() => setCreating(true)} />
        )}
        </ErrorBoundary>
      </main>
      {retiring && (
        <RetireDialog
          f={retiring}
          onCancel={() => setRetiring(null)}
          onRetire={(mode) => {
            setRetiring(null);
            retireInBackground(retiring, mode);
          }}
        />
      )}
      {wishing && (
        <AddWish
          key={wishKey}
          prefer={screen === "feature" ? feature?.repos.map((r) => r.name) : undefined}
          repos={config.config.repos ?? []}
          initial={wishAgain?.form ?? (wishFrom ? { title: wishFrom.title } : undefined)}
          initialError={wishAgain?.error}
          onClose={closeWish}
          onSubmit={submitWishInBackground}
        />
      )}
      {creating && (
        <NewFeature
          config={config.config}
          prefill={prefill}
          folder={state.sidebar.folders.find((d) => d.id === creatingIn)?.name}
          onCreated={(f) => {
            if (musicFrom) {
              const id = musicFrom;
              todo.update((l) => markBecame(l, id, "music", localDay(new Date()), f.id));
            }
            setMusicFrom(null);
            setCreating(false);
            setPrefill(null);
            setCreatingIn(null);
            if (creatingIn) {
              // The latest saved layout: the dialog may have been open a while.
              void api.saveSidebar(placeInFolder(stateRef.current.sidebar, f.id, creatingIn));
            }
            select(f.id);
          }}
          onCancel={() => {
            setMusicFrom(null);
            setCreating(false);
            setPrefill(null);
            setCreatingIn(null);
          }}
        />
      )}
      <DialogHost />
      <WinSelectPopup />
    </div>
  );
}

/** Per feature, how many of its programs are running (refreshed when terminals change, and now and then). */
function useRunSummary(terminals: Terminal[]): Record<string, RunSummary> {
  const [summary, setSummary] = useState<Record<string, RunSummary>>({});
  const key = terminals.map((t) => `${t.id}:${t.exitCode ?? ""}`).join();
  useEffect(() => {
    const load = () => void api.runSummary().then(setSummary);
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [key]);
  return summary;
}

/** A standalone chat in the left pane's Chats tab: what it is about (or its song), and its song. */
/** A sidebar tab's "agents working" mark: a pulsing dot and how many, in the per-row working dot's colour. */
function WorkingInd(props: { n: number; noun: "feature" | "chat" | "wish" }) {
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

/**
 * A left-pane row's gestures: double-click renames; right-click opens Rename…, Update blurb, Note to self… and, when
 * there are other halls, Move to «hall» for each of them (the halls are read as the menu opens). None for archived features.
 * `updating`: Update blurb is asking the agent.
 */
function useRowMenu(f: Feature) {
  const [menu, setMenu] = useState<{ at: MenuAt; halls: HallsView | null } | null>(null);
  const [updating, setUpdating] = useState(false);
  // Note to self…: the dialog, with the name of the hall the feature is in (the shown one: the sidebar lists only its features).
  const [noting, setNoting] = useState<{ hallName?: string } | null>(null);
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
    {
      label: "Update blurb",
      title: "Ask the agent for a fresh short title from every prompt given in it (replaces a title you typed)",
      onClick: () => void (!updating && updateBlurb()),
    },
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
      </>
    ),
    updating,
  };
}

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
        <span className={`dot ${cls}`} title={title} />
        <span className="ws-name">
          {f.title ? <span className="ws-title">{f.title}</span> : <span className="ws-title untitled">{nameLabel(f.name)}</span>}
          {(props.wants ?? 0) > 0 && <span className={`wants-ind${a?.waiting ? " needs" : ""}`}>{props.wants}</span>}
        </span>
        {line && <WaitingLine line={line} />}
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

/**
 * A standalone chat: its one chat, what its agent made (Artifacts) and the files attached to it
 * (Attachments), the terminal drawer (shells in the chat's folder), and the ways it ends (promoted
 * to a feature, archived, deleted). No Plan, To do, Run or Musicians: those need repos or a
 * feature's files.
 */
function StandaloneChatView(props: {
  f: Feature;
  chats: Chat[];
  terminals: Terminal[];
  onPromote: () => void;
  onRetire: (mode: "archive" | "delete") => void;
}) {
  const { f } = props;
  const [tab, setTab] = useState<"chat" | "artifacts" | "attachments">("chat");
  const artifacts = useArtifacts(f, tab === "artifacts");
  const attachments = useAttachments(f, tab === "attachments");
  const drawer = useTerminalDrawer(f);
  useCommand(async (c) => {
    if (c === "toggleTerminal") drawer.setOpen(!drawer.open);
    if (c === "newTerminal") {
      const r = await api.openShell(f.id);
      if (!r.ok) return void tell(r.error);
      drawer.show(r.value.id);
    }
  });
  return (
    <div className={`ws-view standalone-chat ${featureTheme(f)}`.trim()}>
      <header className="ws-header">
        <div>
          <h1>
            <SongName name={f.name} />
            <span className={`standalone-sub${f.title ? "" : " no-title"}`}>
              {" · "}
              <FeatureTitle f={f} placeholder="What is this chat about?" />
            </span>
          </h1>
          <div className="muted standalone-folder" title="The chat's folder: the agent works here, and keeps its notes in artifacts/">
            {f.folder}
          </div>
        </div>
        <div className="row standalone-actions">
          <QuotaResumesChip f={f} />
          <OpenAppButton path={f.folder} what="the chat's folder" />
          <button className="primary" onClick={props.onPromote} title="Make it a feature, in place: the folder and this conversation stay, and you add repos to it">
            Promote to feature…
          </button>
          <button onClick={() => props.onRetire("archive")} title="Move its folder and transcript to the archive">
            Archive
          </button>
          <button className="danger" onClick={() => props.onRetire("delete")} title="Throw away its folder and transcript">
            Delete
          </button>
        </div>
      </header>
      <div className="view-tabs">
        <button className={tab === "chat" ? "active" : ""} onClick={() => setTab("chat")}>
          Chat
        </button>
        <button className={tab === "artifacts" ? "active" : ""} onClick={() => setTab("artifacts")} title="What the agent made: notes, reports, analyses, diagrams, exports">
          Artifacts{artifacts.length > 0 && <span className="badge">{artifacts.length}</span>}
        </button>
        <button className={tab === "attachments" ? "active" : ""} onClick={() => setTab("attachments")} title="The files you attached to this chat's messages">
          Attachments{attachments.length > 0 && <span className="badge">{attachments.length}</span>}
        </button>
      </div>
      <div className="view-panel">
        <ChatArea ws={f} chats={props.chats} hidden={tab !== "chat"} />
        {tab === "artifacts" && <ArtifactsView f={f} list={artifacts} />}
        {tab === "attachments" && <AttachmentsView list={attachments} />}
      </div>
      <TerminalPanel
        ws={f}
        terminals={props.terminals}
        open={drawer.open}
        setOpen={drawer.setOpen}
        activeId={drawer.activeId}
        setActiveId={drawer.setActiveId}
      />
    </div>
  );
}

/** A feature's repos as the PR buttons and the ✈️ menu see them (shared/github.ts FeatureRepoPr), from its overview. */
function prReposOf(f: Feature, ov: FeatureOverview | null | undefined): FeatureRepoPr[] {
  return f.repos.map((r) => {
    const o = ov?.repos.find((x) => x.name === r.name);
    return { name: r.name, pr: o?.pr, ...(o?.local ? { local: o.local } : {}) };
  });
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
      <span className={`dot ${cls}`} title={title} />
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
const statusLabel = (s: Feature["status"]) => (s === "paused" ? "𝄐 paused" : s === "waiting" ? "waiting for deploy" : (s ?? "active"));

/** What a "waiting for deploy" feature waits for: one line, saved on blur and Enter. */
function WaitingFor({ f }: { f: Feature }) {
  const [text, setText] = useState(f.waitingFor ?? "");
  useEffect(() => setText(f.waitingFor ?? ""), [f.id, f.waitingFor]);
  const save = async () => {
    if (text.trim() === (f.waitingFor ?? "")) return;
    const r = await api.setFeatureDetails(f.id, { waitingFor: text });
    if (!r.ok) void tell(r.error);
  };
  return (
    <input
      className="waiting-for"
      value={text}
      disabled={f.archived}
      placeholder="waiting for…"
      title={f.waitingFor ? `Waiting for deploy: ${f.waitingFor}` : "What is being waited for (a dependency that must deploy first)"}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => void save()}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        else if (e.key === "Escape") {
          setText(f.waitingFor ?? "");
          e.currentTarget.blur();
        }
      }}
    />
  );
}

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

type FeatureTab = "chat" | "plan" | "todo" | "artifacts" | "run" | "prs" | "jira" | "activity";
type RepoTab = "files" | "changes" | "commits" | "chat" | "run" | "preview" | "lessons";

function FeatureView(props: {
  feature: Feature;
  config: ConfigInfo;
  chats: Chat[];
  /** Its repos' lessons chats (their Lessons tabs), kept apart from the feature's own chats. */
  lessonsChats: Chat[];
  comments: DiffComment[];
  terminals: Terminal[];
  /** The chat whose request paused this feature's wish (its tab is marked). */
  asking?: string;
  /** Shown from another machine (a radio peer, or a browser): its programs' pages are not reachable from here. */
  remote: boolean;
  onArchive: () => void;
  onRestore: () => void;
}) {
  const { feature: f, config } = props;
  // Two levels: the feature (what every repo shares) or one repo (its files, changes, chat, programs).
  const [scopeRaw, setScopeRaw] = useState<string>(() =>
    location.hash === "#changes" ? (f.repos[0]?.name ?? "feature") : (localStorage.getItem(`superconductor-scope-${f.id}`) ?? "feature"),
  );
  const scopeRepo = f.repos.find((r) => r.name === scopeRaw);
  // The feature's own chats (not a repo's): the Feature tab and its Chat view-tab share them.
  const featureChats = props.chats.filter((c) => !c.repo || !f.repos.some((r) => r.name === c.repo));
  const setScope = (s: string) => {
    setScopeRaw(s);
    localStorage.setItem(`superconductor-scope-${f.id}`, s);
  };
  const [featureTab, setFeatureTab] = useState<FeatureTab>(location.hash === "#run" ? "run" : "chat");
  /** A feature tab (and the feature level). */
  const setTab = (t: FeatureTab) => {
    setScope("feature");
    setFeatureTab(t);
  };
  const tab = scopeRepo ? null : featureTab;
  const [repoTab, setRepoTabRaw] = useState<RepoTab>(() =>
    location.hash === "#changes" ? "changes" : ((localStorage.getItem("superconductor-repo-tab") as RepoTab | null) ?? "chat"),
  );
  const setRepoTab = (t: RepoTab) => {
    setRepoTabRaw(t);
    localStorage.setItem("superconductor-repo-tab", t);
  };
  const openRepo = (repo: string, t?: RepoTab) => {
    setScope(repo);
    if (t) setRepoTab(t);
  };
  /**
   * Going to the feature or a repo (its tab above): its Chat tab, on its
   * default chat, the feature's central one (its first) or the repo's first
   * (the central one when the repo has none: it is a tab there too).
   */
  const goTo = (repo?: string) => {
    const chat = repo ? defaultRepoChat(props.chats, repo) : (props.chats.find((c) => !c.repo) ?? props.chats[0]);
    if (chat) rememberChat(f, chat.id, repo);
    if (repo) openRepo(repo, "chat");
    else setTab("chat");
    // The feature's chat area may already be there (another feature tab was open): tell it too.
    if (chat) setTimeout(() => dispatch(`selectChat:${chat.id}`));
  };
  /** The repo's own chat when it has one, else the feature's. */
  const showChat = (repo?: string) => {
    if (repo && props.chats.some((c) => c.repo === repo)) openRepo(repo, "chat");
    else setTab("chat");
  };
  const [changeFile, setChangeFile] = useState<string | null>(null);
  /** A changed file (from a to-do), in its repo's Changes tab. */
  const openFile = (repo: string, path: string) => {
    setChangeFile(path);
    openRepo(repo, "changes");
  };
  // Its part of the place on screen, for the window's back and forward (viewHistory.ts).
  useReportPlace(
    "view",
    scopeRepo ? { feature: f.id, scope: scopeRepo.name, tab: repoTab, ...(changeFile ? { file: changeFile } : {}) } : { feature: f.id, scope: "feature", tab: featureTab },
  );
  useRestorePlace((p) => {
    if (p.screen !== "feature" || p.feature !== f.id || !p.scope || !p.tab) return;
    if (p.scope !== "feature" && f.repos.some((r) => r.name === p.scope)) {
      setScope(p.scope);
      setRepoTab(p.tab as RepoTab);
      setChangeFile(p.file ?? null);
    } else setTab(p.tab as FeatureTab);
  });
  const overview = useOverview(f);
  // Which repo tabs show: all, or only those not yet merged / in test / in prod. Kept per feature.
  const [repoFilter, setRepoFilterRaw] = useState<RepoFilter>(() => {
    const v = localStorage.getItem(`superconductor-repo-filter-${f.id}`);
    return isRepoFilter(v) ? v : "all";
  });
  const setRepoFilter = (v: RepoFilter) => {
    setRepoFilterRaw(v);
    localStorage.setItem(`superconductor-repo-filter-${f.id}`, v);
  };
  const shownRepos = new Set(
    filterRepos(
      f.repos.map((r) => ({ name: r.name, ...overview.ov?.repos.find((x) => x.name === r.name) })),
      repoFilter,
      scopeRepo?.name,
    ),
  );
  const visibleRepos = f.repos.filter((r) => shownRepos.has(r.name));
  const openChat = (id: string) => {
    setTab("chat");
    setTimeout(() => dispatch(`selectChat:${id}`));
  };
  const { docs, reload: reloadDocs } = useDocs(f);
  const reported: Record<string, LogEntry | undefined> = {};
  for (const e of docs?.log ?? []) if (e.status) reported[e.from] = e;
  const diff = useFeatureChanges(f);
  // A repo's chats working or waiting hide its × (quick drop): re-render when they change.
  useActivityVersion();
  /** The × on a repo tab with no changes: after "are you sure?", the repo leaves the feature (its worktree and unchanged branch deleted). */
  const quickDrop = async (r: FeatureRepo) => {
    if (!(await askConfirm(`Remove ${repoLabel(r.name)} from this feature? It has no changes; its worktree and branch ${r.branch} are deleted.`, { danger: true }))) return;
    // It may have changed while the dialog was open (an agent, an editor): check again before deleting.
    const now = await api.changes(f.id, r.name);
    if (!now.ok || now.value.files.length > 0) return void tell(`${repoLabel(r.name)} has changes now: use Drop from this feature… instead.`);
    const out = await api.dropRepo(f.id, r.name, "delete");
    if (!out.ok) return void tell(out.error);
    if (out.value.warnings.length) void tell(`Removed ${repoLabel(r.name)}, with warnings:\n${out.value.warnings.join("\n")}`);
    if (scopeRepo?.name === r.name) goTo();
    void overview.reload();
  };
  const unsent = props.comments.filter((c) => c.author === "user" && !c.sentAt && !c.resolved).length;
  const own = lineConfig(config.config, f.line);
  const level = own.jira?.level ?? "off";
  const site = own.jira?.site;
  const concerts = level !== "off" ? (own.jira?.concerts ?? []) : [];

  const [jira, setJira] = useState<FeatureJira>({ subtasks: {} });
  const [nextPlatform, setNextPlatform] = useState(false);
  const [forking, setForking] = useState(false);
  const [addingRepo, setAddingRepo] = useState(false);
  const loadJira = () => api.featureJira(f.id).then(setJira);
  // Again whenever the overview refreshes: an agent may have linked an issue (LinkJira).
  useEffect(() => void loadJira(), [f.id, overview.ov]);

  const artifacts = useArtifacts(f, tab === "artifacts");
  const runs = useRunOverview(f, props.terminals, tab === "run" || (Boolean(scopeRepo) && (repoTab === "run" || repoTab === "preview")));
  // Preview tabs: one per program of the shown repo that runs and declares a URL on this machine.
  const [previewTarget, setPreviewTarget] = useState<{ repo: string; id: string; url: string } | null>(null);
  const previews =
    scopeRepo && !props.remote
      ? (runs.ov?.repos.find((r) => r.repo === scopeRepo.name)?.scripts ?? []).flatMap((s) => {
          const url = previewUrlOf(s);
          return url ? [{ id: s.id, label: s.label, url }] : [];
        })
      : [];
  const picked = previewTarget && scopeRepo && previewTarget.repo === scopeRepo.name ? previewTarget : null;
  const shownPreview = repoTab === "preview" ? (picked ? previews.find((p) => p.id === picked.id) : previews[0]) : undefined;
  const previewUrl = shownPreview && picked?.id === shownPreview.id ? picked.url : shownPreview?.url;
  const openPreview = (repo: string, id: string, url: string) => {
    setPreviewTarget({ repo, id, url });
    openRepo(repo, "preview");
  };
  // Its program stopped (or another repo is shown): back to the Run tab.
  useEffect(() => {
    if (repoTab === "preview" && scopeRepo && runs.ov && !shownPreview) setRepoTab("run");
  }, [repoTab, scopeRepo?.name, runs.ov, shownPreview?.id]);
  const running = runs.ov?.repos.reduce((n, r) => n + r.scripts.filter((x) => x.state === "running").length, 0) ?? 0;

  const drawer = useTerminalDrawer(f);
  /** Every program of every repo that is not running. */
  const runAll = async () => {
    const r = await api.runStartAll(f.id);
    if (!r.ok) void tell(r.error);
    void runs.reload();
  };

  /** Says what linking Jira changed. */
  const reportAlignment = (r: Result<JiraAlignment>) => {
    if (!r.ok) return void tell(r.error);
    const lines = alignmentLines(r.value);
    if (lines.length) void tell(lines.join("\n"));
  };

  useCommand(async (c) => {
    if (c.startsWith("openChat:")) {
      const id = c.slice("openChat:".length);
      // A repo's lessons chat lives in its Lessons tab.
      const lessons = props.lessonsChats.find((x) => x.id === id);
      if (lessons?.repo && f.repos.some((r) => r.name === lessons.repo)) return openRepo(lessons.repo, "lessons");
      const chat = props.chats.find((x) => x.id === id);
      if (!chat) return;
      if (chat.repo && f.repos.some((r) => r.name === chat.repo)) openRepo(chat.repo, "chat");
      else {
        setScope("feature");
        setTab("chat");
      }
      setTimeout(() => dispatch(`selectChat:${chat.id}`), 50);
    }
    if (c === `mainChat:${f.id}`) goTo();
    if (c === "showChat" || c === "focusComposer" || c === "findInChat") {
      if (scopeRepo) setRepoTab("chat");
      else setTab("chat");
    }
    if (c === "showChanges") {
      const repo = scopeRepo ?? f.repos.find((r) => (diff.byRepo[r.name]?.files.length ?? 0) > 0) ?? f.repos[0];
      if (repo) openRepo(repo.name, "changes");
    }
    if (c === "toggleTerminal" && !f.archived) drawer.setOpen(!drawer.open);
    if (c === "run" && !f.archived) {
      setTab("run");
      void runAll();
    }
    if (c === "newTerminal" && !f.archived) {
      const r = await api.openShell(f.id, f.repos[0]?.name);
      if (!r.ok) return void tell(r.error);
      drawer.show(r.value.id);
    }
  });

  const lines = linesOf(config.config.repos ?? []);
  const missing = reposFor(config.config.repos ?? [], f.line).filter((r) => !f.repos.some((x) => x.name === r.name));
  // Repos on GitHub with work and no PR yet (none, or only a closed one): what "Create PRs" covers.
  const prReady = f.repos.filter((r) => {
    const o = overview.ov?.repos.find((x) => x.name === r.name);
    const changes = Boolean(o?.local && (o.local.uncommitted > 0 || o.local.aheadBase > 0));
    // pr: null = on GitHub without a PR; undefined = not on GitHub (or not known yet).
    return changes && (o?.pr === null || o?.pr?.state === "CLOSED");
  });
  // Feature-level PR buttons: when every repo can create a PR (or every one without a PR reported ready),
  // and when every PR still to merge is cleared (shared/github.ts; the phone page offers the same).
  const prRepos = prReposOf(f, overview.ov);
  const canCreateAll = allCanCreatePr(prRepos);
  const toCreateNames = prsToCreate(prRepos.map((r) => ({ ...r, reported: reported[r.name]?.status })));
  const toCreate = toCreateNames ? f.repos.filter((r) => toCreateNames.includes(r.name)) : null;
  const canMergeAll = f.archived ? null : allCanMerge(prRepos);
  const [merging, setMerging] = useState(false);
  /** Merges every cleared PR, one after the other, each with its repo's merge method (the last one used, where allowed). */
  const mergeAll = async (names: string[]) => {
    const preferred = localStorage.getItem("superconductor-merge-method") as MergeMethod | null;
    const plan = names.map((n) => {
      const pr = prRepos.find((r) => r.name === n)!.pr!;
      return { repo: n, pr: pr.number, method: pickMergeMethod(preferred, pr.mergeMethods) };
    });
    if (!(await askConfirm(`Merge ${plan.length} PRs?\n\n${plan.map((p) => `${repoLabel(p.repo)} #${p.pr} (${p.method})`).join("\n")}`))) return;
    setMerging(true);
    const failed: string[] = [];
    for (const p of plan) {
      const r = await api.merge(f.id, p.repo, p.method);
      if (!r.ok) failed.push(`${repoLabel(p.repo)} #${p.pr}: ${r.error}`);
    }
    setMerging(false);
    void overview.reload();
    if (failed.length) void tell(`Merged ${plan.length - failed.length} of ${plan.length}. Not merged:\n${failed.join("\n")}`);
  };
  // Repos whose PR fails CI: what the header's "Fix CI" covers.
  const failingCi = (overview.ov?.repos ?? []).filter((r) => r.pr && (r.pr.state === "OPEN" || r.pr.state === "DRAFT") && r.pr.checks.state === "failing");
  /** One message to the feature's chat: find out why CI fails in each, fix it (or re-run what is flaky). */
  const fixCi = async () => {
    let chat = props.chats.filter((c) => !c.repo).at(-1);
    if (!chat) {
      const made = await api.createChat(f.id);
      if (!made.ok) return void tell(made.error);
      chat = made.value;
    }
    const r = await api.send(chat.id, fixCiMessage(failingCi.map((x) => ({ repo: x.name, pr: x.pr!.number, checks: x.pr!.checks.failed }))));
    if (!r.ok) return void tell(r.error);
    openChat(chat.id);
  };
  // Autopilot may be offered when every repo in the feature allows it (its own setting, else its orchestra's), or
  // every repo took over a PR by one of its autopilot customers (✈ Autopilot from an approved audition).
  const canAutopilot = featureAutopilotAllowed(f.repos, config.config.repos ?? [], config.config.lines, f.line, config.config.autopilotCustomers);
  // Beside Create PRs it asks for them right away; at other stages it takes the feature on from where it stands.
  // A fighting feature (🥊) may still go on full autopilot: its goal becomes merging.
  const fighting = f.autopilot?.goal === "review";
  const stage = !f.archived && (!f.autopilot || fighting) && canAutopilot && !toCreate && overview.ov ? autopilotStage(prRepos, Boolean(activityOf(props.chats.map((c) => c.id)).running)) : null;
  const takeOff =
    stage &&
    ({
      label: "✈ Autopilot",
      title:
        stage === "prs"
          ? "Take the open PRs from here: resolve conflicts, answer Copilot's and reviewers' comments, fix CI, and merge once every PR is cleared. It hands control back only if it gets stuck"
          : "Take the feature from here: once every chat is done with the work, ask the conductor to open the PRs, then see them through to merge. It hands control back only if it gets stuck",
      onClick: () =>
        void api.startAutopilot(f.id).then((r) => {
          if (!r.ok) void tell(r.error);
        }),
    } as const);
  /** One message to the feature's chat, which works across every repo; on autopilot, it takes the PRs on from there. */
  const createPrs = async (draft: boolean, picked = prReady, autopilot: boolean | "fight" = false) => {
    // No Jira issue for the branches: offer to create the task and subtasks first.
    const connected = Boolean(own.jira?.site && own.jira?.email && own.jira?.hasToken && !own.jira?.tokenUnreadable);
    const fresh = await jiraBeforePrs(f, picked, level, connected, concerts);
    if (!fresh) return;
    void loadJira();
    const keyOf = (repo: string) => fresh.subtasks[repo] ?? fresh.task;
    // Branches may have been renamed to carry their keys.
    const now = (await api.getState()).features.find((x) => x.id === f.id) ?? f;
    const repos = picked.map((r) => now.repos.find((x) => x.name === r.name) ?? r);
    let chat = props.chats.filter((c) => !c.repo).at(-1);
    if (!chat) {
      const made = await api.createChat(f.id);
      if (!made.ok) return void tell(made.error);
      chat = made.value;
    }
    const message = createPrsMessage(
      repos.map((r) => ({ repo: r.name, branch: r.branch, baseRef: r.baseRef, ...(keyOf(r.name) ? { jiraKey: keyOf(r.name) } : {}) })),
      draft,
      own.prInstructions,
    );
    if (autopilot) {
      const on = await api.startAutopilot(f.id, message, autopilot === "fight" ? { fight: true } : undefined);
      if (!on.ok) void tell(on.error);
      return;
    }
    const r = await api.send(chat.id, message);
    if (!r.ok) return void tell(r.error);
    openChat(chat.id);
  };
  const autoStart = toCreate && !f.archived && !f.autopilot && canAutopilot
    ? { label: "✈ Autopilot", title: "Create the PRs, then take them all the way: resolve conflicts, answer Copilot's and reviewers' comments, fix CI, and merge once every PR is cleared. It hands control back only if it gets stuck", onClick: () => void createPrs(false, toCreate, true) }
    : takeOff || undefined;
  const repoRow = (r: FeatureRepo, inline = false) => (
    <RepoRow
      key={r.name}
      inline={inline}
      feature={f}
      repo={r}
      chats={props.chats}
      jiraLevel={level}
      jiraKey={jira.subtasks[r.name] ?? jira.task}
      subtask={jira.subtasks[r.name]}
      hasTask={Boolean(jira.task)}
      jiraSite={site}
      jiraConcerts={concerts}
      prInstructions={own.prInstructions}
      ov={overview.ov?.repos.find((x) => x.name === r.name)}
      onChanged={() => void overview.reload()}
      hasChat={props.chats.some((c) => c.repo === r.name)}
      onChat={() => {
        openRepo(r.name, "chat");
        if (!props.chats.some((c) => c.repo === r.name)) setTimeout(() => dispatch(`breakOut:${r.name}`));
      }}
      onJiraChanged={() => void loadJira()}
      onAskedAgent={() => showChat(r.name)}
      onOpen={scopeRepo ? undefined : () => openRepo(r.name)}
    />
  );

  return (
    <div className={`ws-view ${featureTheme(f)}`.trim()}>
      <header className="ws-header">
        <div>
          <h1>
            <SongName name={f.name} />{" "}
            <FeatureTitle f={f} />
            <FeatureCost featureId={f.id} />
            {/* Always by the title: blinking while on autopilot, translucent while off; either way it opens the steps menu. */}
            {!f.archived && (f.autopilot || canAutopilot) && (
              <AutoStepsMenu
                featureId={f.id}
                autoSteps={f.autoSteps}
                passed={overview.ov ? autoStepsPassed(prRepos, f) : []}
                taken={f.autoTaken}
                start={autoStart}
                glyph={fighting ? "🥊" : "✈️"}
                className={`autopilot-head ${fighting ? "fight-mini" : f.autopilot ? "autopilot-mini" : "off"}`}
                title={
                  fighting
                    ? `Fighting Copilot and CI${f.autopilot?.waitingFor ? `: waiting for ${f.autopilot.waitingFor}` : ""}`
                    : f.autopilot
                      ? `On autopilot${f.autopilot.waitingFor ? `: waiting for ${f.autopilot.waitingFor}` : ""}`
                      : "Autopilot is off"
                }
              />
            )}
          </h1>
          {/* The feature's settings and links, on a row of their own under its name. */}
          <div className="feature-meta">
              <select
                className={`status-chip st-${f.status ?? "active"}`}
                value={f.status ?? "active"}
                disabled={f.archived}
                title="Status"
                onChange={(e) => void api.setFeatureDetails(f.id, { status: e.target.value as Feature["status"] })}
              >
                {FEATURE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {statusLabel(s)}
                  </option>
                ))}
              </select>{" "}
              {f.status === "waiting" && <WaitingFor f={f} />}
              <select
                className={`size-chip size-${sizeOf(f)}`}
                value={sizeOf(f)}
                disabled={f.archived}
                title={`${FEATURE_SIZES.find((s) => s.value === sizeOf(f))?.hint}${f.platforms?.length ? " (it has movements, so it stays a symphony)" : ""}`}
                onChange={async (e) => {
                  const r = await api.setFeatureDetails(f.id, { size: e.target.value as FeatureSize });
                  if (!r.ok) void tell(r.error);
                }}
              >
                {FEATURE_SIZES.map((s) => (
                  <option key={s.value} value={s.value} disabled={Boolean(f.platforms?.length) && s.value !== "symphony"} title={s.hint}>
                    {s.label}
                  </option>
                ))}
              </select>{" "}
              <ProfileChip f={f} profiles={config.config.agentProfiles?.length ? config.config.agentProfiles : DEFAULT_PROFILES} />
              <RevisionsChip f={f} repos={config.config.repos ?? []} />
              <QuotaResumesChip f={f} />
              {!f.archived && <OverlapChips featureId={f.id} open={(id) => dispatch(`openFeature:${id}`)} />}
              {lines.length > 0 && (
                <select
                  className={`line-chip${f.line ? "" : " none"}`}
                  value={f.line ?? ""}
                  disabled={f.archived}
                  title="The orchestra this feature is played by: only musicians (repos) in it (or in none) can join"
                  onChange={async (e) => {
                    const r = await api.setFeatureDetails(f.id, { line: e.target.value || null });
                    if (!r.ok) void tell(r.error);
                  }}
                >
                  <option value="">any orchestra</option>
                  {[...new Set([...lines, ...(f.line ? [f.line] : [])])].map((l) => (
                    <option key={l} value={l}>
                      {l} orchestra
                    </option>
                  ))}
                </select>
              )}
              {level !== "off" &&
                (jira.task ? (
                  <span className="jira-chip">
                    <JiraStatusChip j={overview.ov?.task ?? { key: jira.task }} site={site} />
                    <button
                      className="link"
                      title="Unlink the Jira task"
                      onClick={async () => {
                        if (!(await askConfirm(`Unlink ${jira.task}?`))) return;
                        reportAlignment(await api.setFeatureTask(f.id, null));
                        void loadJira();
                      }}
                    >
                      ×
                    </button>
                  </span>
                ) : (
                  <JiraChip
                    label="Jira task"
                    site={site}
                    onSet={async (key) => {
                      const task = key ? await taskKeyFor(key, f.title ?? "", f.line, f.jiraConcert) : key;
                      if (key && !task) return;
                      reportAlignment(await api.setFeatureTask(f.id, task));
                      void loadJira();
                      void overview.reload();
                    }}
                  />
                ))}
              {concerts.length > 0 && (
                <select
                  className={`line-chip${f.jiraConcert ? "" : " none"}`}
                  value={concerts.some((c) => c.name === f.jiraConcert) ? f.jiraConcert : ""}
                  disabled={f.archived}
                  title="The concert (a Jira filter or board) this feature's new Jira task and subtasks are made to match: its project, labels and fields"
                  onChange={async (e) => {
                    const r = await api.setFeatureConcert(f.id, e.target.value || null);
                    if (!r.ok) void tell(r.error);
                  }}
                >
                  <option value="">no concert</option>
                  {concerts.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} concert
                    </option>
                  ))}
                </select>
              )}
            <LinkedFeatures f={f} />
            <PlatformStrip f={f} ov={overview.ov} onNext={() => setNextPlatform(true)} />
          </div>
        </div>
        <div className="actions">
          {f.archived ? (
            <>
              <button onClick={props.onRestore}>Restore</button>
              <button className="danger" onClick={props.onArchive} title="Move it to the archive folder, or delete it">
                Archive or delete…
              </button>
            </>
          ) : (
            <>
              {failingCi.length > 0 && (
                <button
                  className="fix-ci"
                  onClick={() => void fixCi()}
                  title={`CI fails in ${failingCi.map((r) => repoLabel(r.name)).join(", ")}: ask the conductor (the feature's chat) to find out why and fix it`}
                >
                  Fix CI ({failingCi.length})
                </button>
              )}
              {canMergeAll && (
                <button
                  className="primary merge-ready"
                  disabled={merging}
                  onClick={() => void mergeAll(canMergeAll)}
                  title={`Every PR still to merge is cleared (checks and reviews done, no conflicts): merge ${canMergeAll.map(repoLabel).join(", ")}`}
                >
                  {merging ? "Merging…" : `✓ Merge PRs (${canMergeAll.length})`}
                </button>
              )}
              {f.autopilot && (
                <span
                  className={`autopilot-bar${fighting ? " fight-bar" : ""}`}
                  title={
                    fighting
                      ? `${f.autopilot.waitingFor ? `${autopilotWaitingTitle(f.autopilot)}\n\n` : ""}Fighting Copilot and CI since ${new Date(f.autopilot.since).toLocaleString()}: conflicts, failing CI and Copilot's comments are handled until a human can review; the PRs are then marked ready, never merged. Click 🥊 by the title to choose which steps it takes by itself`
                      : `${f.autopilot.waitingFor ? `${autopilotWaitingTitle(f.autopilot)}\n\n` : ""}On autopilot since ${new Date(f.autopilot.since).toLocaleString()}: its PRs are opened, kept up to date, revised and merged by themselves. Click ✈️ by the title to choose which steps it takes by itself`
                  }
                >
                  <span className="autopilot-what" aria-label={fighting ? "Fight" : "Autopilot"}>
                    {fighting ? "🥊" : <PlaneIcon />}
                    {f.autopilot.waitingKind ? <AutopilotWaiting a={f.autopilot} /> : f.autopilot.waitingFor ? "…" : ""}
                  </span>
                  {!fighting && f.autopilot.holds?.length ? <AutopilotHolds featureId={f.id} holds={f.autopilot.holds} /> : null}
                  <button onClick={() => void api.stopAutopilot(f.id)} aria-label="Manual control" title={`Manual control: turn ${fighting ? "the fight" : "autopilot"} off, the feature is yours again`}>
                    <HandIcon />
                  </button>
                </span>
              )}
              {autoStart && (
                <button className="primary autopilot-start" onClick={autoStart.onClick} title={autoStart.title} aria-label="Autopilot">
                  <PlaneIcon />
                </button>
              )}
              {toCreate && !f.archived && !f.autopilot && (
                <span
                  className="split-button"
                  title={`${canCreateAll ? "Every musician with changes can create a PR" : "Every musician with changes reported ready"}: ask the conductor (the feature's chat) to open a PR for ${toCreate.map((r) => repoLabel(r.name)).join(", ")}`}
                >
                  <button className="primary open-prs" onClick={() => void createPrs(false, toCreate)} aria-label={`Create PRs (${toCreate.length})`}>
                    <PullRequestIcon /> {toCreate.length}
                  </button>
                  <MenuButton
                    className="primary open-prs-more"
                    label="▾"
                    title="Other ways to open them"
                    align="right"
                    items={[
                      { label: "Create PRs", onClick: () => void createPrs(false, toCreate) },
                      { label: "Create draft PRs", onClick: () => void createPrs(true, toCreate) },
                      { label: "🥊 Create draft PRs and fight", onClick: () => void createPrs(true, toCreate, "fight") },
                    ]}
                  />
                </span>
              )}
              <button
                className="primary"
                onClick={() => setTab("run")}
                title={`${running > 0 ? `${running} program${running === 1 ? "" : "s"} running. ` : ""}The Run tab: start and stop each repo's programs (Cmd/Ctrl+R runs them all)`}
              >
                ▶{running > 0 ? ` ${running}` : ""}
              </button>
              {f.repos.length > 0 && (
                <button
                  onClick={async () => {
                    if (f.coda?.chatId && !(await askConfirm(`Coda already looked back over this feature (${f.coda.at.slice(0, 10)}). Run it again?`))) return;
                    const r = await api.runCoda(f.id);
                    if (r.ok) dispatch("openCoda");
                    else void tell(r.error);
                  }}
                  aria-label="Coda"
                  title={`Coda: look back over this feature's reviews, CI and chats for lessons for ${f.repos.map((r) => r.name).join(", ")}, in the background. Any worth keeping wait in the Coda view to learn or forget. It runs by itself once the PRs are merged.${f.coda ? `\nRan ${f.coda.at.slice(0, 10)}.` : ""}`}
                >
                  <CodaIcon />
                </button>
              )}
              <FeatureInfo f={f} />
              {props.chats.some((c) => c.featureId === f.id && hasTurns(c, f)) && (
                <button onClick={() => setForking(true)} title="A new feature as this one was after a turn of one of its chats: its worktrees and chats as they were then. This one stays as it is">
                  Fork…
                </button>
              )}
              <button className="danger" onClick={props.onArchive} title="Archive or delete the feature: closes its open PRs and deletes its branches" aria-label="Archive">
                <ArchiveIcon />
              </button>
            </>
          )}
        </div>
      </header>

      {!f.archived && allMerged(overview.ov) && (
        <MergedOffer f={f} prs={overview.ov!.repos.map((r) => r.pr!.number)} onArchive={props.onArchive} onNextPlatform={() => setNextPlatform(true)} />
      )}
      <LocalFilesOffer f={f} />
      {addingRepo && (
        <AddRepoDialog
          f={f}
          repos={missing}
          agent={props.chats.find((c) => c.featureId === f.id && !c.repo)?.agent ?? config.config.defaultAgent ?? "claude"}
          profiles={config.config.agentProfiles?.length ? config.config.agentProfiles : DEFAULT_PROFILES}
          onCancel={() => setAddingRepo(false)}
          onAdded={(repo) => {
            setAddingRepo(false);
            void loadJira();
            goTo(repo);
          }}
        />
      )}
      {forking && <ForkDialog f={f} chats={props.chats} onCancel={() => setForking(false)} />}
      {nextPlatform && (
        <NextPlatformDialog
          f={f}
          ov={overview.ov}
          hasTask={Boolean(jira.task) && level !== "off"}
          onCancel={() => setNextPlatform(false)}
          onDone={() => {
            setNextPlatform(false);
            void loadJira();
            void overview.reload();
          }}
        />
      )}

      <NeedsYou f={f} chats={props.chats} reported={reported} merged={new Set((overview.ov?.repos ?? []).filter((r) => r.pr?.state === "MERGED").map((r) => r.name))} onOpenChat={(id) => dispatch(`openChat:${id}`)} />

      <StackedTabs activeIndex={scopeRepo ? 1 + visibleRepos.findIndex((r) => r.name === scopeRepo.name) : 0}>
        <button
          key="feature"
          className={`scope-feature${scopeRepo ? "" : " active"}`}
          onClick={() => goTo()}
          title="What the musicians (repos) share: the conductor (the central chat), the plan, every program, the PRs, all activity"
        >
          Feature
          <AttentionDot chats={featureChats} />
          <BlessDot f={f} />
        </button>
        {visibleRepos.map((r) => {
          const n = diff.byRepo[r.name]?.files.length ?? 0;
          const rov = overview.ov?.repos.find((x) => x.name === r.name);
          return (
            <button key={r.name} className={scopeRepo?.name === r.name ? "active" : ""} onClick={() => goTo(r.name)} title={r.path}>
              {rov && <HealthDot r={rov} />}
              {repoLabel(r.name)}
              <AttentionDot chats={props.chats.filter((c) => c.repo === r.name)} />
              {rov?.pr &&
                (() => {
                  const pr = rov.pr;
                  const label = (
                    <>
                      #{pr.number}
                      {{ passing: "✓", failing: "✗", pending: "●", none: "" }[pr.checks.state]}
                    </>
                  );
                  // On the open tab the PR is a link to GitHub; on the others a click just opens the tab.
                  return scopeRepo?.name === r.name ? (
                    <a
                      href={pr.url}
                      className={`tab-pr link pr-${pr.state.toLowerCase()}`}
                      title={`Open PR #${pr.number} on GitHub: ${pr.title}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        void api.openUrl(pr.url);
                      }}
                    >
                      {label}
                    </a>
                  ) : (
                    <span className={`tab-pr pr-${pr.state.toLowerCase()}`} title={`PR #${pr.number}: ${pr.title}`}>
                      {label}
                    </span>
                  );
                })()}
              {rov &&
                (() => {
                  // How far its change has shipped: 🎼 release tagged, 🎧 in test (rehearsal), 🎭 in prod (on stage).
                  const d = repoDeploy(rov);
                  return d.reached ? (
                    <span className="tab-deploy" title={`Shipped as far as ${d.reached}:\n${d.lines.join("\n")}`}>
                      {stageEmoji(d.reached)}
                    </span>
                  ) : null;
                })()}
              {/* Once merged, the count of changed files says nothing new: the deploy mark takes its place. */}
              {n > 0 && rov?.pr?.state !== "MERGED" && (
                <span className="badge" title={`${n} changed file(s)`}>
                  {n}
                </span>
              )}
              {canQuickDrop({
                changes: diff.byRepo[r.name],
                error: diff.errors[r.name],
                pr: rov?.pr,
                overviewLoaded: Boolean(rov),
                archived: f.archived,
                busyChat: (() => {
                  const a = activityOf(props.chats.filter((c) => c.repo === r.name).map((c) => c.id));
                  return a.running || a.waiting > 0;
                })(),
              }) && (
                <span
                  className="tab-x link"
                  role="button"
                  aria-label={`Remove ${repoLabel(r.name)}`}
                  title={`Remove ${repoLabel(r.name)} from this feature (it has no changes)`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void quickDrop(r);
                  }}
                >
                  ×
                </span>
              )}
            </button>
          );
        })}
        {/* The "+" tab adds a repo: search, pick, and the model its chats start on. */}
        {!f.archived && missing.length > 0 && (
          <button key="add" className="scope-tab-add" title="Add a repo to this feature" onClick={() => setAddingRepo(true)}>
            +
          </button>
        )}
        {/* Which musicians (repos) to list: all, or those not yet recorded (merged), in rehearsal (test) or on stage (prod). */}
        {f.repos.length > 1 && (
          <label key="filter" className="repo-filter" title="Show only the repo tabs that have not reached this yet. The open tab always stays.">
            <select value={repoFilter} onChange={(e) => setRepoFilter(e.target.value as RepoFilter)} aria-label="Filter repo tabs">
              {REPO_FILTERS.map((o) => (
                <option key={o.id} value={o.id} title={o.title}>
                  {o.label}
                </option>
              ))}
            </select>
            <span className="repo-filter-count" title={`${visibleRepos.length} of ${f.repos.length} repo tabs shown`}>
              {visibleRepos.length}/{f.repos.length}
            </span>
          </label>
        )}
      </StackedTabs>

      <div className={`scope-panel ${scopeRepo ? "in-repo" : "in-feature"}`}>
        {scopeRepo ? (
          <>
            {/* The repo's state and actions on their own line, so the tab row stays tabs. */}
            <div className="repo-statusline">{repoRow(scopeRepo, true)}</div>
            <div className="view-tabs">
              {/* Open the repo in an app: first, before its Chat tab. */}
              {!f.archived && <OpenAppButton path={scopeRepo.path} what={repoLabel(scopeRepo.name)} align="left" />}
              <button className={repoTab === "chat" ? "active" : ""} onClick={() => setRepoTab("chat")}>
                Chat
                {(() => {
                  const n = props.chats.filter((c) => c.repo === scopeRepo.name).length;
                  return n > 0 ? <span className="badge">{n}</span> : null;
                })()}
                <AttentionDot chats={props.chats.filter((c) => c.repo === scopeRepo.name)} />
              </button>
              <button className={repoTab === "files" ? "active" : ""} onClick={() => setRepoTab("files")}>
                Files
              </button>
              <button className={repoTab === "changes" ? "active" : ""} onClick={() => setRepoTab("changes")}>
                Changes
                {(diff.byRepo[scopeRepo.name]?.files.length ?? 0) > 0 && <span className="badge">{diff.byRepo[scopeRepo.name]!.files.length}</span>}
                {(() => {
                  const n = props.comments.filter((c) => c.repo === scopeRepo.name && !c.resolved).length;
                  return n > 0 ? <span className="badge comments">💬{n}</span> : null;
                })()}
              </button>
              <button className={repoTab === "commits" ? "active" : ""} onClick={() => setRepoTab("commits")} title="The branch's commits: message, diff, link to GitHub">
                Commits
              </button>
              <button className={repoTab === "run" ? "active" : ""} onClick={() => setRepoTab("run")}>
                Run
                {(() => {
                  const n = runs.ov?.repos.find((r) => r.repo === scopeRepo.name)?.scripts.filter((x) => x.state === "running").length ?? 0;
                  return n > 0 ? <span className="badge ok">{n}</span> : null;
                })()}
              </button>
              {previews.map((p) => (
                <button
                  key={p.id}
                  className={shownPreview?.id === p.id ? "active" : ""}
                  title={`${p.label}'s page (${p.url}), shown inside Superconductor`}
                  onClick={() => {
                    setPreviewTarget({ repo: scopeRepo.name, id: p.id, url: picked?.id === p.id ? picked.url : p.url });
                    setRepoTab("preview");
                  }}
                >
                  {previews.length > 1 ? `Preview ${p.label}` : "Preview"}
                </button>
              ))}
              <button
                className={repoTab === "lessons" ? "active" : ""}
                onClick={() => setRepoTab("lessons")}
                title="Coda: what earlier work in this repo taught (kept on this machine only), told to every new chat in it; tweak them with the chat beside"
              >
                Lessons
                <AttentionDot chats={props.lessonsChats.filter((c) => c.repo === scopeRepo.name)} />
              </button>
            </div>
            <div className="view-panel">
              {repoTab === "files" && (
                <FilesView
                  key={scopeRepo.name}
                  f={f}
                  repo={scopeRepo}
                  changes={diff.byRepo[scopeRepo.name]}
                  onShowChange={(path) => {
                    setChangeFile(path);
                    setRepoTab("changes");
                  }}
                />
              )}
              {repoTab === "changes" && (
                <ChangesView
                  key={scopeRepo.name}
                  ws={f}
                  repo={scopeRepo}
                  unsent={unsent}
                  changes={diff.byRepo[scopeRepo.name]}
                  error={diff.errors[scopeRepo.name]}
                  comments={props.comments.filter((c) => c.repo === scopeRepo.name)}
                  refresh={diff.refresh}
                  selectedPath={changeFile}
                  onSendComments={async () => {
                    const chat = props.chats.filter((c) => c.repo === scopeRepo.name).at(-1) ?? activeChat(f, props.chats);
                    if (!chat) return;
                    const r = await api.sendComments(f.id, chat.id);
                    if (r.ok) showChat(chat.repo);
                    else void tell(r.error);
                  }}
                  pr={overview.ov?.repos.find((r) => r.name === scopeRepo.name)?.pr ?? null}
                  onPrChanged={() => void overview.refresh()}
                  onSendPrThreads={async (urls) => {
                    const chat = props.chats.filter((c) => c.repo === scopeRepo.name).at(-1) ?? activeChat(f, props.chats);
                    if (!chat) return;
                    const r = await api.sendPrThreads(f.id, scopeRepo.name, chat.id, urls);
                    if (r.ok) showChat(chat.repo);
                    else void tell(r.error);
                    void overview.refresh();
                  }}
                />
              )}
              {repoTab === "commits" && <CommitsView key={scopeRepo.name} ws={f} repo={scopeRepo} />}
              {repoTab === "chat" && (
                <ChatArea key={scopeRepo.name} ws={f} chats={repoChatTabs(props.chats, scopeRepo.name)} repo={scopeRepo.name} asking={props.asking} />
              )}
              {repoTab === "run" && <RunView f={f} ov={runs.ov} reload={runs.reload} onShow={drawer.show} only={scopeRepo.name} onPreview={props.remote ? undefined : openPreview} />}
              {repoTab === "preview" && shownPreview && previewUrl && <PagePreview key={`${scopeRepo.name}:${shownPreview.id}:${previewUrl}`} url={previewUrl} label={shownPreview.label} />}
              {repoTab === "lessons" && (
                <LessonsView key={scopeRepo.name} f={f} repo={scopeRepo.name} chat={props.lessonsChats.find((c) => c.repo === scopeRepo.name)} />
              )}
            </div>
          </>
        ) : (
          <>
            <div className="view-tabs">
              {/* Open the feature folder in an app: first, before its Chat tab. */}
              {!f.archived && <OpenAppButton path={f.folder} what="the feature folder" align="left" />}
              <button className={tab === "chat" ? "active" : ""} onClick={() => setTab("chat")}>
                Chat
                <AttentionDot chats={featureChats} />
                <BlessDot f={f} />
              </button>
              <button className={tab === "plan" ? "active" : ""} onClick={() => setTab("plan")}>
                Plan
                {docs && docs.progress.total > 0 && (
                  <span className="badge">
                    {docs.progress.done}/{docs.progress.total}
                  </span>
                )}
              </button>
              <button className={tab === "todo" ? "active" : ""} onClick={() => setTab("todo")} title="Steps for you to do by hand (migrations, secrets, settings)">
                To do
                {docs && docs.todos.some((t) => !t.done) && <span className="badge todo-badge">{docs.todos.filter((t) => !t.done).length}</span>}
              </button>
              <button className={tab === "artifacts" ? "active" : ""} onClick={() => setTab("artifacts")} title="What the agents made besides code: reports, analyses, diagrams, exports">
                Artifacts{artifacts.length > 0 && <span className="badge">{artifacts.length}</span>}
              </button>
              <button className={tab === "run" ? "active" : ""} onClick={() => setTab("run")}>
                Run{running > 0 && <span className="badge ok">{running}</span>}
              </button>
              <button className={tab === "prs" ? "active" : ""} onClick={() => setTab("prs")} title="Every musician (repo): its branch, PR, Jira and what to do next">
                Musicians
                {(() => {
                  const n = overview.ov?.repos.filter((r) => r.pr && (r.pr.state === "OPEN" || r.pr.state === "DRAFT")).length ?? 0;
                  return n > 0 ? <span className="badge">{n}</span> : null;
                })()}
              </button>
              {level !== "off" && (
                <button className={tab === "jira" ? "active" : ""} onClick={() => setTab("jira")} title="The feature's Jira task and each musician's (repo's) key, branches and PR">
                  Jira
                </button>
              )}
              <button className={tab === "activity" ? "active" : ""} onClick={() => setTab("activity")}>
                Activity
              </button>
            </div>

            <div className="view-panel">
              <ChatArea ws={f} chats={props.chats} hidden={tab !== "chat"} asking={props.asking} />
              {tab === "plan" && <PlanView f={f} docs={docs} reload={() => void reloadDocs()} />}
              {tab === "artifacts" && <ArtifactsView f={f} list={artifacts} />}
              {tab === "todo" && (
                <TodoView
                  f={f}
                  docs={docs}
                  chats={props.chats}
                  changes={diff.byRepo}
                  onOpenFile={openFile}
                  reload={() => void reloadDocs()}
                  onTold={(c) => (c.repo ? showChat(c.repo) : openChat(c.id))}
                />
              )}
              {tab === "run" && <RunView f={f} ov={runs.ov} reload={runs.reload} onShow={drawer.show} onPreview={props.remote ? undefined : openPreview} />}
              {tab === "prs" && (
                <div className="plan-view">
                  <PrTiles
                    ov={overview.ov}
                    loading={overview.loading}
                    refresh={() => void overview.refresh()}
                    featureId={f.archived ? undefined : f.id}
                    extra={!f.archived && prReady.length > 0 && (
                      <MenuButton
                        className="create-prs"
                        label={`Create PRs (${prReady.length}) ▾`}
                        title={`Ask the conductor (the feature's chat) to commit, push and open a PR for: ${prReady.map((r) => repoLabel(r.name)).join(", ")}`}
                        items={[
                          { label: `Create PRs for ${prReady.map((r) => repoLabel(r.name)).join(", ")}`, onClick: () => void createPrs(false) },
                          { label: "Create them as drafts", onClick: () => void createPrs(true) },
                        ]}
                      />
                    )}
                  />
                <div className="repos">
                  {f.repos.map((r) => repoRow(r))}
                  {!f.archived && missing.length > 0 && (
                    <div className="add-repo-row">
                      {/* The same dialog as the repo tabs' "+": pick the repo, and the branch or PR it starts from. */}
                      <button className="repo-chip add" onClick={() => setAddingRepo(true)}>
                        + Add a repo to this feature
                      </button>
                    </div>
                  )}
                  {(f.dropped ?? []).length > 0 && (
                    <div className="dropped-repos">
                      <div className="muted small">Dropped (archived): their branches are kept, to be revived here</div>
                      {[...(f.dropped ?? [])].reverse().map((d) => (
                        <div key={`${d.name}:${d.branch}`} className="dropped-repo">
                          <b>{repoLabel(d.name)}</b> <code>{d.branch}</code>
                          <span className="muted small">
                            dropped {d.droppedAt.slice(0, 10)}
                            {d.pr ? ` · PR #${d.pr}` : ""}
                          </span>
                          {!f.archived && !f.repos.some((r) => r.name === d.name) && (
                            <button
                              className="link"
                              onClick={() =>
                                void api.addRepoToFeature(f.id, d.name, { branch: d.branch, revive: true }).then((r) => {
                                  if (!r.ok) return void tell(r.error);
                                  void loadJira();
                                  goTo(d.name);
                                })
                              }
                            >
                              Revive
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                </div>
              )}
              {tab === "jira" && level !== "off" && (
                <JiraTab
                  f={f}
                  ov={overview.ov}
                  jira={jira}
                  site={site}
                  concerts={concerts}
                  onChanged={() => {
                    void loadJira();
                    void overview.refresh();
                  }}
                />
              )}
              {tab === "activity" && <ActivityView f={f} chats={props.chats} onOpenChat={openChat} />}
            </div>
          </>
        )}
      </div>
      <TerminalPanel
        ws={f}
        terminals={props.terminals}
        open={drawer.open}
        setOpen={drawer.setOpen}
        activeId={drawer.activeId}
        setActiveId={drawer.setActiveId}
      />
    </div>
  );
}

/** ⓘ in the header: folder, ports, setup and copied files per repo, created. */
function FeatureInfo({ f }: { f: Feature }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="info-wrap">
      <button className={open ? "active" : ""} title="Feature details: folder, ports, setup" onClick={() => setOpen(!open)}>
        ⓘ
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover info-popover">
            <div className="muted small">
              Ports {f.port}–{f.port + 99}
            </div>
            <dl className="facts">
              <dt>Folder</dt>
              <dd>
                <code>{f.folder}</code>
              </dd>
              {f.repos.map((r, i) => (
                <SetupFacts key={r.name} f={f} repo={r.name} setup={r.setup} port={f.port + 10 * i} path={r.path} copied={r.copied} />
              ))}
              <dt>Created</dt>
              <dd>{new Date(f.createdAt).toLocaleString()}</dd>
            </dl>
          </div>
        </>
      )}
    </span>
  );
}

/** Every branch is merged: offer to archive (once per set of PRs; "Not now" hides it until another PR is merged). */
function MergedOffer({ f, prs, onArchive, onNextPlatform }: { f: Feature; prs: number[]; onArchive: () => void; onNextPlatform: () => void }) {
  const key = `superconductor-merged-offer-${f.id}`;
  const value = [...prs].sort((a, b) => a - b).join(",");
  const [hidden, setHidden] = useState(() => localStorage.getItem(key) === value);
  if (hidden) return null;
  return (
    <div className="merged-offer">
      <span className="hdot h-merged" />
      <span>
        {f.repos.length === 1 ? "Its branch is merged." : `All ${f.repos.length} branches are merged.`} Archive the feature, or go on with its next movement?
        <span className="muted"> Its releases are still followed either way.</span>
      </span>
      <span className="spacer" />
      <button onClick={onNextPlatform} title="The next wave of this feature, as its next movement: new branches, the same chats, log and plan">
        Next movement…
      </button>
      <button className="primary" onClick={onArchive}>
        Archive…
      </button>
      <button
        onClick={() => {
          localStorage.setItem(key, value);
          setHidden(true);
        }}
      >
        Not now
      </button>
    </div>
  );
}

/**
 * A quiet "new version" hint: the checkout is newer than what runs, or GitHub has more (updateCount). One button:
 * restart (now, after a confirm) while no agent is working, restart when idle while one is (running or queued, as
 * main counts them: the main process waits for none for 10 s, see startUpdate). While it waits, it says how many
 * are working and can be cancelled. While a peer on the radio is shown, it is the peer's: its version, and its
 * update and restart now (the window stays on it).
 */
function UpdateHint({ peer, onOpen }: { peer: boolean; onOpen: (w: WorkingChat) => void }) {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [run, setRun] = useState<UpdateRun | null>(null);
  // Chats at work here (main's count, the one the idle wait goes by): restart, or restart when idle.
  const [agents, setAgents] = useState(0);
  const activityVersion = useActivityVersion();
  const countAgents = () => {
    if (!peer) void api.agentsWorking().then(setAgents);
  };
  useEffect(countAgents, [activityVersion, run?.state]);
  // While it waits: which chats are working (main's list, Coda runs and lessons chats too), for the label's popover.
  const [list, setList] = useState<WorkingChat[] | null>(null);
  const [listOpen, setListOpen] = useState(false);
  // Fixed above the hint (the sidebar scrolls and clips): from the hint's place when it opened.
  const [listAt, setListAt] = useState<{ left: number; bottom: number }>({ left: 12, bottom: 80 });
  const wanted = !peer && (run?.state === "waiting" || agents > 0);
  useEffect(() => {
    if (wanted) void api.agentsWorkingList().then(setList);
  }, [wanted, listOpen, activityVersion, run?.working, agents]);
  useEffect(() => {
    if (!listOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setListOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listOpen]);
  // A failed check keeps what was known (a fetch that could not reach upstream answers ok, with a note).
  const lastFetch = useRef(0);
  const check = (fetch: boolean) => {
    if (fetch) lastFetch.current = Date.now();
    void api.checkForUpdate(fetch).then((r) => r.ok && setInfo(r.value));
  };
  useEffect(() => {
    check(true);
    // Coming back to the app (after sleep, say): ask upstream again once its answer is 5 minutes old.
    const onFocus = () => {
      check(Date.now() - lastFetch.current > 5 * 60_000);
      countAgents();
    };
    window.addEventListener("focus", onFocus);
    const t = setInterval(() => check(true), 30 * 60_000);
    // The peer shown came back (after its restart, say): its version again.
    const off = api.onRemoteReset(() => check(false));
    // An update when idle goes on in the main process: this hint follows it (and finds it again after a reload).
    if (!peer) void api.updateStatus().then(setRun);
    const offRun = peer
      ? () => {}
      : api.onUpdateRun((r) => {
          setRun(r);
          if (r?.state === "failed" && r.whenIdle) void tell(r.error);
        });
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(t);
      off();
      offRun();
    };
  }, []);
  if (!info) return null;
  const n = updateCount(info);
  const blocked = peer ? undefined : updateBlockedHint(info);
  if (blocked)
    return (
      <div className="update-hint update-blocked" title={[blocked.reason, "", ...info.commits.slice(0, 15)].join("\n")}>
        {blocked.label}
      </div>
    );
  if (n === 0) return null;
  // In a browser (Offstage's desktop layout) it is the instance itself, updated as a peer is: restarted at once.
  const away = peer && !inBrowser;
  const what = away ? "the peer shown" : "Superconductor";
  const commits = (n: number) => `${n} commit${n === 1 ? "" : "s"}`;
  const now = async () => {
    if (!(await askConfirm(`Update ${what} and restart it into the new version (${commits(n)})? Its running chats and programs are stopped.`))) return;
    setBusy(true);
    const r = await api.update(); // here: ok just before the restart; a peer: ok once it has restarted
    setBusy(false);
    if (!r.ok) void tell(r.error);
    else if (peer) check(false);
  };
  const title = [...(away ? ["On the peer shown:"] : []), ...[...info.commits, ...info.newer].slice(0, 15)].join("\n");
  if (peer || busy || run?.state === "running" || run?.state === "restarting")
    return (
      <button className="update-hint" disabled={busy || Boolean(run)} title={title} onClick={now}>
        {run?.state === "restarting" ? "Restarting…" : busy || run ? (away ? "Updating the peer…" : "Updating…") : `⬆ New version (${n}) · restart${away ? " the peer" : ""}`}
      </button>
    );
  const mode = updateHintMode(run, agents);
  if (mode === "restart")
    return (
      <button className="update-hint" title={title} onClick={now}>
        {`⬆ New version (${n}) · restart`}
      </button>
    );
  if (mode === "whenIdle")
    return (
      <button
        className="update-hint"
        title={`Update and restart once no agent has worked for 10 seconds (${agents} working now). Programs are stopped then.${list?.length ? `\n\n${workingListTitle(list)}` : ""}\n\n${title}`}
        onClick={() => void api.updateWhenIdle(true).then(setRun)}
      >
        {`⬆ New version (${n}) · restart when idle`}
      </button>
    );
  const working = run?.working ?? 0;
  const label = `⏳ Restarts when idle${working ? ` · ${working} agent${working === 1 ? "" : "s"} working` : ""}`;
  return (
    <div className="update-hint update-modes" title={title}>
      <button
        className="update-what"
        aria-expanded={listOpen}
        title={list?.length ? `${workingListTitle(list)}\n\nClick: which chats` : "Which chats are working"}
        onClick={(e) => {
          const r = (e.currentTarget.parentElement ?? e.currentTarget).getBoundingClientRect();
          setListAt({ left: r.left, bottom: window.innerHeight - r.top + 6 });
          setListOpen(!listOpen);
        }}
      >
        {label}
      </button>
      <button onClick={() => void api.updateWhenIdle(false).then(setRun)} title="Do not restart when idle after all">
        cancel
      </button>
      {listOpen && (
        <>
          <div className="popover-backdrop" onClick={() => setListOpen(false)} />
          <WorkingList
            list={list ?? []}
            at={listAt}
            onOpen={(w) => {
              setListOpen(false);
              onOpen(w);
            }}
          />
        </>
      )}
    </div>
  );
}

const WORKING_HEADINGS: Record<WorkingChat["concept"], string> = { music: "Music", wish: "Wishes", chat: "Chats", coda: "Coda ⌖" };
/** Which chat it is, in words: its repo's (labelled), a repo's lessons, or the central chat. */
const workingChatLabel = (w: WorkingChat) => (w.lessons ? `${w.repo ? repoLabel(w.repo) : ""} lessons`.trim() : w.repo ? `${repoLabel(w.repo)}'s chat` : w.concept === "chat" ? "chat" : "central chat");
/** The working chats as tooltip lines: song — title · which chat. */
function workingListTitle(list: WorkingChat[]): string {
  return list.map((w) => `${w.song}${w.title ? ` — ${w.title}` : ""} · ${workingChatLabel(w)}${w.queued ? " (queued)" : ""}`).join("\n");
}

/** The chats an update when idle waits on, by concept; a click opens one (Coda runs are never listed, so not those). */
function WorkingList({ list, at, onOpen }: { list: WorkingChat[]; at: { left: number; bottom: number }; onOpen: (w: WorkingChat) => void }) {
  return (
    <div className="popover working-popover" style={at}>
      {!list.length && <div className="muted small">No agent is working now.</div>}
      {WORKING_CONCEPTS.filter((c) => list.some((w) => w.concept === c)).map((c) => (
        <div key={c} className="working-group">
          <div className="working-heading">{WORKING_HEADINGS[c]}</div>
          {list
            .filter((w) => w.concept === c)
            .map((w) => {
              const body = (
                <>
                  <b>{w.song}</b>
                  <span>{w.title ?? ""}</span>
                  <span className="muted small">
                    {workingChatLabel(w)}
                    {w.queued ? " · queued" : ""}
                  </span>
                </>
              );
              return c === "coda" ? (
                <div key={w.chatId} className="bell-row working-row">
                  {body}
                </div>
              ) : (
                <button key={w.chatId} className="bell-row working-row" onClick={() => onOpen(w)}>
                  {body}
                </button>
              );
            })}
        </div>
      ))}
    </div>
  );
}

/** Only what waits for you: chats with a question or approval, repos that reported needs-input or blocked. */
function NeedsYou(props: { f: Feature; chats: Chat[]; reported: Record<string, LogEntry | undefined>; merged: Set<string>; onOpenChat: (id: string) => void }) {
  useActivityVersion();
  // The report (by its time) each repo was last asked about: a newer report enables the button again.
  const [askedAgain, setAskedAgain] = useState<Record<string, string>>({});
  const waiting = props.chats.filter((c) => activityOf([c.id]).waiting > 0);
  const stuck = Object.entries(props.reported).filter(([repo, e]) => e && (e.status === "needs-input" || (e.status === "blocked" && !props.merged.has(repo))));
  if (!waiting.length && !stuck.length) return null;
  return (
    <div className="needs-you">
      <b>Needs you:</b>
      {waiting.map((c) => (
        <button key={c.id} className="link" title={waitingText(chatLine(c.id))} onClick={() => props.onOpenChat(c.id)}>
          {c.repo ? `${repoLabel(c.repo)}'s chat` : c.title} is asking
          {chatLine(c.id).waitingFor ? `: ${chatLine(c.id).waitingFor!.replace(/^your answer: /, "")}` : ""}
        </button>
      ))}
      {stuck.map(([repo, e]) => {
        const chat = props.chats.filter((c) => c.repo === repo).at(-1);
        const asked = askedAgain[repo] === e!.at;
        const checkAgain = async () => {
          const target = defaultRepoChat(props.chats, repo);
          if (!target) return void tell(`${repoLabel(repo)} has no chat to ask.`);
          const r = await api.send(target.id, checkAgainMessage(repo, e!.status!, e!.text));
          if (!r.ok) return void tell(r.error);
          setAskedAgain((a) => ({ ...a, [repo]: e!.at }));
        };
        return (
          <span key={repo} className="needs-you-item">
            <button className="link" title={e!.text} onClick={() => chat && props.onOpenChat(chat.id)}>
              {repo}: {e!.status} — {e!.text.split("\n")[0].slice(0, 80)}
            </button>
            <button
              className="link"
              disabled={asked}
              onClick={() => void checkAgain()}
              title="Ask this repo's chat to check whether that still holds and report its current status; the warning goes away when it does"
            >
              {asked ? "asked…" : "check again"}
            </button>
          </span>
        );
      })}
    </div>
  );
}

/** A tab's chats that want the user: a dot, red when one is waiting for an answer; its tooltip names them. */
function AttentionDot({ chats }: { chats: Chat[] }) {
  useActivityVersion();
  const states = chats.map((c) => ({ title: chatName(c), state: attentionOf(c.id), waitingFor: chatLine(c.id).waitingFor }));
  const title = attentionTitle(states);
  if (!title) return null;
  const needs = states.some((s) => s.state === "needs");
  return <span className={`wants-dot${needs ? " needs" : ""}`} title={title} />;
}

/** A feature on autopilot waiting for the user to bless comments of others (core/autopilot.ts): a red dot, as for a chat that asks. */
function BlessDot({ f }: { f: Feature }) {
  const n = f.autopilot?.blessing;
  if (!n) return null;
  return <span className="wants-dot needs" title={`Waiting for you to bless ${n === 1 ? "a comment" : `${n} comments`} by others on the PRs: no agent reads them before (the ✋ beside the PR)`} />;
}

/** A chat's name in a tooltip: its title, or where it lives while it has none yet. */
function chatName(c: Chat): string {
  if (c.title && c.title !== "New chat") return c.title;
  return c.repo ? `${repoLabel(c.repo)}'s chat` : "feature chat";
}

/** What all the feature's chats used so far (Claude's cost, else tokens), by its title; fetched when shown and every 15 s. */
function FeatureCost({ featureId }: { featureId: string }) {
  const [text, setText] = useState("");
  useEffect(() => {
    let gone = false;
    const load = () => void api.featureUsage(featureId).then((u) => !gone && setText(usageText(u)));
    load();
    const t = setInterval(load, 15_000);
    return () => {
      gone = true;
      clearInterval(t);
    };
  }, [featureId]);
  return text ? <span className="feature-cost" title="What this feature's chats used so far: Claude's cost, or Copilot's tokens (it reports no money)">{text}</span> : null;
}

/** The feature's title, edited in place (click it). */
function FeatureTitle({ f, placeholder }: { f: Feature; placeholder?: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(f.title ?? "");
  useEffect(() => setText(f.title ?? ""), [f.title]);
  const save = () => {
    setEditing(false);
    if (text.trim() !== (f.title ?? "")) void api.setFeatureDetails(f.id, { title: text });
  };
  if (editing) {
    return (
      <input
        className="title-edit"
        autoFocus
        value={text}
        placeholder={placeholder ?? "What is this feature about?"}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") {
            setText(f.title ?? "");
            setEditing(false);
          }
        }}
      />
    );
  }
  return (
    <span className={`feature-title${f.title ? "" : " empty"}`} onClick={() => !f.archived && setEditing(true)} title={f.folder}>
      {f.title ? f.title : f.archived ? "" : "+ add a title"}
    </span>
  );
}

function SetupFacts(props: { f: Feature; repo: string; setup: string; port: number; path: string; copied?: string[] }) {
  const [log, setLog] = useState("");
  useEffect(() => {
    void api.setupLog(props.f.id, props.repo).then(setLog);
  }, [props.f.id, props.repo, props.setup]);
  return (
    <>
      <dt>{props.repo}</dt>
      <dd>
        <code>{props.path}</code> · DEVTOOLS_PORT <code>{props.port}</code> · setup{" "}
        {{ none: "not configured", running: "running…", ok: "done", failed: "failed" }[props.setup]}
        <div className="copied">
          <span className="muted">Local files from the main checkout:</span>{" "}
          {props.copied?.length ? props.copied.map((c) => <code key={c}>{c}</code>) : <span className="muted">none</span>}{" "}
          {!props.f.archived && (
            <button
              className="link"
              title="Copy them again from the main checkout, overwriting the feature's copies"
              onClick={async () => {
                if (!(await askConfirm(`Copy ${props.repo}'s local files from its main checkout again? Changed copies in the feature are overwritten.`))) return;
                const r = await api.copyLocalFilesAgain(props.f.id, props.repo);
                void tell(r.ok ? `Copied ${r.value.length} file(s)${r.value.length ? `:\n${r.value.join("\n")}` : "."}` : r.error);
              }}
            >
              ↻ copy again
            </button>
          )}
        </div>
        {log && <pre className="log">{log}</pre>}
      </dd>
    </>
  );
}

function Empty({ hasRepos, onNew }: { hasRepos: boolean; onNew: () => void }) {
  return (
    <div className="empty">
      <div className="empty-icon">🎼</div>
      <h1>Take your seats</h1>
      <p className="muted">
        {hasRepos
          ? "Start a feature: it is named after a song, and gets a folder and a worktree for each musician (repo) you pick."
          : "Add your repositories in Configure first."}
      </p>
      {hasRepos && (
        <button className="primary" onClick={onNew}>
          + Make music
        </button>
      )}
    </div>
  );
}

/**
 * At most how many times Superconductor revises a repo's PR by itself (answers Copilot's comments
 * and asks it again; fixes failing CI). Only shown when one of the feature's repos allows it.
 */
function RevisionsChip({ f, repos }: { f: Feature; repos: RepoEntry[] }) {
  const allowing = f.repos.filter((r) => {
    const e = repos.find((x) => x.name === r.name);
    return e?.autoCopilot || e?.autoCi;
  });
  if (!allowing.length) return null;
  const n = f.revisions ?? DEFAULT_REVISIONS;
  const what = (r: { name: string }) => {
    const e = repos.find((x) => x.name === r.name)!;
    return `${repoLabel(r.name)} (${[e.autoCopilot && "Copilot's comments", e.autoCi && "failing CI"].filter(Boolean).join(", ")})`;
  };
  const used = allowing
    .map((r) => {
      const st = f.revision?.[r.name];
      return st && (st.copilot || st.ci) ? `${repoLabel(r.name)}: ${[st.copilot && `${st.copilot} for Copilot`, st.ci && `${st.ci} for CI`].filter(Boolean).join(", ")}` : null;
    })
    .filter(Boolean);
  return (
    <select
      className={`profile-chip${n ? "" : " none"}`}
      value={n}
      disabled={f.archived}
      title={`Revise until good enough, at most this many times per repo: Superconductor asks the repo's chat to answer Copilot's unanswered comments (then asks Copilot again) or to fix failing CI, by itself.\nAllowed in ${allowing.map(what).join("; ")}.${used.length ? `\nUsed so far: ${used.join("; ")}.` : ""}`}
      onChange={async (e) => {
        const r = await api.setRevisions(f.id, Number(e.target.value));
        if (!r.ok) void tell(r.error);
      }}
    >
      <option value={0}>no revising</option>
      {[1, 2, 3, 4, 5, ...(n > 5 ? [n] : [])].map((k) => (
        <option key={k} value={k}>
          revise ≤ {k}×
        </option>
      ))}
    </select>
  );
}
