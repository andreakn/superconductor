// The left pane: the instance, orchestra and hall switchers, the brand icons (screens), the Music / Chats / Wishes tabs with
// their rows, and the foot (Configure, the update hint, unsupervised work, remote access). The rows read their own
// slices of the state (SidebarRows.tsx), so a push that changes one feature renders that feature's row only.
import { snoozedNow } from "../../shared/snooze.ts";
import type { Dispatch, SetStateAction } from "react";
import { useEffect } from "react";
import { RemoteIndicator } from "./Remote.tsx";
import { HallSwitcher } from "./Halls.tsx";
import { OrchestraSwitcher, OthersHidden, type useOrchestra } from "./Orchestra.tsx";
import { servesLine } from "../../shared/lines.ts";
import { RadioSwitcher } from "./Radio.tsx";
import { TALLY_BUCKETS, tallyText, type WishTally } from "../../shared/wishes.ts";
import { type Pane, paneOf } from "../../shared/panes.ts";
import { featureLine, Inbox } from "./attentionUi.tsx";
import { UnsupervisedIndicator } from "./Unsupervised.tsx";
import { type ArchivedFeature, type ConfigInfo, type Feature, isChat, type RunSummary, type State } from "../../shared/types.ts";
import { activityOf, attentionOf, useActivityVersion } from "./activity.ts";
import { BackForward } from "./BackForward.tsx";
import { BrandIcons } from "./BrandIcons.tsx";
import { withoutHidden } from "./hiding.ts";
import { workingCount } from "../../shared/working.ts";
import { FeatureTree, type SidebarGroup } from "./Sidebar.tsx";
import { overviewOf } from "./overviewCache.ts";
import { NowPlaying } from "./NowPlaying.tsx";
import { PauseStrip } from "./Pause.tsx";
import { ChatRowOf, FeatureRowOf, WorkingInd } from "./SidebarRows.tsx";
import { UpdateHint } from "./UpdateHint.tsx";
import { shallowEqual, useAppState } from "./store.ts";
import { useDeckPart } from "./deckReport.ts";
import type { useAgentsOverview, useCoda } from "./screenData.ts";
import type { Screen } from "./Router.tsx";

const api = window.superconductor;
/**
 * In a browser: Offstage's desktop layout on a tablet (webapi.ts). Like a peer shown over the radio, the machine
 * is elsewhere: its terminals, halls, radio and remote access stay there.
 */
const inBrowser = Boolean(api.browser);

/**
 * The features the left pane lists: live ones (not archived, not being archived or deleted), by tab. With an
 * `orchestra`, the tabs hold its own and those in none; `live` is always all of them.
 */
export function liveLists(s: Pick<State, "features">, hiding: ReadonlySet<string>, wishesTab: boolean, orchestra?: string) {
  const live = withoutHidden(s.features, hiding).filter((f) => !f.archived);
  const shown = live.filter((f) => servesLine(f, orchestra));
  /** Live features, live standalone chats (features of kind "chat") and live wish features: one tab each in the left pane (wishes stay in Music without a Wishes tab). */
  const liveFeatures = shown.filter((f) => paneOf(f, wishesTab) === "features");
  const liveChats = shown.filter(isChat);
  const liveWishes = shown.filter((f) => paneOf(f, wishesTab) === "wishes");
  return { live, liveFeatures, liveChats, liveWishes };
}

/** What the left pane does to the rest of the window (App's handlers, kept stable: see stable.ts). */
export type SidebarActions = {
  showInstance(id: string | null): void;
  setPane(p: Pane): void;
  select(id: string): void;
  openChatAnywhere(featureId: string, chatId: string): void;
  openNextUnread(): void;
  openMainChat(f: Feature): void;
  /** A wish's row: the chat that asks when the wish is paused for the user, else its central chat. */
  openWishRow(f: Feature): void;
  newChat(): void;
  closeChat(f: Feature): void;
  showNotes(path: string | null): void;
};

export function AppSidebar(props: {
  config: ConfigInfo;
  screen: Screen;
  setScreen: Dispatch<SetStateAction<Screen>>;
  peerId: string | null;
  switchingTo: string | null | undefined;
  wishesTab: boolean;
  shownPane: Pane;
  sidebarGroup: SidebarGroup;
  setSidebarGroup: (g: SidebarGroup) => void;
  /** The feature (or chat) on the feature screen. */
  featureId: string | undefined;
  hiding: ReadonlySet<string>;
  /** The orchestra the lists are of, the Stream Deck's too. */
  orchestra: ReturnType<typeof useOrchestra>;
  runSummary: Record<string, RunSummary>;
  ended: ArchivedFeature[];
  tally: WishTally | null;
  planningNew: string[];
  coda: ReturnType<typeof useCoda>;
  tuningUrgent: number;
  auditionsWaiting: number;
  /** The rows of the Automations inbox. */
  automationsWaiting: number;
  agentRows: ReturnType<typeof useAgentsOverview>;
  heavyAgents: number;
  setCreating: (on: boolean) => void;
  setCreatingIn: (folderId: string | null) => void;
  setWishing: (on: boolean) => void;
  actions: SidebarActions;
}) {
  const { config, screen, setScreen, peerId, switchingTo, wishesTab, shownPane, sidebarGroup, setSidebarGroup, featureId, hiding, orchestra, runSummary, ended, tally, planningNew } = props;
  const { coda, tuningUrgent, auditionsWaiting, automationsWaiting, agentRows, heavyAgents, setCreating, setCreatingIn, setWishing } = props;
  const { showInstance, setPane, select, openChatAnywhere, openNextUnread, openMainChat, openWishRow, newChat, closeChat, showNotes } = props.actions;
  // The parts of the state the pane counts and lists (the rows read their own); a push that changes none of them does not render it.
  const state = useAppState((s) => ({ features: s.features, chats: s.chats, sidebar: s.sidebar, wishRuns: s.wishRuns }), shallowEqual);
  const activityVersion = useActivityVersion();

  // Chats that want the user: waiting for an answer, or finished unseen (in live features only).
  const liveChatList = state.chats.filter((c) => state.features.some((f) => f.id === c.featureId && !f.archived && !hiding.has(f.id)));
  // A snoozed feature's chats wait with it (shared/snooze.ts): not in the 🔔, the badge or the row's count.
  const snoozed = new Set(state.features.filter((f) => snoozedNow(f.snooze, Date.now())).map((f) => f.id));
  const attention = liveChatList.filter((c) => !snoozed.has(c.featureId) && attentionOf(c.id));
  // Dock/taskbar badge: how many; the 🔔 in the sidebar says which.
  useEffect(() => {
    const count = attention.length;
    api.setBadge(count);
  }, [activityVersion, state.chats, state.features]);

  const all = liveLists(state, hiding, wishesTab);
  const { liveFeatures, liveChats, liveWishes } = liveLists(state, hiding, wishesTab, orchestra.name);
  const archived = state.features.filter((f) => f.archived);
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

  // The same counts on the Stream Deck's keys for these screens.
  useDeckPart("counts", {
    planning: planningNew.length,
    coda: coda?.proposals.length ?? 0,
    tuning: tuningUrgent,
    auditions: auditionsWaiting,
    automations: automationsWaiting,
    agents: agentRows?.length ?? 0,
    wishlist: tally?.needsHuman ?? 0,
  });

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
  return (
      <aside className="sidebar">
        {/* In a browser: the other instances on the radio, each its own desktop layout (webapi.ts). */}
        <RadioSwitcher selected={peerId} switchingTo={switchingTo} onSelect={showInstance} />
        {!peerId && !inBrowser && <OrchestraSwitcher orchestra={orchestra} features={all.live} wants={(f) => wants(f) > 0} />}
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
                key: "automations",
                label: "Automations",
                title: `Automations: prompts that run by themselves on a schedule, and the inbox of what waits for you${automationsWaiting ? ` (${automationsWaiting} waiting)` : ""}`,
                active: screen === "automations",
                onClick: () => setScreen((s) => (s === "automations" ? "feature" : "automations")),
                icon: (
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M9 3h6l4 18H5Z M12 16l5-9.5 M6.3 15h11.4" />
                  </svg>
                ),
                ...(automationsWaiting > 0 ? { badge: <span className="bell-count planning-count">{automationsWaiting}</span>, badgeText: String(automationsWaiting) } : {}),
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
        <PauseStrip />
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
              <OthersHidden orchestra={orchestra} shown={liveWishes.length} all={all.liveWishes.length} what="wishes" />
              {all.liveWishes.length === 0 && <p className="muted small">No wishes being worked. Wishes picked up unsupervised show here while they are worked.</p>}
              {[...liveWishes].reverse().map((f) => (
                // A wish paused for the user is marked, and a click opens the chat that asks (openWishRow).
                <FeatureRowOf key={f.id} id={f.id} run={runSummary[f.id]} showPaused active={screen === "feature" && f.id === featureId} onOpen={openWishRow} />
              ))}
            </section>
          </>
        ) : shownPane === "chats" ? (
          <>
            <button className="new-feature" onClick={() => void newChat()} title="A chat in its own folder (Configure: Chats folder), named after a song; promote it to a feature when it turns into work">
              + New chat
            </button>
            <section className="repo chat-list">
              <OthersHidden orchestra={orchestra} shown={liveChats.length} all={all.liveChats.length} what="chats" />
              {all.liveChats.length === 0 && <p className="muted small">No chats yet. A chat is for thinking out loud before there is a feature: promote it when it becomes one.</p>}
              {[...liveChats].reverse().map((f) => (
                <ChatRowOf key={f.id} id={f.id} active={screen === "feature" && f.id === featureId} onOpen={openMainChat} onClose={closeChat} />
              ))}
            </section>
          </>
        ) : (
          <>
        <button className="new-feature" onClick={() => setCreating(true)}>
          + Make music
        </button>
        <section className="repo">
          <OthersHidden orchestra={orchestra} shown={liveFeatures.length} all={all.liveFeatures.length} what="music" />
          <FeatureTree
            sidebar={state.sidebar}
            features={all.liveFeatures}
            shown={(f) => servesLine(f, orchestra.name)}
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
              <FeatureRowOf id={f.id} run={runSummary[f.id]} active={screen === "feature" && f.id === featureId} onOpen={openMainChat} inStatusSection />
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
              // Back to Offstage's phone layout (it forgets this device's choice of the desktop one: layout.ts).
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
  );
}
