import { notifyingNow, quietNow } from "./quiet.ts";
import { snoozedNow } from "../../shared/snooze.ts";
import { Suspense, useEffect, useRef, useState } from "react";
import { useAgentsOverview, useAuditions, useAutomations, useCoda, useTodoList, useTuning } from "./screenData.ts";
import { urgentByRepo, urgentCount } from "../../shared/tuning.ts";
import { auditionCount } from "../../shared/auditions.ts";
import { isHeavy } from "../../shared/agentsview.ts";
import { localDay, markBecame, type TodoNode } from "../../shared/todolist.ts";
import { AddWish } from "./AddWish.tsx";
import { afterWish, type FailedWish, wishClosed, wishFailed, type WishForm } from "../../shared/wishsubmit.ts";
import { instanceSwitched, useInstanceEpoch } from "./instance.ts";
import { type WishTally, wishTally } from "../../shared/wishes.ts";
import { anyAutoHandled, type Pane, paneOf } from "../../shared/panes.ts";
import { nextUnreadKey } from "../../shared/attention.ts";
import { agentNameNow } from "./agents.ts";
import { type ArchivedFeature, type ConfigInfo, type Feature, type RunSummary, FEATURE_SIZES, isChat, type FeatureSize, type Result, type RetireMode, type StationVisit, type Terminal, type Wish } from "../../shared/types.ts";
import { nextUnreadEntry, onActivityNotice, readChat } from "./activity.ts";
import { rememberChat } from "./Chat.tsx";
import { dispatch, useCommand } from "./commands.ts";
import { WinSelectPopup } from "./WinSelect.tsx";
import { askChoice, askConfirm, DialogHost } from "./Dialog.tsx";
import { NewFeature } from "./NewFeature.tsx";
import type { Prefill } from "../../shared/prefill.ts";
import { restoreOwnLook, showLook } from "./prefs.ts";
import { places, useHistoryInput, useReportPlace, useRestorePlace } from "./viewHistory.ts";
import { repoLabel, setRepoLabels } from "./labels.ts";
import { notifySound } from "./sounds.ts";
import { RetireDialog } from "./Retire.tsx";
import { hide, retireReport, unhide } from "./hiding.ts";
import { appState, setAppState, share, useAppState, useRawState } from "./store.ts";
import { useStable } from "./stable.ts";
import { preloadWhenIdle } from "./chunks.ts";
import { AppSidebar, liveLists } from "./AppSidebar.tsx";
import { useOrchestra } from "./Orchestra.tsx";
import { Configure, Router, type Screen } from "./Router.tsx";
import { expireFailure } from "./failureBanner.ts";
import { featureOrder, normalize, placeInFolder } from "../../shared/sidebar.ts";
import { stageReached } from "../../shared/stages.ts";
import { type SidebarGroup } from "./Sidebar.tsx";
import { useTerminals } from "./Terminals.tsx";
import { nameLabel } from "../../shared/songs.ts";
import { ErrorBoundary } from "./ErrorBoundary.tsx";
import { SpeechLayer } from "./SpeechLayer.tsx";
import { promptFromDeck, scrollShown, useDeckPart } from "./deckReport.ts";


const api = window.superconductor;
/**
 * In a browser: Offstage's desktop layout on a tablet (webapi.ts). Like a peer shown over the radio, the machine
 * is elsewhere: its terminals, halls, radio and remote access stay there.
 */
const inBrowser = Boolean(api.browser);

export function App() {
  const terminals = useTerminals();
  const runSummary = useRunSummary(terminals);
  // The instance's state lives in the store (store.ts): pushes and fetches go there (setAppState), and each part of
  // the window reads its own slices there. App reads only what it decides by, so a push does not render it again.
  const codaRunsKey = useRawState((s) =>
    s.features
      .filter((f) => f.codaFor)
      .map((f) => f.id)
      .join(","),
  );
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
  const visitsKey = useRawState((s) => `${s.visits.length}:${s.visits[0]?.featureId ?? ""}`);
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
        if (s) setAppState(s);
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
    const f = appState().features.find((x) => x.id === id);
    if (f) setPane(paneOf(f, wishesTabRef.current));
  };
  /** Opens a chat wherever it is: its feature, its repo's tab (or the feature's), its chat tab. */
  const openChatAnywhere = (featureId: string, chatId: string) => {
    select(featureId);
    setTimeout(() => dispatch(`openChat:${chatId}`), 50);
  };
  /** Opens a feature on a repo's Changes view, or in a chat, switching to its hall first when another is shown (that loads the window again). */
  const openInHall = (featureId: string, hall: string | undefined, at: { changes?: string; chat?: string }) => {
    // Remembered before it mounts, so it opens there.
    localStorage.setItem(`superconductor-scope-${featureId}`, at.changes ?? "feature");
    if (at.changes) localStorage.setItem("superconductor-repo-tab", "changes");
    if (appState().features.some((f) => f.id === featureId)) return at.chat ? openChatAnywhere(featureId, at.chat) : select(featureId);
    if (!hall) return;
    localStorage.setItem("superconductor-selected", featureId);
    if (at.chat) rememberChat({ id: featureId }, at.chat);
    void api.switchHall(hall);
  };
  /**
   * "Next unread" (the inbox): the most urgent unread attention event's chat, opened as the bell opens one (so Back
   * returns to where the user was). Says so when nothing is unread.
   */
  const openNextUnread = () => {
    const s = appState();
    const live = new Set(s.chats.filter((c) => s.features.some((f) => f.id === c.featureId && !f.archived)).map((c) => c.id));
    const e = nextUnreadEntry((id) => live.has(id));
    const c = e && s.chats.find((x) => x.id === e.chatId);
    if (!c) {
      setNotice("Nothing unread.");
      setTimeout(() => setNotice((n) => (n === "Nothing unread." ? null : n)), 4_000);
      return;
    }
    readChat(c.id);
    openChatAnywhere(c.featureId, c.id);
  };
  /** The wish run of a feature, while it is paused for the user here. */
  const pausedWish = (featureId: string) => appState().wishRuns?.find((r) => r.featureId === featureId && r.stage === "needs-human" && !r.handedOff);
  /** A feature picked in the left pane: its central chat (the conductor), whatever repo or tab was open in it before. */
  const openMainChat = (f: Feature) => {
    const chats = appState().chats.filter((c) => c.featureId === f.id);
    const main = chats.find((c) => !c.repo) ?? chats[0];
    // Remembered before it mounts, so it opens there rather than switching after.
    localStorage.setItem(`superconductor-scope-${f.id}`, "feature");
    if (main) rememberChat(f, main.id);
    select(f.id);
    setTimeout(() => dispatch(`mainChat:${f.id}`), 50);
  };
  // A feature's key on the Stream Deck: at the chat that asks, else as its row in the left pane opens it. From a peer
  // on the radio, this instance is shown again first.
  useDeckPart("peer", Boolean(peerId));
  const deckWaits = useRef<{ id: string; hall?: string; chat?: string } | null>(null);
  const openFromDeck = (d: { id: string; hall?: string; chat?: string }) => {
    if (peerId) {
      deckWaits.current = d;
      return showInstance(null);
    }
    const f = appState().features.find((x) => x.id === d.id);
    if (!f) return openInHall(d.id, d.hall, d.chat ? { chat: d.chat } : {});
    if (d.chat) openChatAnywhere(d.id, d.chat);
    else openMainChat(f);
  };
  useEffect(() => {
    const d = deckWaits.current;
    if (peerId || !d) return;
    deckWaits.current = null;
    openFromDeck(d);
  }, [peerId]);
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
  const visitCount = useAppState((s) => s.visits.length);
  const featureCount = useAppState((s) => s.features.length);
  useEffect(() => void api.archivedFeatures().then(setEnded), [visitCount, featureCount, epoch]);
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

  const loadConfig = () =>
    api.config().then((c) => {
      setRepoLabels(c.config.repos);
      setConfig(c);
    });
  useEffect(() => {
    void api.getState().then(setAppState);
    void loadConfig();
    // While switching instance, the new one's state waits for the switch to be done (showInstance sets it with the rest).
    return api.onStateChanged((s) => switchingRef.current === undefined && setAppState(s));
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
        void api.getState().then(setAppState);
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
  useEffect(
    () =>
      onActivityNotice(({ chatId, kind, what, body }) => {
        const s = appState();
        const chat = s.chats.find((c) => c.id === chatId);
        const f = chat && s.features.find((x) => x.id === chat.featureId);
        // Quiet hours hold every sound and notification; a snoozed feature's finished turns too (a new question wakes it).
        if (quietNow() || (kind === "done" && f && snoozedNow(f.snooze, Date.now()))) return;
        // A wish worked unsupervised finishes a step now and then: that is progress, not a call for you.
        notifySound(kind === "done" && f?.wish ? "progress" : kind);
        if (!notifyingNow() || document.hasFocus()) return;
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
        if (!notifyingNow()) return;
        const what = `${nameLabel(n.station)}${n.title ? ` (${n.title})` : ""}`;
        const note = new Notification(`${what}: ${stageReached(n.stage)}`, {
          body: n.running
            ? `It runs in ${n.stage} (${n.repos === 1 ? "its repo" : `all ${n.repos} repos`}).`
            : `${n.repos === 1 ? "Its repo is" : `All ${n.repos} repos are`} tagged for ${n.stage}.`,
          silent: true,
        });
        note.onclick = () => {
          api.focusWindow();
          if (appState().features.some((f) => f.id === n.featureId)) select(n.featureId);
        };
      }),
    [],
  );

  // A sketch (merged) or a piece (in prod) archived itself: say so, it is gone from the list.
  useEffect(
    () =>
      api.onAutoArchived((n) => {
        if (!notifyingNow()) return;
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
        if (!notifyingNow()) return;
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
        if (!notifyingNow()) return;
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
        if (!notifyingNow()) return;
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
        if (!notifyingNow()) return;
        const f = appState().features.find((x) => x.id === n.featureId);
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
        if (!notifyingNow()) return;
        const what = `${nameLabel(n.station)} · ${repoLabel(n.repo)}`;
        const note = new Notification(`${what}: ${n.kind === "usedUp" ? "no revisions left" : "revising"}`, { body: n.text, silent: n.kind !== "usedUp" });
        note.onclick = () => {
          api.focusWindow();
          if (appState().features.some((f) => f.id === n.featureId)) select(n.featureId);
        };
      }),
    [],
  );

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

  const orchestra = useOrchestra(!peerId);
  const lastShown = useRef<{ id?: string; kind?: string }>({});
  // The feature on screen; when the remembered one is gone, the one shown in its place stays (another orchestra picked
  // here or on the deck only changes the lists), else the newest live feature (or chat).
  const featureId = useAppState((s) => {
    const { live, liveFeatures } = liveLists(s, hiding, wishesTab, orchestra.name);
    return (s.features.find((f) => f.id === selected && !hiding.has(f.id)) ?? live.find((f) => f.id === lastShown.current.id) ?? liveFeatures.at(-1) ?? live.at(-1))?.id;
  });
  // A chat promoted while on screen (by its own agent too, PromoteChat) leaves the Chats tab: follow it to the features.
  const shownKind = useAppState((s) => {
    const f = s.features.find((x) => x.id === featureId);
    return f ? (isChat(f) ? "chat" : "feature") : undefined;
  });
  useEffect(() => {
    const was = lastShown.current;
    lastShown.current = { id: featureId, kind: shownKind };
    const feature = appState().features.find((f) => f.id === featureId);
    if (feature && was.id === feature.id && was.kind === "chat" && shownKind === "feature") setPane(paneOf(feature, wishesTabRef.current));
  }, [featureId, shownKind]);
  // Back and forward (viewHistory.ts): the screen and the feature on it are App's part of the place; FeatureView and
  // ChatArea tell the rest.
  const shownDetail = screen === "archived" ? (openEnded ?? undefined) : screen === "linernotes" ? (notesPath ?? undefined) : undefined;
  useReportPlace("app", { screen, ...(shownDetail ? { detail: shownDetail } : {}), ...(screen === "feature" && featureId ? { feature: featureId } : {}) });
  useRestorePlace((p) => {
    if (p.screen === "feature" && p.feature) select(p.feature);
    else if (p.screen === "archived" && p.detail) showEnded(p.detail);
    else if (p.screen === "linernotes" && p.detail) showNotes(p.detail);
    else setScreen(p.screen as Screen);
  });
  // A feature or chat since ended or deleted, or in another hall or instance, is stepped over.
  const featureIds = useAppState((s) => s.features.filter((f) => !hiding.has(f.id)).map((f) => f.id).join(","));
  const endedFolders = ended.map((a) => a.folder).join(",");
  useEffect(() => {
    const ids = new Set(featureIds.split(","));
    const folders = new Set(endedFolders.split(","));
    places.setCheck((p) => (p.screen === "feature" ? !p.feature || ids.has(p.feature) : p.screen === "archived" ? !p.detail || folders.has(p.detail) : true));
  }, [featureIds, endedFolders]);
  useHistoryInput();
  // The parts loaded apart (screens, xterm) while their files are surely there: a build later replaces them (chunks.ts).
  useEffect(() => preloadWhenIdle(), []);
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
  const watchedId = useAppState((s) => {
    const feature = s.features.find((f) => f.id === featureId);
    return screen === "feature" && feature && !isChat(feature) && !feature.archived && !peerId ? feature.id : null;
  });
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
    const next = liveLists(appState(), hiding, wishesTab, orchestra.name).liveChats.filter((c) => c.id !== id).at(-1);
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
    const wasOpen = screen === "feature" && featureId === f.id;
    // A chat that was open gives way to the newest other chat; a feature to the usual fallback (the newest live one).
    if (wasOpen && isChat(f)) showNextChat(f.id);
    setHiding((ids) => hide(ids, f.id));
    const show = async (outcome: Parameters<typeof retireReport>[2]) => {
      const report = retireReport(label, mode, outcome);
      // Wait for the state without it before the item may show again, so it never flashes back.
      if (!report.unhide) await api.getState().then(setAppState, () => undefined);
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
  useCommand((c) => {
    if (c === "settings" || c === "addRepo") setScreen((s) => (s === "configure" ? "feature" : "configure"));
    if (c === "speechSettings") {
      localStorage.setItem("superconductor-config-tab", "look");
      setScreen("configure");
    }
    if (c === "newFeature") setCreating(true);
    if (c === "addWish" && (config?.config.repos ?? []).length) setWishing(true);
    if (c.startsWith("openFeature:")) select(c.slice("openFeature:".length));
    if (c === "openCoda") setScreen("coda");
    if (c === "back" || c === "forward") places.go(c === "back" ? -1 : 1);
    if (c === "nextUnread") openNextUnread();
    if (c.startsWith("deckOpen:")) {
      const [id, hall, chat] = c.slice("deckOpen:".length).split("|");
      openFromDeck({ id, ...(hall ? { hall } : {}), ...(chat ? { chat } : {}) });
    }
    if (c.startsWith("deckScreen:")) {
      const to = c.slice("deckScreen:".length) as Screen;
      setScreen((s) => (s === to ? "feature" : to));
    }
    if (c.startsWith("deckScroll:")) scrollShown(Number(c.slice("deckScroll:".length)));
    if (c.startsWith("deckPrompt:") && screen === "feature" && !peerId) promptFromDeck(c.slice("deckPrompt:".length), featureId);
    if (c.startsWith("deckSay:")) setError(c.slice("deckSay:".length));
    if (c.startsWith("openEnded:")) showEnded(c.slice("openEnded:".length));
    // The chat on screen moved to another hall (its row is in the Chats tab): the newest other chat takes its place, as
    // when one is closed. A feature that moved falls back to the newest live one by itself.
    if (c.startsWith("moved:") && selected === c.slice("moved:".length) && shownPane === "chats") showNextChat(selected);
    if (c === "nextFeature" || c === "prevFeature") {
      // In the order the sidebar shows them: the Wishes tab's (newest first) when it is open, else Music's.
      const s = appState();
      const { liveFeatures, liveWishes } = liveLists(s, hiding, wishesTab, orchestra.name);
      const order = shownPane === "wishes" ? [...liveWishes].reverse().map((f) => f.id) : featureOrder(normalize(s.sidebar, liveFeatures), liveFeatures);
      if (!order.length) return;
      const i = order.indexOf(featureId ?? "");
      select(order[(i + (c === "nextFeature" ? 1 : -1) + order.length) % order.length]);
    }
  });

  // The Wishlist link's tally of open wishes (all orchestras, as the Wishlist shows under All). Each fetch is
  // one gh call per repo: on start, when a wish is added, when an unsupervised run changes stage, every 5 min.
  const repoCount = (config?.config.repos ?? []).length;
  // Tuning's count in the sidebar: the critical and high alerts of every repo (kept 30 min in the main process).
  const tuning = useTuning(repoCount > 0);
  const tuningUrgent = urgentCount(tuning);
  // Auditions' count: PRs requested of you or your teams waiting for a review, and reviews ready to post.
  const auditions = useAuditions(repoCount > 0);
  const auditionsWaiting = auditionCount(auditions.view?.list ?? null, auditions.view?.runs ?? [], auditions.view?.posted ?? [], auditions.view?.postponed ?? []);
  // For the Stream Deck, which says when these go up: only what is really known, so that nothing "goes up" by being read.
  const list = auditions.view?.list;
  useDeckPart("tallies", {
    planning: { all: planningNew.length },
    ...(list && !list.error ? { auditions: { all: auditionsWaiting } } : {}),
    ...(tuning ? { tuning: urgentByRepo(tuning) } : {}),
  });
  const automations = useAutomations();
  const stagesKey = useAppState((s) => (s.wishRuns ?? []).map((r) => `${r.repo}#${r.number}:${r.stage}`).join(","));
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

  /** A wish's row in the left pane: the chat that asks when the wish is paused for the user, else its central chat. */
  const openWishRow = (f: Feature) => {
    const paused = pausedWish(f.id);
    if (paused?.askingChatId) openChatAnywhere(f.id, paused.askingChatId);
    else openMainChat(f);
  };
  /** Make music: plainly, or on a Planning issue (its prefill). */
  const makeMusic = (p?: Prefill) => {
    if (p) setPrefill(p);
    setCreating(true);
  };
  const promoteChat = async (feature: Feature) => {
    const pick = await askChoice({
      title: "Promote to a feature",
      body: "The chat becomes the feature's central chat, in the same folder; add musicians (repos) to it as to any feature. How big is it?",
      input: { label: "Title", value: feature.title ?? "", placeholder: "What the feature is about (optional)" },
      buttons: FEATURE_SIZES.map((s) => ({ id: s.value, label: s.label, primary: s.value === "piece" })),
    });
    if (!pick) return;
    const f = await act("Promoting…", () => api.promoteChat(feature.id, { size: pick.id as FeatureSize, title: pick.value }));
    if (f) select(f.id);
  };
  const retireChat = async (feature: Feature, mode: RetireMode) => {
    const label = nameLabel(feature.name);
    if (!(await askConfirm(mode === "archive" ? `Archive the chat ${label}? Its folder and transcript go to the archive (the Repertoire).` : `Delete the chat ${label}? Its folder and transcript are thrown away.`, { danger: mode !== "archive" }))) return;
    retireInBackground(feature, mode);
  };
  // App's handlers for the sidebar and the screens: the same object at every render (stable.ts), calling the latest.
  const actions = useStable({
    showInstance,
    setPane,
    select,
    openChatAnywhere,
    openInHall,
    openNextUnread,
    openMainChat,
    openWishRow,
    newChat: () => void newChat(),
    closeChat: (f: Feature) => void closeChat(f),
    showNotes,
    showEnded,
    setNotesPath,
    setScreen: (s: Screen) => setScreen(s),
    turnTodoInto: (k: "chat" | "wish" | "music", n: TodoNode) => void turnTodoInto(k, n),
    loadConfig: () => void loadConfig(),
    setFavouriteYear: (y: number | null) => void api.setFavouriteYear(y).then(loadConfig),
    makeMusic,
    addWish: () => setWishing(true),
    wishlistLoaded: (v: { wishes: Wish[]; repos: string[] }) => {
      tallySeq.current++; // this answer is newer than any fetch still under way
      tallyFrom(v);
    },
    promoteChat: (f: Feature) => void promoteChat(f),
    retireChat: (f: Feature, mode: RetireMode) => void retireChat(f, mode),
    archiveFeature: (f: Feature) => setRetiring(f),
    restoreFeature: (f: Feature) => void act(`Restoring ${nameLabel(f.name)}…`, () => api.restoreFeature(f.id)),
  });
  // What the Add-a-wish dialog offers first (the feature on screen's repos) and the folder Make music makes in.
  const featureRepos = useAppState((s) => s.features.find((f) => f.id === featureId)?.repos);
  const creatingFolder = useAppState((s) => s.sidebar.folders.find((d) => d.id === creatingIn)?.name);

  if (!config) return null;
  if (config.firstRun) {
    return (
      <div className="app">
        <main className="main">
          <Suspense fallback={null}>
            <Configure onDone={() => void loadConfig()} />
          </Suspense>
        </main>
        <DialogHost />
      </div>
    );
  }

  return (
    <div className="app">
      <AppSidebar
        config={config}
        screen={screen}
        setScreen={setScreen}
        peerId={peerId}
        switchingTo={switchingTo}
        wishesTab={wishesTab}
        shownPane={shownPane}
        sidebarGroup={sidebarGroup}
        setSidebarGroup={setSidebarGroup}
        featureId={featureId}
        hiding={hiding}
        orchestra={orchestra}
        runSummary={runSummary}
        ended={ended}
        tally={tally}
        planningNew={planningNew}
        coda={coda}
        tuningUrgent={tuningUrgent}
        auditionsWaiting={auditionsWaiting}
        automationsWaiting={automations.view?.inbox.length ?? 0}
        agentRows={agentRows}
        heavyAgents={heavyAgents}
        setCreating={setCreating}
        setCreatingIn={setCreatingIn}
        setWishing={setWishing}
        actions={actions}
      />

      <main className="main">
        <ErrorBoundary pane="This view" resetKey={`${screen}:${featureId ?? ""}`}>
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
        <Router
          screen={screen}
          featureId={featureId}
          orchestra={orchestra.name}
          config={config}
          peerId={peerId}
          terminals={terminals}
          agentRows={agentRows}
          todo={todo}
          coda={coda}
          auditions={auditions}
          automations={automations}
          planningFresh={planningFresh}
          wishesAdded={wishesAdded}
          archivedVisits={archivedVisits}
          ended={ended}
          openEnded={openEnded}
          notesOf={notesOf}
          notesPath={notesPath}
          actions={actions}
        />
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
          prefer={screen === "feature" ? featureRepos?.map((r) => r.name) : undefined}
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
          folder={creatingFolder}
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
              void api.saveSidebar(placeInFolder(appState().sidebar, f.id, creatingIn));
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
      <SpeechLayer peer={Boolean(peerId)} />
      <WinSelectPopup />
    </div>
  );
}

/** Per feature, how many of its programs are running (refreshed when terminals change, and now and then). */
function useRunSummary(terminals: Terminal[]): Record<string, RunSummary> {
  const [summary, setSummary] = useState<Record<string, RunSummary>>({});
  const key = terminals.map((t) => `${t.id}:${t.exitCode ?? ""}`).join();
  useEffect(() => {
    // Kept the same object per feature while it is the same (store.ts share), so the rows' memo holds.
    const load = () => void api.runSummary().then((next) => setSummary((was) => share(was, next)));
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [key]);
  return summary;
}
