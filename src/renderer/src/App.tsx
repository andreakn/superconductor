import { useEffect, useMemo, useRef, useState } from "react";
import { WishlistView } from "./Wishlist.tsx";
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
import { runOfWish, TALLY_BUCKETS, tallyText, type WishTally, wishTally } from "../../shared/wishes.ts";
import { anyAutoHandled, type Pane, paneOf } from "../../shared/panes.ts";
import { nextUnreadKey } from "../../shared/attention.ts";
import { featureLine, Inbox } from "./attentionUi.tsx";
import { UnsupervisedIndicator } from "./Unsupervised.tsx";
import { agentNameNow } from "./agents.ts";
import { type ArchivedFeature, type ConfigInfo, type Feature, type RunSummary, FEATURE_SIZES, isChat, type FeatureSize, type Result, type RetireMode, type StationVisit, type Terminal, type Wish } from "../../shared/types.ts";
import { activityOf, attentionOf, nextUnreadEntry, onActivityNotice, readChat, useActivityVersion } from "./activity.ts";
import { rememberChat } from "./Chat.tsx";
import { dispatch, useCommand } from "./commands.ts";
import { Configure } from "./Configure.tsx";
import { WinSelectPopup } from "./WinSelect.tsx";
import { Board } from "./Overview.tsx";
import { askChoice, askConfirm, DialogHost } from "./Dialog.tsx";
import { NewFeature } from "./NewFeature.tsx";
import type { Prefill } from "../../shared/prefill.ts";
import { notificationsOn, restoreOwnLook, showLook } from "./prefs.ts";
import { TimelineView } from "./Timeline.tsx";
import { UsageView } from "./Usage.tsx";
import { PlaybillView } from "./Playbill.tsx";
import { BackForward } from "./BackForward.tsx";
import { BrandIcons } from "./BrandIcons.tsx";
import { ArchivedView } from "./Archived.tsx";
import { places, useHistoryInput, useReportPlace, useRestorePlace } from "./viewHistory.ts";
import { repoLabel, setRepoLabels } from "./labels.ts";
import { notifySound } from "./sounds.ts";
import { RetireDialog } from "./Retire.tsx";
import { hide, retireReport, unhide, withoutHidden } from "./hiding.ts";
import { setAppState, useAppState, useRawState } from "./store.ts";
import { expireFailure } from "./failureBanner.ts";
import { featureOrder, normalize, placeInFolder } from "../../shared/sidebar.ts";
import { workingCount } from "../../shared/working.ts";
import { stageReached } from "../../shared/stages.ts";
import { FeatureTree, type SidebarGroup } from "./Sidebar.tsx";
import { overviewOf } from "./overviewCache.ts";
import { useTerminals } from "./Terminals.tsx";
import { nameLabel } from "../../shared/songs.ts";
import { RepertoireView } from "./Repertoire.tsx";
import { LinerNotesView } from "./LinerNotes.tsx";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { NowPlaying } from "./NowPlaying.tsx";
import { ChatRow, FeatureRow, WorkingInd } from "./SidebarRows.tsx";
import { FeatureView } from "./FeatureView.tsx";
import { StandaloneChatView } from "./StandaloneChat.tsx";
import { UpdateHint } from "./UpdateHint.tsx";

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
