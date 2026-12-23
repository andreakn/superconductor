// The phone layout's home: what waits for the user, then the tab picked (Music with the desktop's folders, Chats,
// Wishes, Todo, Auditions), what is muted, the look and the ways elsewhere.
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { auditionCount } from "../../../shared/auditions.ts";
import type { Chat } from "../../../shared/chat.ts";
import { folderClosed, PHONE_TAB_LABEL, PHONE_TABS, type PhoneLists, type PhoneTab, tabCount } from "../../../shared/offstage.ts";
import { ROOT, sumIn } from "../../../shared/sidebar.ts";
import { countOpen, type TodoNode } from "../../../shared/todolist.ts";
import { type ConfigView, type Feature, FEATURE_STATUSES, isChat } from "../../../shared/types.ts";
import { activityOf } from "../activity.ts";
import { AuditionsScreen } from "../Auditions.tsx";
import { tell } from "../Dialog.tsx";
import { LAYOUT_KEY, peerAt } from "../layout.ts";
import { LookPicker } from "../LookPicker.tsx";
import { overviewOf } from "../overviewCache.ts";
import { useOverview } from "../Overview.tsx";
import { RadioSwitcher } from "../Radio.tsx";
import type { useAuditions, useTodoList } from "../screenData.ts";
import { statusLabel, WorkingInd } from "../SidebarRows.tsx";
import { useRawState } from "../store.ts";
import { TodoListScreen } from "../TodoList.tsx";
import { UpdateHint } from "../UpdateHint.tsx";
import { pickHall, useOffstage } from "./hall.ts";
import { keep, useFolders } from "./kept.ts";
import { MuteButton, NextStep } from "./PhoneFeature.tsx";
import { ChatDot, ChatLine, FeatureHeading, labelOf, useSeen, WishLine } from "./parts.tsx";
import { go } from "./phoneNav.ts";
import { setMuted } from "./offstage.ts";

const api = window.superconductor;
const onPeer = Boolean(peerAt(location.pathname));
const FOLDERS = "sc-remote-folders";
const TODO_FOLDERS = "sc-remote-todo-folders";

export type HomeProps = {
  lists: PhoneLists;
  /** Every chat of the hall, for the muted ones' own. */
  mutedChats: Chat[];
  tab: PhoneTab;
  setTab: (t: PhoneTab) => void;
  wishesTab: boolean;
  config: ConfigView;
  todo: ReturnType<typeof useTodoList>;
  auditions: ReturnType<typeof useAuditions>;
  onWish: () => void;
  onRetire: (f: Feature) => void;
  onCloseChat: (f: Feature) => void;
};

const running = (id: string) => activityOf([id]).running;
const waiting = (id: string) => activityOf([id]).waiting > 0;
const chatsOf = (l: PhoneLists, f: Feature) => l.allChats.filter((c) => c.featureId === f.id);
const newestFirst = (fs: Feature[]) => [...fs].reverse();

/** A feature in Music or Wishes: its heading, its next step, the wishes that wait and its chats. What costs a call waits until it is in view. */
function FeatureGroup({ f, chats, p, rows }: { f: Feature; chats: Chat[]; p: HomeProps; rows: boolean }) {
  const { ref, seen } = useSeen();
  const { ov, reload } = useOverview(seen ? f : undefined);
  // What was read before, until it is read again: the list keeps its height when home shows again.
  const shown = ov ?? overviewOf(f.id) ?? null;
  return (
    <div className="ph-card ph-group" ref={ref}>
      <FeatureHeading f={f} chats={chats} ov={shown} cost={seen} />
      <NextStep f={f} chats={chats} config={p.config} ov={shown} reload={reload} onRetire={p.onRetire} />
      {p.lists.waitingWishes
        .filter((r) => r.featureId === f.id)
        .map((r) => (
          <WishLine key={r.key} r={r} short />
        ))}
      {rows && (chats.length ? chats.map((c) => <ChatLine key={c.id} c={c} />) : <p className="muted small">No chats.</p>)}
    </div>
  );
}

function Tree({ p }: { p: HomeProps }) {
  const { tree, features } = p.lists;
  const [open, setOpen] = useFolders(FOLDERS);
  const walk = (parent: string): ReactNode[] =>
    (tree.children[parent] ?? []).map((k) => {
      const id = k.slice(2);
      if (k.startsWith("f:")) {
        const f = features.find((x) => x.id === id);
        return f && <FeatureGroup key={k} f={f} chats={chatsOf(p.lists, f)} p={p} rows />;
      }
      const folder = tree.folders.find((d) => d.id === id);
      if (!folder) return null;
      const closed = folderClosed(open, id, tree.collapsed);
      const n = sumIn(tree, id, () => 1);
      return (
        <section key={k} className="ph-folder">
          <button className="ph-folder-name" aria-expanded={!closed} onClick={() => setOpen(id, closed)}>
            {closed ? "▸" : "▾"} {folder.name} <span className="muted">{n}</span>
          </button>
          {!closed && <div className="ph-folder-in">{tree.children[id]?.length ? walk(id) : <p className="muted small">Empty.</p>}</div>}
        </section>
      );
    });
  return <>{walk(ROOT)}</>;
}

/** What the marks in the lists mean, folded away. */
function Legend() {
  return (
    <details className="ph-fold">
      <summary>What the icons mean</summary>
      <div className="small ph-legend">
        <p>
          <span className="dot act-waiting" /> needs you · <span className="dot act-running" /> an agent works · <span className="dot setup-ok" /> idle
        </p>
        <p>
          {FEATURE_STATUSES.filter((s) => s !== "active").map((s) => (
            <span key={s} className={`status-mini st-${s}`}>
              {statusLabel(s)}
            </span>
          ))}{" "}
          its status, when it is not active
        </p>
        <p>✈️ on autopilot · 🥊 fighting Copilot and CI · ✋ comments of others to bless</p>
        <p>
          A PR (#12): <span className="pr-chip pr-open checks-none">open</span> <span className="pr-chip pr-draft checks-none">draft</span> <span className="pr-chip pr-merged checks-none">merged</span>{" "}
          <span className="pr-chip pr-closed checks-none">closed</span>, and its CI: ✓ passing · ✗ failing · ● running
        </p>
        <p>🟢 ready to merge · ⏳ waits for approval · ✋ changes requested · ⚠️ conflicts · 💬 open comments</p>
      </div>
    </details>
  );
}

/** The open wishes' count: asked of GitHub at most once a minute; none while it cannot be told. */
let wishCount: { n: number | null; at: number } = { n: null, at: 0 };
function WishBar({ onWish }: { onWish: () => void }) {
  const [n, setN] = useState(wishCount.n);
  useEffect(() => {
    if (Date.now() - wishCount.at < 60_000) return;
    wishCount = { ...wishCount, at: Date.now() };
    let alive = true;
    void api.wishes().then(
      (r) => {
        wishCount = { n: r.ok ? r.value.wishes.length : null, at: Date.now() };
        if (alive) setN(wishCount.n);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className="ph-two">
      <button onClick={() => go({ at: "wishlist" })}>🎵 Wishlist{n === null ? "" : ` · ${n} open`}</button>
      <button className="primary" onClick={onWish}>
        + Wish
      </button>
    </div>
  );
}

function Chats({ p }: { p: HomeProps }) {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    const r = await api.createStandaloneChat();
    setBusy(false);
    if (!r.ok) return void tell(r.error);
    const chat = await api.getState().then((s) => s.chats.find((c) => c.featureId === r.value.id));
    if (chat) go({ at: "chat", id: chat.id });
  };
  const list = newestFirst(p.lists.chats);
  return (
    <>
      <button className="primary ph-wide" disabled={busy} onClick={() => void start()}>
        {busy ? "Starting a chat…" : "+ New chat"}
      </button>
      {!list.length && <p className="muted">No chats yet. A chat is for thinking out loud before there is a feature.</p>}
      {list.map((f) => {
        const chats = chatsOf(p.lists, f);
        return (
          <div key={f.id} className="ph-chat">
            {chats[0] ? <ChatLine c={chats[0]} f={f} /> : <span className="ph-row muted">{labelOf(f)} · no chat</span>}
            <button className="ph-icon" aria-label={`Mute in Offstage: ${labelOf(f)}`} title="Mute in Offstage" onClick={() => void setMuted(f, true).then((r) => void (!r.ok && tell(r.error)))}>
              🔇
            </button>
            <button className="ph-icon" aria-label={`Archive or delete ${labelOf(f)}`} title="Archive or delete" onClick={() => p.onCloseChat(f)}>
              ✕
            </button>
          </div>
        );
      })}
    </>
  );
}

function Auditions({ p }: { p: HomeProps }) {
  // The hidden ones too: an audition's chat is shown beside its draft.
  const features = useRawState((s) => s.features);
  const chats = useRawState((s) => s.chats);
  return <AuditionsScreen {...p.auditions} features={features} chats={chats} onOpenFeature={(id) => go({ at: "feature", id })} />;
}

function Todo({ p }: { p: HomeProps }) {
  const [open, setOpen] = useFolders(TODO_FOLDERS);
  const closed = (n: TodoNode) => folderClosed(open, n.id, n.collapsed ? [n.id] : []);
  const nothing = () => {};
  return (
    <TodoListScreen
      list={p.todo.list}
      update={p.todo.update}
      onTransform={nothing}
      canWish={false}
      onOpenFeature={(id) => go({ at: "feature", id })}
      onOpenArchived={nothing}
      orchestras={[]}
      phone={{ closed, toggle: (n) => setOpen(n.id, closed(n)) }}
    />
  );
}

/** Muted in Offstage: in no list, count or badge above. */
function Muted({ fs, chats }: { fs: Feature[]; chats: Chat[] }) {
  if (!fs.length) return null;
  return (
    <details className="ph-fold">
      <summary>Muted ({fs.length})</summary>
      {fs.map((f) => {
        const chat = isChat(f) ? chats.find((c) => c.featureId === f.id) : undefined;
        return (
          <div key={f.id} className="ph-chat">
            <button className="ph-row" onClick={() => go(chat ? { at: "chat", id: chat.id } : { at: "feature", id: f.id })}>
              <span className="ph-text">
                <b>{labelOf(f)}</b>
                <span className="muted small">{isChat(f) ? "chat" : f.wish ? "wish" : "feature"}</span>
              </span>
            </button>
            <MuteButton f={f} />
          </div>
        );
      })}
    </details>
  );
}

function Tabs({ p }: { p: HomeProps }) {
  const { view } = p.auditions;
  const stats = (t: PhoneTab) => {
    if (t === "todo") return { n: countOpen(p.todo.list.nodes), working: 0, wants: 0 };
    if (t === "auditions") return { n: auditionCount(view?.list ?? null, view?.runs ?? [], view?.posted ?? [], view?.postponed ?? []), working: (view?.runs ?? []).filter((r) => r.stage === "auditioning").length, wants: 0 };
    return tabCount(p.lists, t, { running, waiting });
  };
  return (
    <nav className="ph-tabs" role="tablist">
      {PHONE_TABS.filter((t) => t !== "wishes" || p.wishesTab).map((t) => {
        const s = stats(t);
        const says = [PHONE_TAB_LABEL[t], String(s.n), s.working ? `${s.working} working` : "", s.wants ? `${s.wants} need you` : ""].filter(Boolean).join(", ");
        return (
          <button key={t} role="tab" aria-selected={p.tab === t} aria-label={says} className={p.tab === t ? "on" : ""} onClick={() => p.setTab(t)}>
            <span>{PHONE_TAB_LABEL[t]}</span>
            <span className="ph-marks">
              {s.n > 0 && <span className="muted">{s.n}</span>}
              {s.working > 0 && <span className="working-dot" />}
              {s.wants > 0 && <span className="ph-wants">{s.wants}</span>}
            </span>
          </button>
        );
      })}
    </nav>
  );
}

/** Where home was scrolled to, per tab: back on it, it is there again. */
const scrolls = new Map<PhoneTab, number>();

export function PhoneHome(p: HomeProps) {
  const { lists, tab } = p;
  const offstage = useOffstage();
  const main = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (main.current) main.current.scrollTop = scrolls.get(tab) ?? 0;
  }, [tab]);
  const asking = lists.allChats.filter((c) => waiting(c.id));
  const featureOf = (id: string) => [...lists.features, ...lists.chats, ...lists.wishes].find((f) => f.id === id);
  const needs = lists.waitingWishes.length + lists.toBless.length + asking.length;
  const works = (["features", "chats", "wishes"] as const).reduce((n, t) => n + tabCount(lists, t, { running, waiting }).working, 0);
  return (
    <>
      <header className="ph-bar ph-home">
        <div className="ph-title">
          <h1>Offstage {works > 0 && <WorkingInd n={works} noun="feature" />}</h1>
          <span className="muted small">{offstage?.host}</span>
        </div>
        <RadioSwitcher selected={null} onSelect={(id) => void api.radioSelect(id)} />
        {offstage && offstage.halls.length > 1 && (
          <select aria-label="Concert hall" title="The hall shown here: the desktop keeps its own" value={offstage.hall} onChange={(e) => pickHall(e.target.value)}>
            {offstage.halls.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        )}
        <button
          className="ph-desk"
          title="The desktop's own layout, for a tablet: every view of the desktop"
          onClick={() => {
            keep(LAYOUT_KEY, "desk");
            location.assign("../desk/");
          }}
        >
          🖥 Desktop layout
        </button>
      </header>
      <Tabs p={p} />
      <main className="ph-main" ref={main} onScroll={(e) => scrolls.set(tab, e.currentTarget.scrollTop)}>
        <UpdateHint peer onOpen={(w) => go({ at: "chat", id: w.chatId })} />
        {needs > 0 && (
          <section className="ph-needs">
            <h2 className="ph-section">Needs you</h2>
            {lists.waitingWishes.map((r) => (
              <WishLine key={r.key} r={r} />
            ))}
            {lists.toBless.map((f) => (
              <div key={f.id} className="ph-card">
                <FeatureHeading f={f} chats={chatsOf(lists, f)} ov={overviewOf(f.id)} cost={false} />
              </div>
            ))}
            {asking.map((c) => (
              <ChatLine key={c.id} c={c} f={featureOf(c.featureId)} />
            ))}
          </section>
        )}
        {tab === "features" && (
          <>
            <button className="primary ph-wide" onClick={() => go({ at: "newFeature" })}>
              + New feature
            </button>
            {!p.wishesTab && <WishBar onWish={p.onWish} />}
            {lists.features.length ? (
              <>
                <Legend />
                <Tree p={p} />
              </>
            ) : (
              <p className="muted">No live features.</p>
            )}
          </>
        )}
        {tab === "chats" && <Chats p={p} />}
        {tab === "wishes" && (
          <>
            <WishBar onWish={p.onWish} />
            {!lists.wishes.length && <p className="muted">No wishes being worked. Wishes picked up unsupervised show here while they are worked.</p>}
            {newestFirst(lists.wishes).map((f) => (
              <FeatureGroup key={f.id} f={f} chats={chatsOf(lists, f)} p={p} rows={false} />
            ))}
          </>
        )}
        {tab === "todo" && <Todo p={p} />}
        {tab === "auditions" && <Auditions p={p} />}
        {tab !== "todo" && tab !== "auditions" && <Muted fs={lists.muted} chats={p.mutedChats} />}
        <footer className="ph-foot">
          {onPeer ? (
            <p className="muted small">🎨 Look: set on that instance itself.</p>
          ) : (
            <details className="ph-fold">
              <summary>🎨 Look</summary>
              <p className="muted small">The desktop's look: its window and every Offstage page change with it.</p>
              <LookPicker />
            </details>
          )}
          <a href="../notes/index.html">Liner notes</a>
          {offstage?.device && <p className="muted small">Paired as {offstage.device}.</p>}
        </footer>
      </main>
    </>
  );
}
