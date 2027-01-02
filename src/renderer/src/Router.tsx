// Which screen the main pane shows: the feature on screen (FeatureView, or a standalone chat), or one of the screens
// the sidebar's icons open. Each screen reads the slices of the state it needs from the store (store.ts) in its own
// route component, so a state push renders only the screen that shows what changed.
import { memo, Suspense, useCallback, useMemo } from "react";
import { chunks, lazyFrom } from "./chunks.ts";
import type { useAgentsOverview, useAuditions, useAutomations, useCoda, useTodoList } from "./screenData.ts";
import type { TodoNode } from "../../shared/todolist.ts";
import { runOfWish } from "../../shared/wishes.ts";
import { type ArchivedFeature, type ConfigInfo, type Feature, isChat, type StationVisit, type Terminal, type Wish } from "../../shared/types.ts";
import { Board } from "./Overview.tsx";
import type { Prefill } from "../../shared/prefill.ts";
import { FeatureView } from "./FeatureView.tsx";
import { StandaloneChatView } from "./StandaloneChat.tsx";
import { servesLine } from "../../shared/lines.ts";
import { appState, sameItems, useAppState, useRawState } from "./store.ts";
import { useSameItems } from "./stable.ts";

const api = window.superconductor;
/**
 * In a browser: Offstage's desktop layout on a tablet (webapi.ts). Like a peer shown over the radio, the machine
 * is elsewhere: its terminals, halls, radio and remote access stay there.
 */
const inBrowser = Boolean(api.browser);

// The screens off the first paint are chunks of their own (chunks.ts: loaded when the window is idle after its first
// paint, or when first opened); the feature screen, the sidebar and the Board (its Overview module serves the rows
// too) are in the main one.
const WishlistView = lazyFrom(chunks.chunk(() => import("./Wishlist.tsx")), (m) => m.WishlistView);
const PlanningScreen = lazyFrom(chunks.chunk(() => import("./Planning.tsx")), (m) => m.PlanningScreen);
const CodaScreen = lazyFrom(chunks.chunk(() => import("./Coda.tsx")), (m) => m.CodaScreen);
const TuningScreen = lazyFrom(chunks.chunk(() => import("./Tuning.tsx")), (m) => m.TuningScreen);
const AuditionsScreen = lazyFrom(chunks.chunk(() => import("./Auditions.tsx")), (m) => m.AuditionsScreen);
const AutomationsScreen = lazyFrom(chunks.chunk(() => import("./Automations.tsx")), (m) => m.AutomationsScreen);
const AgentsScreen = lazyFrom(chunks.chunk(() => import("./AgentsOverview.tsx")), (m) => m.AgentsScreen);
const TodoListScreen = lazyFrom(chunks.chunk(() => import("./TodoList.tsx")), (m) => m.TodoListScreen);
const DeckSetupScreen = lazyFrom(chunks.chunk(() => import("./DeckSetup.tsx")), (m) => m.DeckSetupScreen);
const UsageView = lazyFrom(chunks.chunk(() => import("./Usage.tsx")), (m) => m.UsageView);
const PlaybillView = lazyFrom(chunks.chunk(() => import("./Playbill.tsx")), (m) => m.PlaybillView);
const ArchivedView = lazyFrom(chunks.chunk(() => import("./Archived.tsx")), (m) => m.ArchivedView);
const RepertoireView = lazyFrom(chunks.chunk(() => import("./Repertoire.tsx")), (m) => m.RepertoireView);
const TimelineView = lazyFrom(chunks.chunk(() => import("./Timeline.tsx")), (m) => m.TimelineView);
const LinerNotesView = lazyFrom(chunks.chunk(() => import("./LinerNotes.tsx")), (m) => m.LinerNotesView);
/** Configure, loaded when first opened (App's first-run screen uses it too). */
export const Configure = lazyFrom(chunks.chunk(() => import("./Configure.tsx")), (m) => m.Configure);

export type Screen = "feature" | "configure" | "board" | "playbill" | "timeline" | "archived" | "repertoire" | "linernotes" | "wishlist" | "planning" | "coda" | "tuning" | "auditions" | "automations" | "todolist" | "agents" | "usage" | "deck";

/** What the screens ask of the rest of the window (App's handlers, kept stable: see stable.ts). */
export type RouterActions = {
  select(id: string): void;
  openChatAnywhere(featureId: string, chatId: string): void;
  /** Opens a feature that may be in another hall: a repo's Changes view, or a chat (else its central one). */
  openInHall(featureId: string, hall: string | undefined, at: { changes?: string; chat?: string }): void;
  showEnded(folder: string): void;
  showNotes(path: string | null): void;
  setNotesPath(path: string | null): void;
  setScreen(screen: Screen): void;
  turnTodoInto(kind: "chat" | "wish" | "music", n: TodoNode): void;
  loadConfig(): void;
  setFavouriteYear(y: number | null): void;
  /** Make music, plainly or on a Planning issue. */
  makeMusic(prefill?: Prefill): void;
  addWish(): void;
  wishlistLoaded(v: { wishes: Wish[]; repos: string[] }): void;
  promoteChat(f: Feature): void;
  retireChat(f: Feature, mode: "archive" | "delete"): void;
  archiveFeature(f: Feature): void;
  restoreFeature(f: Feature): void;
};

export function Router(props: {
  screen: Screen;
  /** The feature (or standalone chat) the feature screen shows, if any. */
  featureId: string | undefined;
  /** The orchestra the left pane is on: the Board's too. */
  orchestra: string | undefined;
  config: ConfigInfo;
  peerId: string | null;
  terminals: Terminal[];
  agentRows: ReturnType<typeof useAgentsOverview>;
  todo: ReturnType<typeof useTodoList>;
  coda: ReturnType<typeof useCoda>;
  auditions: ReturnType<typeof useAuditions>;
  automations: ReturnType<typeof useAutomations>;
  planningFresh: string[];
  wishesAdded: number;
  archivedVisits: StationVisit[];
  ended: ArchivedFeature[];
  openEnded: string | null;
  notesOf: Record<string, string>;
  notesPath: string | null;
  actions: RouterActions;
}) {
  const { screen, config, peerId, terminals, agentRows, todo, coda, auditions, planningFresh, wishesAdded, ended, openEnded, notesOf, notesPath } = props;
  const { select, openChatAnywhere, showEnded, setNotesPath, setScreen, turnTodoInto, loadConfig, makeMusic } = props.actions;
  const feature = useAppState((s) => s.features.find((f) => f.id === props.featureId));
  // A lazy screen shows nothing for the moment its chunk loads (a local file).
  return (
    <Suspense fallback={null}>
      {screen === "agents" ? (
        <AgentsScreen rows={agentRows} onOpen={(r) => (!r.hall.shown ? void api.switchHall(r.hall.id) : r.lessons ? select(r.featureId) : openChatAnywhere(r.featureId, r.chatId))} />
      ) : screen === "todolist" ? (
        <TodoListScreen list={todo.list} update={todo.update} onTransform={(k, n) => void turnTodoInto(k, n)} canWish={(config.config.repos ?? []).length > 0} onOpenFeature={select} onOpenArchived={showEnded} orchestras={Object.keys(config.config.lines ?? {})} />
      ) : screen === "coda" ? (
        <CodaScreen view={coda} />
      ) : screen === "auditions" ? (
        <AuditionsRoute auditions={auditions} onOpenFeature={select} />
      ) : screen === "automations" ? (
        <AutomationsScreen {...props.automations} config={config.config} onOpenFeature={props.actions.openInHall} onScreen={setScreen} />
      ) : screen === "tuning" ? (
        <TuningRoute config={config} onOpenFeature={select} />
      ) : screen === "planning" ? (
        <PlanningScreen
          fresh={planningFresh}
          onConfigure={() => {
            localStorage.setItem("superconductor-config-tab", "features"); // Configure opens on its Jira settings
            setScreen("configure");
          }}
          onMakeMusic={(p) => makeMusic(p)}
        />
      ) : screen === "wishlist" ? (
        <WishlistRoute config={config} reload={wishesAdded} actions={props.actions} />
      ) : screen === "repertoire" ? (
        <RepertoireRoute ended={ended} notesOf={notesOf} actions={props.actions} />
      ) : screen === "linernotes" ? (
        <LinerNotesView path={notesPath} onPath={setNotesPath} />
      ) : screen === "deck" ? (
        // A deck belongs to the machine it is plugged in to: not over the radio, nor in a browser.
        peerId || inBrowser ? (
          <p className="muted">A Stream Deck is set up in the window of the machine it is plugged in to.</p>
        ) : (
          <DeckSetupScreen
            onSettings={() => {
              localStorage.setItem("superconductor-config-tab", "deck");
              setScreen("configure");
            }}
          />
        )
      ) : screen === "usage" ? (
        <UsageView />
      ) : screen === "playbill" ? (
        <PlaybillView
          repos={config.config.repos ?? []}
          onOpenFeature={(f) => {
            if (appState().features.some((x) => x.id === f.id)) return select(f.id);
            const a = ended.find((x) => x.id === f.id);
            if (a) showEnded(a.folder);
          }}
        />
      ) : screen === "timeline" ? (
        <TimelineRoute config={config} archivedVisits={props.archivedVisits} ended={ended} actions={props.actions} />
      ) : screen === "archived" && ended.some((a) => a.folder === openEnded) ? (
        <ArchivedRoute key={openEnded} a={ended.find((a) => a.folder === openEnded)!} config={config} notes={notesOf[openEnded!]} actions={props.actions} />
      ) : screen === "board" ? (
        <BoardRoute orchestra={props.orchestra} onOpen={select} onNew={() => makeMusic()} />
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
        <StandaloneChatRoute key={feature.id} f={feature} terminals={terminals} actions={props.actions} />
      ) : feature ? (
        <FeatureRoute key={feature.id} f={feature} config={config} terminals={terminals} remote={Boolean(peerId) || inBrowser} actions={props.actions} />
      ) : (
        <Empty hasRepos={(config.config.repos ?? []).length > 0} onNew={() => makeMusic()} />
      )}
    </Suspense>
  );
}

/** Auditions lists the hidden audition chats too: the raw state's features and chats. */
function AuditionsRoute({ auditions, onOpenFeature }: { auditions: ReturnType<typeof useAuditions>; onOpenFeature: (id: string) => void }) {
  const features = useRawState((s) => s.features);
  const chats = useRawState((s) => s.chats);
  return <AuditionsScreen view={auditions.view} error={auditions.error} loading={auditions.loading} reload={auditions.reload} features={features} chats={chats} onOpenFeature={onOpenFeature} />;
}

function TuningRoute({ config, onOpenFeature }: { config: ConfigInfo; onOpenFeature: (id: string) => void }) {
  const features = useAppState((s) => s.features);
  return <TuningScreen repos={config.config.repos ?? []} features={features} onOpenFeature={onOpenFeature} />;
}

function WishlistRoute({ config, reload, actions }: { config: ConfigInfo; reload: number; actions: RouterActions }) {
  const wishRuns = useAppState((s) => s.wishRuns);
  return (
    <WishlistView
      repos={config.config.repos ?? []}
      onOpenFeature={actions.select}
      onAdd={() => actions.addWish()}
      reload={reload}
      featureOf={(w) => runOfWish(wishRuns ?? [], w)?.featureId}
      runOf={(w) => runOfWish(wishRuns ?? [], w)}
      onLoaded={(v) => actions.wishlistLoaded(v)}
    />
  );
}

function RepertoireRoute({ ended, notesOf, actions }: { ended: ArchivedFeature[]; notesOf: Record<string, string>; actions: RouterActions }) {
  const features = useAppState((s) => s.features);
  const { select, showEnded, showNotes } = actions;
  const archived = features.filter((f) => f.archived);
  return (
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
        ...features.flatMap((f) =>
          (f.dropped ?? []).map((d) => ({ key: `${f.id}:${d.name}:${d.branch}`, repo: d.name, branch: d.branch, date: d.droppedAt, ...(d.pr ? { pr: d.pr } : {}), feature: f.name, ...(f.title ? { title: f.title } : {}), featureArchived: f.archived, open: () => select(f.id) })),
        ),
        ...ended.flatMap((a) =>
          (a.dropped ?? []).map((d) => ({ key: `${a.folder}:${d.name}:${d.branch}`, repo: d.name, branch: d.branch, date: d.droppedAt, ...(d.pr ? { pr: d.pr } : {}), feature: a.name, ...(a.title ? { title: a.title } : {}), featureArchived: true, open: () => showEnded(a.folder) })),
        ),
      ]}
    />
  );
}

/** The timeline draws ended features moved out of the state file too (`archivedVisits`, loaded by App while it shows). */
function TimelineRoute({ config, archivedVisits, ended, actions }: { config: ConfigInfo; archivedVisits: StationVisit[]; ended: ArchivedFeature[]; actions: RouterActions }) {
  const features = useAppState((s) => s.features);
  const visits = useAppState((s) => s.visits);
  const timelineVisits = useMemo(() => {
    const live = new Set(visits.map((v) => v.featureId));
    return [...archivedVisits.filter((v) => !live.has(v.featureId)), ...visits];
  }, [archivedVisits, visits]);
  return (
    <TimelineView
      features={features}
      visits={timelineVisits}
      favourite={config.config.favouriteYear}
      onFavourite={(y) => actions.setFavouriteYear(y)}
      onOpen={actions.select}
      onOpenEnded={(id) => {
        const a = ended.find((x) => x.id === id);
        if (a) actions.showEnded(a.folder);
      }}
    />
  );
}

function ArchivedRoute({ a, config, notes, actions }: { a: ArchivedFeature; config: ConfigInfo; notes: string | undefined; actions: RouterActions }) {
  const continuedAs = useAppState((s) => s.features.find((f) => f.continuedFrom?.folder === a.folder));
  return <ArchivedView a={a} config={config.config} continuedAs={continuedAs} onNotes={notes ? () => actions.showNotes(notes) : undefined} onContinued={(f) => actions.select(f.id)} />;
}

function BoardRoute({ orchestra, onOpen, onNew }: { orchestra: string | undefined; onOpen: (id: string) => void; onNew: () => void }) {
  const features = useAppState((s) => s.features.filter((f) => !isChat(f) && servesLine(f, orchestra)), sameItems);
  const chats = useAppState((s) => s.chats);
  return <Board orchestra={orchestra} features={features} chats={chats} onOpen={onOpen} onNew={onNew} />;
}

function StandaloneChatRoute({ f, terminals, actions }: { f: Feature; terminals: Terminal[]; actions: RouterActions }) {
  const chats = useAppState((s) => s.chats.filter((c) => c.featureId === f.id), sameItems);
  return (
    <StandaloneChatView
      f={f}
      chats={chats}
      terminals={terminals.filter((t) => t.featureId === f.id)}
      onPromote={() => actions.promoteChat(f)}
      onRetire={(mode) => actions.retireChat(f, mode)}
    />
  );
}

/**
 * The feature on screen: its chats, comments, terminals and the chat a paused wish asks in, each read on its own, so
 * FeatureView (memoised) renders again only when one of them changes.
 */
const FeatureRoute = memo(function FeatureRoute({ f, config, terminals, remote, actions }: { f: Feature; config: ConfigInfo; terminals: Terminal[]; remote: boolean; actions: RouterActions }) {
  const chats = useAppState((s) => s.chats.filter((c) => c.featureId === f.id && !c.lessons), sameItems);
  const lessonsChats = useAppState((s) => s.chats.filter((c) => c.featureId === f.id && c.lessons), sameItems);
  const comments = useAppState((s) => s.comments.filter((c) => c.featureId === f.id), sameItems);
  // The wish run of the feature, while it is paused for the user here: the chat that asks.
  const asking = useAppState((s) => s.wishRuns?.find((r) => r.featureId === f.id && r.stage === "needs-human" && !r.handedOff)?.askingChatId);
  const mine = useSameItems(terminals.filter((t) => t.featureId === f.id));
  const onArchive = useCallback(() => actions.archiveFeature(f), [f, actions]);
  const onRestore = useCallback(() => actions.restoreFeature(f), [f, actions]);
  return <FeatureView feature={f} config={config} chats={chats} lessonsChats={lessonsChats} comments={comments} terminals={mine} asking={asking} remote={remote} onArchive={onArchive} onRestore={onRestore} />;
});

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
