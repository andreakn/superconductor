import { type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { agentNameNow, useAgentChoices } from "./agents.ts";
import { layoutAt } from "./layout.ts";
import { isTouchOnly } from "./touch.ts";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { hasEffort,
  applyEvent,
  type Chat,
  type ChatCommand,
  type ChatItem,
  type ChatShow,
  type ChatView,
  currentActivity,
  type HiddenSteps,
  type McpSignIn,
  SHOW_ALL,
  shellEffects,
  visibleItems,
  EFFORTS,
  emptyView,
  type Agent,
  type ModelOption,
  MODES,
  type Question, splitAttachments, agentShortName } from "../../shared/chat.ts";
import { type Feature, isChat, type WishRun } from "../../shared/types.ts";
import type { SiteScope } from "../../shared/pageurls.ts";
import { pushDetails } from "../../shared/asks.ts";
import { wishHome, wishName } from "../../shared/wishes.ts";
import { heldElsewhere, isSlashCommand, lastReply, WISH_CHAT_TITLE, type WishMode, wishModeOf } from "../../shared/wishchat.ts";
import { activityOf, setVisibleChat, useActivityVersion } from "./activity.ts";
import { useReportPlace, useRestorePlace } from "./viewHistory.ts";
import { sameItems, useRawState } from "./store.ts";
import { cardDraftKey, drafts, useDraft } from "./drafts.ts";
import { nameLabel } from "../../shared/songs.ts";
import { dispatch, useCommand } from "./commands.ts";
import { setChatShow, useChatShow } from "./prefs.ts";
import { askConfirm, askText, tell } from "./Dialog.tsx";
import { MenuButton } from "./Menu.tsx";
import { repoLabel } from "./labels.ts";
import { PauseBanner } from "./Pause.tsx";
import { QuotaBanner } from "./Quota.tsx";
import { hasTurns, TurnsPanel } from "./Turns.tsx";
import { ModelOptions } from "./Profiles.tsx";
import { findKey, findMatches, findText, type FindMatch, locate, searchedKeys, step } from "./chatSearch.ts";
import { count, money, tokenSum, type TurnUsage, usageText } from "../../shared/linernotes.ts";

const api = window.superconductor;
/** Offstage's phone layout: its keyboard's Enter is a new line, and only the button sends. */
const onPhone = Boolean(api.browser) && layoutAt(location.pathname) === "phone";

const agentOf = (chat: Chat): Agent => chat.agent ?? "claude";
export const agentName = (chat: Chat) => agentNameNow(agentOf(chat));

/** Each agent's models, fetched once per window (Copilot's depend on the user's plan). */
const modelCache = new Map<Agent, Promise<ModelOption[]>>();
function useModels(agent: Agent): ModelOption[] {
  const [models, setModels] = useState<ModelOption[]>([]);
  useEffect(() => {
    let p = modelCache.get(agent);
    if (!p) {
      p = api.models(agent).then((r) => (r.ok ? r.value : []));
      modelCache.set(agent, p);
      void p.then((list) => list.length || modelCache.delete(agent)); // retry later if it failed
    }
    void p.then(setModels);
  }, [agent]);
  return models;
}

const activeKey = (ws: Pick<Feature, "id">) => `superconductor-chat-${ws.id}`;

/** The chat tab the user last had open in a feature. */
/** Makes a chat the one shown next time the feature's (or a repo's) chats are opened. */
export function rememberChat(ws: Pick<Feature, "id">, id: string, repo?: string): void {
  localStorage.setItem(repo ? `${activeKey(ws)}-${repo}` : activeKey(ws), id);
}

export function activeChat(ws: Feature, chats: Chat[]): Chat | undefined {
  return chats.find((c) => c.id === localStorage.getItem(activeKey(ws))) ?? chats.at(-1);
}

/** Tabs for a feature's chats, and the active chat below them. */
export function ChatArea({ ws, chats, hidden, repo, asking }: { ws: Feature; chats: Chat[]; hidden?: boolean; repo?: string; asking?: string }) {
  const key = repo ? `${activeKey(ws)}-${repo}` : activeKey(ws);
  const [activeId, setActiveId] = useState<string | null>(() => localStorage.getItem(key));
  // In a repo, its own chats come before the feature's central one (a tab there too).
  const active = chats.find((c) => c.id === activeId) ?? (repo ? (chats.filter((c) => c.repo === repo).at(-1) ?? chats[0]) : chats.at(-1));
  const creating = useRef(false);

  const select = (id: string) => {
    setActiveId(id);
    localStorage.setItem(key, id);
  };

  async function newChat(agent?: Agent) {
    if (creating.current) return;
    creating.current = true;
    const central = chats.filter((c) => !c.repo).at(-1);
    const r = await api.createChat(ws.id, agent ?? (central ? agentOf(central) : active ? agentOf(active) : undefined));
    creating.current = false;
    if (r.ok) select(r.value.id);
  }

  /** A chat of its own for one repo, in its worktree, with a task. */
  async function breakOut(repo: string) {
    const existing = chats.filter((c) => c.repo === repo).at(-1);
    if (existing) return select(existing.id);
    // Point at the repo's brief only when there is one; a blank feature has nothing to point at.
    const hasBrief = Boolean((await api.docs(ws.id).catch(() => null))?.repoBriefs[repo]?.trim());
    const task = await askText({
      title: `Break out a chat for ${repo}`,
      label: hasBrief
        ? "It works in the repo's worktree and has not seen the conductor's chat, so give it a task that stands alone."
        : `It works in the repo's worktree and has not seen the conductor's chat, and there is no brief for ${repo} yet: say what it should do, or start it empty and it asks you.`,
      value: hasBrief ? `Do your part of the feature, as described in briefs/${repo}.md.` : "",
      multiline: true,
      allowEmpty: !hasBrief,
      ok: "Start",
    });
    if (task === null) return;
    const r = await api.startRepoChat(ws.id, repo, task, active ? agentOf(active) : undefined);
    if (r.ok) select(r.value.id);
    else void tell(r.error);
  }

  // Every live feature has at least one chat (a repo's own chat is only made when asked for). A new
  // feature's first chat is made by the main process and arrives a moment after the feature, so wait
  // a little before making one: two would be made otherwise.
  useEffect(() => {
    if (repo || ws.archived || chats.length > 0) return;
    const t = setTimeout(() => void newChat(), 1500);
    return () => clearTimeout(t);
  }, [ws.id, ws.archived, chats.length]);

  // The chat on screen counts as read.
  useEffect(() => {
    setVisibleChat(hidden ? null : (active?.id ?? null));
    return () => setVisibleChat(null);
  }, [hidden, active?.id]);
  useActivityVersion();
  // The chat on screen is part of the place, for back and forward (viewHistory.ts).
  useReportPlace("chat", !hidden && active ? { feature: ws.id, chat: active.id } : null);
  useRestorePlace((p) => {
    if (p.chat && p.feature === ws.id && p.chat !== active?.id && chats.some((c) => c.id === p.chat)) select(p.chat);
  });

  useCommand((c) => {
    if (c === "newChat" && !ws.archived) void newChat();
    if (c.startsWith("breakOut:")) void breakOut(c.slice("breakOut:".length));
    if ((c === "nextChat" || c === "prevChat") && active && chats.length > 1) {
      const i = chats.findIndex((x) => x.id === active.id);
      select(chats[(i + (c === "nextChat" ? 1 : -1) + chats.length) % chats.length].id);
    }
    if (c.startsWith("selectChat:")) {
      const id = c.slice("selectChat:".length);
      if (chats.some((x) => x.id === id)) select(id);
    }
    if (c === "stopClaude" && active) void api.interrupt(active.id);
  });

  const agents = useAgentChoices();
  const plus = (
    <>
      {!ws.archived && repo && (
        <button className="tab-new" title={`A chat working in ${repo}/`} onClick={() => void breakOut(repo)}>
          +
        </button>
      )}
      {!ws.archived && !repo && (
        <MenuButton
          className="tab-new"
          title="New chat"
          label="+"
          items={[
            ...agents.map((a) => ({ label: `New ${a.label} chat (whole feature)`, onClick: () => void newChat(a.value) })),
            ...(ws.repos.length ? (["separator"] as const) : []),
            ...ws.repos.map((r) => ({
              label: chats.some((c) => c.repo === r.name) ? `${r.name}'s chat` : `Break out a chat for ${r.name}…`,
              title: `A chat working in ${r.name}/`,
              onClick: () => void breakOut(r.name),
            })),
          ]}
        />
      )}
    </>
  );
  // One chat needs no tab row: the "+" sits in the corner instead. A repo always has one, to show the central chat's tab.
  const single = !repo && chats.length <= 1;

  return (
    <div className={`chat-area${single ? " single" : ""}`} hidden={hidden}>
      {single ? (
        <div className="chat-corner">{plus}</div>
      ) : (
        <div className="tabs">
          {chats.map((c) => (
            <div
              key={c.id}
              className={`tab${c.id === active?.id ? " active" : ""}${repo && !c.repo ? " feature-chat" : ""}`}
              title={repo && !c.repo ? "The feature's central chat (the conductor): it sees every repo" : undefined}
              onClick={() => select(c.id)}
            >
              <TabState chatId={c.id} />
              {agentOf(c) !== "claude" && <span className="agent-chip">{agentName(c)}</span>}
              {c.repo ? (
                <span className="tab-title repo-tab" title={`Works in ${c.repo}/`}>
                  ⑂ {c.title}
                </span>
              ) : (
                <span className="tab-title">{c.title}</span>
              )}
              {c.id === asking && (
                <span className="wish-paused" title="Its request paused the wish: answer it here and the wish carries on where it was">
                  ⏸
                </span>
              )}
              {/* A repo's view never closes the feature's central chat. */}
              {!(repo && !c.repo) && (
                <button
                  className="tab-close"
                  title="Close chat"
                  onClick={(e) => {
                    e.stopPropagation();
                    void askConfirm(`Close "${c.title}"? Its transcript is deleted.`, { danger: true }).then((ok) => void (ok && api.removeChat(c.id)));
                  }}
                >
                  ×
                </button>
              )}
            </div>
          ))}
          {plus}
        </div>
      )}
      {active ? (
        <ChatPanel key={active.id} chat={active} ws={ws} />
      ) : repo && !ws.archived ? (
        <div className="chat-empty muted">
          <p>No chat works in {repoLabel(repo)} yet. The conductor, the feature's central chat (Feature → Chat), sees every repo.</p>
          <button className="primary" onClick={() => void breakOut(repo)}>
            Break out a chat for {repoLabel(repo)}…
          </button>
        </div>
      ) : (
        <div className="chat-empty muted">No chats.</div>
      )}
    </div>
  );
}

/** One chat on its own, without the tab row (a repo's lessons chat, in its Lessons tab). */
export function SingleChat({ chat, ws }: { chat: Chat; ws: Feature }) {
  useEffect(() => {
    setVisibleChat(chat.id);
    return () => setVisibleChat(null);
  }, [chat.id]);
  return (
    <div className="chat-area single">
      <ChatPanel key={chat.id} chat={chat} ws={ws} />
    </div>
  );
}

function TabState({ chatId }: { chatId: string }) {
  const a = activityOf([chatId]);
  if (a.waiting) return <span className="dot act-waiting" title="Needs you" />;
  if (a.running) return <span className="dot act-running" title="Working" />;
  if (a.unread) return <span className="dot act-unread" title="Done" />;
  return null;
}

function ChatPanel({ chat, ws }: { chat: Chat; ws: Feature }) {
  const [view, setView] = useState<ChatView>(emptyView);
  const scroller = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);
  // Scrolled up: offer a way back down (a wheel fighting streaming output is not the only way).
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  // How chatty: what is shown besides the conversation, and the turns opened to show all their steps.
  const show = useChatShow();
  const [openTurns, setOpenTurns] = useState<Set<string>>(new Set());
  const shown = visibleItems(view.items, view.running, show, openTurns);
  const doing = view.running ? currentActivity(view.items) : undefined;
  const draftShown = view.draft && (view.draft.kind === "text" || show.thinking);

  // A peer shown over the radio sent more events than this window caught: load the transcript again.
  const [reloads, setReloads] = useState(0);
  useEffect(() => api.onRemoteReset(() => setReloads((n) => n + 1)), []);
  useEffect(() => {
    // Events that arrive before the saved transcript are already in it; drop them.
    let loaded = false;
    const off = api.onChatEvent((id, e) => {
      if (id === chat.id && loaded) setView((v) => applyEvent(v, e));
    });
    void api.chatEvents(chat.id).then((events) => {
      loaded = true;
      setView(events.reduce(applyEvent, emptyView()));
    });
    return off;
  }, [chat.id, reloads]);

  const rel = (p: string) => (p.startsWith(ws.folder) ? p.slice(ws.folder.length + 1) || "." : p);

  // Only the items in view (and a few around them) are rendered, each measured (@tanstack/react-virtual); the list
  // sits below the transcript's top padding (`margin`), and its rows keep the transcript's 10px gap.
  const list = useRef<HTMLDivElement>(null);
  const [margin, setMargin] = useState(0);
  const virtualizer = useVirtualizer({
    count: shown.length,
    getScrollElement: () => scroller.current,
    estimateSize: (i) => estimateRow(shown[i]),
    getItemKey: (i) => rowKey(shown[i]),
    overscan: 6,
    gap: 10,
    scrollMargin: margin,
    // The exact height, not rounded: the rows then sit where the transcript's flex layout put them, to the subpixel.
    measureElement: (el, _entry, v) => {
      const key = (el as HTMLElement).dataset.row ?? "";
      // A row in a hidden tab measures 0: it keeps the height it had.
      if (!el.getClientRects().length) return v.itemSizeCache.get(key) ?? 80;
      if (!measured.current.has(key)) firstMeasured.current.add(key);
      measured.current.add(key);
      return el.getBoundingClientRect().height;
    },
  });
  // A row measured for the first time above the view (its estimate replaced) moves the scroll position by the
  // difference, so what is on screen stays put; a row that really changed size moves what is below it, as without
  // virtualising (the transcript has no scroll anchoring). Following the output, the panel keeps the bottom in view.
  const measured = useRef(new Set<string>());
  const firstMeasured = useRef(new Set<string>());
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (item, _delta, v) => firstMeasured.current.delete(String(item.key)) && item.start < (v.scrollOffset ?? 0);
  useLayoutEffect(() => {
    const el = scroller.current;
    const at = list.current && el ? list.current.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop : 0;
    if (at !== margin) setMargin(at);
  });
  const rows = virtualizer.getVirtualItems();
  const total = virtualizer.getTotalSize();
  // What the transcript last grew by: new output (followed while the user is at the bottom), or the user's own change.
  const growth = useRef<"output" | "user">("output");
  // The <details> opened in a row (a tool call, a thought) stay open when it scrolls out of view and back.
  const opened = useDetailsKept(scroller, () => (growth.current = "user"));

  // Find in the chat (Cmd+F). While it shows a match, new output does not scroll away from it.
  const agent = agentName(chat);
  const textOf = useItemText(chat.id, agent, rel);
  const find = useChatFind(scroller, shown, textOf, [view, show, openTurns], `${rows[0]?.index ?? 0}-${rows.at(-1)?.index ?? 0}:${total}`, (key) => {
    const i = shown.findIndex((x) => rowKey(x) === key);
    if (i >= 0) virtualizer.scrollToIndex(i, { align: "center" });
  }, () => (pinned.current = false));

  // The Stream Deck's dial from one of the user's messages to the next; past the last, the end of the chat.
  useCommand((c) => {
    const el = scroller.current;
    if (!c.startsWith("deckMessage:") || !el?.getClientRects().length) return;
    const by = Number(c.slice("deckMessage:".length));
    const mine = shown.flatMap((x, i) => (x.kind === "user" ? [i] : []));
    const top = virtualizer.getVirtualItems().find((r) => r.end > el.scrollTop + 4)?.index ?? 0;
    const to = by < 0 ? mine.findLast((i) => i < top) : mine.find((i) => i > top);
    pinned.current = to === undefined && by > 0;
    if (to !== undefined) virtualizer.scrollToIndex(to, { align: "start" });
    else if (by > 0) el.scrollTop = el.scrollHeight;
  });

  // Follow new output while the user is at the bottom, and the rows there as they are measured (their estimated
  // heights replaced). A change the user makes (opening a turn's steps or a tool call, Show while reading further up)
  // leaves the scroll position as it is until new output comes or the user scrolls to the bottom, as before.
  const lastView = useRef<ChatView | null>(null);
  useLayoutEffect(() => void (growth.current = "user"), [openTurns]);
  // Switching Show while following at the bottom stays at the bottom (decided with the user for #124: what lands at
  // the old offset depends on estimated heights once the transcript is virtualised); further up, the offset is kept.
  useLayoutEffect(() => void (pinned.current || (growth.current = "user")), [show]);
  useLayoutEffect(() => {
    const el = scroller.current;
    const fresh = lastView.current !== view;
    lastView.current = view;
    if (fresh) growth.current = "output";
    if (el && pinned.current && !find.holding && growth.current === "output") el.scrollTop = el.scrollHeight;
  }, [view, total]);
  const wish = useWishMode(ws);
  const [turnsOpen, setTurnsOpen] = useState(false);
  const turns = hasTurns(chat, ws);

  return (
    <div className="chat">
      {find.open && <FindBar find={find} />}
      <div
        className="messages"
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          // Scrolled to the bottom: following again, as its rows are measured too.
          if (pinned.current) growth.current = "output";
          const away = el.scrollHeight - el.scrollTop - el.clientHeight > 300;
          if (away !== awayFromLatest) setAwayFromLatest(away);
        }}
      >
        {view.items.length === 0 && !view.draft && (
          <div className="chat-hello muted">
            {chat.lessons && chat.repo ? (
              <>
                Ask {agentName(chat)} to reword, merge, add or retire {repoLabel(chat.repo)}'s lessons. It can read the repo to make them precise, but does not change it.
              </>
            ) : isChat(ws) ? (
              <>
                {agentName(chat)} works in <code>{ws.folder}</code>, a chat of its own. Promote it to a feature when it turns into work for musicians (repos).
              </>
            ) : (
              <>
                {agentName(chat)} works in <code>{ws.folder}</code>, with {ws.repos.map((r) => repoLabel(r.name)).join(", ") || "no musicians yet"}.
              </>
            )}
          </div>
        )}
        {shown.length > 0 && (
          <div ref={list} className="chat-rows" style={{ height: total }}>
            {rows.map((r) => {
              const item = shown[r.index];
              return (
                <div
                  key={r.key}
                  data-index={r.index}
                  data-row={r.key}
                  className="chat-row"
                  ref={(el) => {
                    virtualizer.measureElement(el);
                    opened.restore(el);
                  }}
                  style={{ top: r.start - margin }}
                >
                  {item.kind === "hidden" ? (
                    <button className="hidden-steps link" onClick={() => setOpenTurns(new Set(openTurns).add(item.turn))} title="Show this turn's steps">
                      {hiddenSummary(item)}
                    </button>
                  ) : (
                    <Item item={item} chatId={chat.id} agent={agent} rel={rel} />
                  )}
                </div>
              );
            })}
          </div>
        )}
        {draftShown &&
          view.draft &&
          (view.draft.kind === "text" ? (
            <div className="msg-text">
              <Markdown remarkPlugins={[remarkGfm]}>{view.draft.text}</Markdown>
            </div>
          ) : (
            <div className="thinking live">{view.draft.text || "Thinking…"}</div>
          ))}
        {view.running && !draftShown && (
          <div className="working">
            {agentName(chat)} is working
            {view.draft?.kind === "thinking" || doing?.kind === "thinking"
              ? ": thinking…"
              : doing?.kind === "tool"
                ? (
                    <>
                      : {toolName(doing.name)} <code>{toolSummary(doing.input, rel)}</code>
                    </>
                  )
                : "…"}
          </div>
        )}
        {view.queued.map((q, i) => (
          <div key={i} className="msg-user queued" title="Sent when the current turn ends">
            <button
              className="icon queued-steer"
              title="Steer — send this now, into the running turn"
              aria-label="Steer — send this now, into the running turn"
              onClick={() => void api.steerQueued(chat.id, i, q)}
            >
              🛞
            </button>
            <button
              className="icon queued-cancel"
              title="Cancel — don't send this message"
              aria-label="Cancel — don't send this message"
              onClick={() => void api.cancelQueued(chat.id, i, q)}
            >
              ✕
            </button>
            {splitAttachments(q).text}
            {splitAttachments(q).files.length > 0 && <AttachedFiles files={splitAttachments(q).files} />}
          </div>
        ))}
        {awayFromLatest && (
          <button
            className="to-latest"
            onClick={() => {
              const el = scroller.current;
              if (el) el.scrollTop = el.scrollHeight;
              pinned.current = true;
              setAwayFromLatest(false);
            }}
          >
            ↓ Latest
          </button>
        )}
      </div>
      {view.mcpAuth && view.mcpAuth.length > 0 && <McpSignInStrip chatId={chat.id} servers={view.mcpAuth} />}
      <WishBanner ws={ws} wish={wish} chatId={chat.id} />
      <PauseBanner ws={ws} />
      <QuotaBanner chat={chat} ws={ws} />
      {turns && turnsOpen && <TurnsPanel chat={chat} running={view.running} onClose={() => setTurnsOpen(false)} onRewound={() => setReloads((n) => n + 1)} />}
      <Composer
        chat={chat}
        running={view.running}
        asking={view.items.some((i) => i.kind === "question" && !i.answered)}
        disabled={ws.archived}
        wish={wish}
        {...(turns ? { onTurns: () => setTurnsOpen((o) => !o), turnsOpen } : {})}
      />
    </div>
  );
}

/** Where the feature's wish stands (none: not a wish feature), kept live from the app state. */
function useWishMode(ws: Feature): WishMode {
  const runs = useRawState((s) => (ws.wish ? (s.wishRuns ?? NO_RUNS) : NO_RUNS));
  return wishModeOf(ws, runs);
}
const NO_RUNS: WishRun[] = [];


/**
 * A wish feature's chats say where its wish stands (decision 280). While it waits for the user, what is
 * written in the composer is posted on the issue (Answer wish), so the wish carries on.
 */
function WishBanner({ ws, wish, chatId }: { ws: Feature; wish: WishMode; chatId: string }) {
  const [unsupervisedOff, setUnsupervisedOff] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string }>();
  const line = wish.kind === "waiting" ? wish.run.line : undefined;
  // The chat a chat-asked pause waits on, by its title.
  const [askingTitle, setAskingTitle] = useState<string>();
  const asking = wish.kind === "asked" ? wish.chatId : undefined;
  useEffect(() => {
    if (!asking) return;
    void api.getState().then((s) => setAskingTitle(s.chats.find((c) => c.id === asking)?.title));
  }, [asking]);
  useEffect(() => {
    if (line === undefined) return;
    void api.config().then((c) => setUnsupervisedOff(!c.config.lines?.[line]?.unsupervised?.enabled));
  }, [line]);
  if (wish.kind === "none") return null;
  const r = wish.run;
  if (wish.kind === "working")
    return (
      <div className="wish-banner quiet small">
        🧞 Wish <code>{wishName(r)}</code> is being worked unsupervised ({r.stage}).
      </div>
    );
  if (wish.kind === "elsewhere") return <div className="wish-banner quiet small">🧞 {heldElsewhere(r)}</div>;
  if (wish.kind === "asked")
    return (
      <div className="wish-banner waiting small">
        <div>
          🧞 <b>This wish is waiting for you</b> (<code>{wishName(r)}</code>):{" "}
          {wish.chatId === chatId ? (
            <>this chat asks something. Answer it here (above, or by writing your reply), and it carries on where it was.</>
          ) : (
            <>
              {askingTitle ? <>the “{askingTitle}” chat</> : "another of its chats"} asks something. Answer it there, and it carries on where it was.
            </>
          )}
        </div>
      </div>
    );

  /** A reply given here before it was posted (the gap decision 280 closes): the last one, edited and confirmed, posted Fully answered. */
  async function sendLastReply() {
    setNote(undefined);
    const state = await api.getState();
    const main = state.chats.filter((c) => c.featureId === ws.id && !c.repo && !WISH_CHAT_TITLE.test(c.title)).at(-1)?.id;
    let reply: string | undefined;
    for (const id of [r.triageChatId, main]) {
      if (!id || reply) continue;
      const view = (await api.chatEvents(id)).reduce(applyEvent, emptyView());
      reply = lastReply(view.items.flatMap((i) => (i.kind === "user" ? [splitAttachments(i.text).text] : [])));
    }
    if (!reply) return setNote({ ok: false, text: "No unposted reply of yours in its Triage or main chat." });
    const text = await askText({ title: `Post on ${wishName(r)} and carry on (Fully answered)`, value: reply, multiline: true, ok: "Answer wish" });
    if (!text?.trim()) return;
    const res = await api.answerWishFromChat(r.key, text);
    setNote(res.ok ? { ok: true, text: res.value } : { ok: false, text: `Not posted: ${res.error}` });
  }

  return (
    <div className="wish-banner waiting">
      <div>
        🧞 <b>This wish is waiting for you</b> (<code>{wishName(r)}</code>). Your reply is posted {wishHome(r)} and it carries on.
      </div>
      <div className="muted small">
        {r.note && (
          <>
            <i>Why:</i> {r.note} ·{" "}
          </>
        )}
        <a href={r.url} target="_blank" rel="noreferrer">
          Open issue
        </a>{" "}
        ·{" "}
        <button className="link" onClick={() => void sendLastReply()} title="Already answered here before this banner existed? Post your last reply on the issue">
          Send my last reply to the issue
        </button>
      </div>
      {r.questions?.length ? (
        <ol className="wish-questions">
          {r.questions.map((q, i) => (
            <li key={i}>{q}</li>
          ))}
        </ol>
      ) : null}
      {unsupervisedOff && <div className="small">Unsupervised is off: it carries on once you switch it on.</div>}
      {note && <div className={`small ${note.ok ? "muted" : "error"}`}>{note.text}</div>}
    </div>
  );
}

/** MCP servers the user chose not to be asked about again (claude.ai connectors they never use, say). */
const MCP_IGNORED = "mcpSignIn.ignored";
const ignoredMcp = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(MCP_IGNORED) ?? "[]") as string[];
  } catch {
    return [];
  }
};

/**
 * The agent's MCP servers that need signing in, each with a button that
 * starts the agent's own sign-in (what /mcp does in a terminal) and opens
 * its page in the browser. The agent keeps the tokens.
 */
function McpSignInStrip({ chatId, servers }: { chatId: string; servers: McpSignIn[] }) {
  const [ignored, setIgnored] = useState(ignoredMcp);
  const [error, setError] = useState<string>();
  const shown = servers.filter((s) => !ignored.includes(s.name));
  if (!shown.length) return null;
  const signIn = async (name: string) => {
    setError(undefined);
    const r = await api.mcpSignIn(chatId, name);
    if (!r.ok) setError(r.error);
    else if (r.value.url) window.open(r.value.url);
  };
  const ignore = (name: string) => {
    const next = [...ignoredMcp(), name];
    localStorage.setItem(MCP_IGNORED, JSON.stringify(next));
    setIgnored(next);
  };
  return (
    <div className="mcp-signin">
      <span className="muted">MCP sign-in needed:</span>
      {shown.map((s) => (
        <span key={s.name} className="mcp-signin-server">
          <b>{s.name}</b>
          {s.waiting ? (
            <>
              <span className="muted">waiting for the browser…</span>
              <button className="link" onClick={() => void signIn(s.name)} title="Open the sign-in page again">
                Again
              </button>
            </>
          ) : (
            <button onClick={() => void signIn(s.name)}>Sign in</button>
          )}
          <button className="link" onClick={() => ignore(s.name)} title={`Don't ask about ${s.name} again`}>
            ✕
          </button>
        </span>
      ))}
      {error && <span className="mcp-signin-error">{error}</span>}
    </div>
  );
}

export function Item(props: { item: ChatItem; chatId: string; agent: string; rel: (p: string) => string }) {
  const { item, chatId, agent, rel } = props;
  switch (item.kind) {
    case "continued":
      if (item.how)
        return (
          <div className="continued-marker">
            <span data-find={findKey(item)}>
              {item.how === "rewind" ? (
                <>Rewound to turn {item.turn}, {item.archivedAt.slice(0, 10)}. Above: the conversation so far.</>
              ) : item.how === "switch" ? (
                <>
                  Carried on with another agent: the usage limit stopped {agentShortName(item.agent)}, {item.archivedAt.slice(0, 10)}. Above: its conversation.
                </>
              ) : (
                <>
                  Forked from <b>{nameLabel(item.from)}</b>
                  {item.turn !== undefined ? ` at turn ${item.turn}` : ""}, {item.archivedAt.slice(0, 10)}. Above: that conversation.
                </>
              )}{" "}
              {agent} starts a new session here{item.history ? (
                <>
                  {" "}
                  and can read it in <code>{item.history}</code>
                </>
              ) : null}
              .
            </span>
          </div>
        );
      return (
        <div className="continued-marker">
          <span data-find={findKey(item)}>
            Continued from <b>{nameLabel(item.from)}</b>, archived {item.archivedAt.slice(0, 10)}. Above: that conversation. {agent} starts a new
            session here{item.history ? (
              <>
                {" "}
                and can read it in <code>{item.history}</code>
              </>
            ) : null}
            .
          </span>
        </div>
      );
    case "user": {
      // Attached files come after the text, by path: shown as chips that open them.
      const { text, files } = splitAttachments(item.text);
      return (
        <div className="msg-user" data-find={findKey(item)}>
          {text}
          {files.length > 0 && <AttachedFiles files={files} />}
        </div>
      );
    }
    case "text":
      return (
        <div className="msg-text" data-find={findKey(item)}>
          <Markdown remarkPlugins={[remarkGfm]}>{item.text}</Markdown>
        </div>
      );
    case "thinking":
      return (
        <details className="thinking">
          <summary>Thinking</summary>
          <span data-find={findKey(item)}>{item.text}</span>
        </details>
      );
    case "tool":
      return <ToolRow item={item} rel={rel} />;
    case "permission":
      return (
        <div className={`permission${item.answer === undefined ? " open" : ""}`}>
          <PermissionWhat item={item} agent={agent} rel={rel} />
          {item.answer === undefined ? (
            <div className="permission-actions">
              <button className="primary" onClick={() => api.answerPermission(chatId, item.id, "allow")}>
                Allow
              </button>
              {!item.once && <button onClick={() => api.answerPermission(chatId, item.id, "always")}>Always allow</button>}
              <button className="danger" onClick={() => api.answerPermission(chatId, item.id, "deny")}>
                Deny
              </button>
            </div>
          ) : (
            <div className="muted">{item.answer ? "Allowed" : "Denied"}</div>
          )}
        </div>
      );
    case "question":
      return <QuestionCard item={item} chatId={chatId} agent={agent} />;
    case "proposal":
      return <ProposalCard item={item} chatId={chatId} agent={agent} />;
    case "site_ask":
      return <SiteAskCard item={item} chatId={chatId} agent={agent} />;
    case "result":
      return (
        <div className={`turn-end${item.ok || item.paused ? "" : " failed"}`}>
          {item.ok ? "Done" : item.paused ? "Paused" : `Stopped: ${item.error ?? "error"}`} · {(item.durationMs / 1000).toFixed(1)} s
        </div>
      );
    case "error":
      return (
        <div className="msg-error" data-find={findKey(item)}>
          {item.text}
        </div>
      );
  }
}

/** The agent's repo suggestions: tick, untick, add others, then add them (or none). */
function ProposalCard({ item, chatId, agent }: { item: Extract<ChatItem, { kind: "proposal" }>; chatId: string; agent: string }) {
  // The ticks and additions so far, kept outside the card (drafts.ts): it unmounts when scrolled away or hidden.
  const [picked, setPicked] = useDraft<Set<string>>(cardDraftKey(chatId, item.id, "picked"), () => new Set(item.repos.map((r) => r.name)));
  const [extra, setExtra] = useDraft<string[]>(cardDraftKey(chatId, item.id, "extra"), () => []);
  useEffect(() => {
    if (item.answer) for (const f of ["picked", "extra"]) drafts.clear(cardDraftKey(chatId, item.id, f));
  }, [Boolean(item.answer)]);
  const [all, setAll] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const chat = useChat(chatId);
  useEffect(() => {
    if (chat?.featureId) void api.addableRepos(chat.featureId).then(setAll);
  }, [chat?.featureId]);

  if (item.answer) {
    const { added, declined, failed } = item.answer;
    return (
      <div className="question done">
        <div className="muted">
          {agent} suggested {item.repos.map((r) => repoLabel(r.name)).join(", ")}.{" "}
          {added.length ? `Added ${added.join(", ")}.` : "None added."}
          {declined.length ? ` Not ${declined.join(", ")}.` : ""}
          {failed?.length ? ` Failed: ${failed.join("; ")}.` : ""}
        </div>
      </div>
    );
  }
  const suggested = item.repos.map((r) => r.name);
  const others = all.filter((n) => !suggested.includes(n) && !extra.includes(n));
  const chosen = [...suggested.filter((n) => picked.has(n)), ...extra];
  const answer = async (repos: string[]) => {
    if (!chat) return;
    setBusy(true);
    const r = await api.answerProposal(chat.featureId, chatId, item.id, repos);
    setBusy(false);
    if (!r.ok) void tell(r.error);
  };
  return (
    <div className="question open proposal">
      <div className="q-title">{agent} suggests adding {item.repos.length === 1 ? "this repo" : "these repos"} to the feature:</div>
      <div className="q-options">
        {item.repos.map((r) => (
          <label key={r.name} className={`q-option proposal-repo${picked.has(r.name) ? " picked" : ""}`}>
            <span>
              <input
                type="checkbox"
                checked={picked.has(r.name)}
                onChange={(e) => {
                  const n = new Set(picked);
                  if (e.target.checked) n.add(r.name);
                  else n.delete(r.name);
                  setPicked(n);
                }}
              />{" "}
              <b>{repoLabel(r.name)}</b>
            </span>
            <span className="muted">{r.reason}</span>
          </label>
        ))}
        {extra.map((n) => (
          <label key={n} className="q-option proposal-repo picked">
            <span>
              <input type="checkbox" checked onChange={() => setExtra(extra.filter((x) => x !== n))} /> <b>{n}</b>
            </span>
            <span className="muted">added by you</span>
          </label>
        ))}
        {others.length > 0 && (
          <select className="q-other" value="" onChange={(e) => e.target.value && setExtra([...extra, e.target.value])}>
            <option value="">+ another musician…</option>
            {others.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="permission-actions">
        <button className="primary" disabled={busy || !chosen.length} onClick={() => answer(chosen)}>
          {busy ? "Adding…" : chosen.length === 1 ? `Add ${chosen[0]}` : `Add selected (${chosen.length})`}
        </button>
        <button disabled={busy} onClick={() => answer([])}>
          None of these
        </button>
      </div>
    </div>
  );
}

/** Where an allowed site counts, in words. */
const scopeText = (scope: SiteScope) => (scope === "feature" ? "this feature" : `${repoLabel(scope.repo)}, in every feature`);

/**
 * The agent's Screenshot or ReadPage wants an external site (#180): allow it for this feature, for a repo (the repo
 * chat's own, or each of the feature's in the central chat), or not.
 */
function SiteAskCard({ item, chatId, agent }: { item: Extract<ChatItem, { kind: "site_ask" }>; chatId: string; agent: string }) {
  const chat = useChat(chatId);
  const repos = useRawState((st) => (!chat ? [] : chat.repo ? [chat.repo] : (st.features.find((f) => f.id === chat.featureId)?.repos.map((r) => r.name) ?? [])), sameItems);
  const [busy, setBusy] = useState(false);

  if (item.answered) {
    return (
      <div className="question done">
        <div className="muted">
          {agent} asked to open <b>{item.site}</b>. {item.answer ? `Allowed for ${scopeText(item.answer)}.` : "Not allowed."}
        </div>
      </div>
    );
  }
  const answer = async (scope: SiteScope | null) => {
    if (!chat) return;
    setBusy(true);
    const r = await api.answerSiteAsk(chat.featureId, chatId, item.id, scope);
    setBusy(false);
    if (!r.ok) void tell(r.error);
  };
  return (
    <div className="question open site-ask">
      <div className="q-title">
        🌐 {agent} asks to open <b>{item.site}</b> with Screenshot or ReadPage
      </div>
      <div className="muted site-ask-url">{item.url}</div>
      <div className="muted">Agents may then open any page on this site, until you revoke it in the Run tab.</div>
      <div className="permission-actions">
        <button className="primary" disabled={busy} onClick={() => answer("feature")}>
          Allow for this feature
        </button>
        {repos.map((r) => (
          <button key={r} disabled={busy} onClick={() => answer({ repo: r })} title={`Every feature with ${r} may open ${item.site}`}>
            Allow for {repoLabel(r)} (every feature)
          </button>
        ))}
        <button className="danger" disabled={busy} onClick={() => answer(null)}>
          Don't allow
        </button>
      </div>
    </div>
  );
}

/** The chat (for its feature id), from the app state. */
function useChat(chatId: string): Chat | undefined {
  return useRawState((s) => s.chats.find((c) => c.id === chatId));
}

function QuestionCard({ item, chatId, agent }: { item: Extract<ChatItem, { kind: "question" }>; chatId: string; agent: string }) {
  // question text -> chosen labels, plus free text for "Other"; kept outside the card (drafts.ts): it unmounts when
  // scrolled away or when its chat's tab is hidden, and what was typed must still be there.
  const [picked, setPicked] = useDraft<Record<string, string[]>>(cardDraftKey(chatId, item.id, "picked"), () => ({}));
  const [other, setOther] = useDraft<Record<string, string>>(cardDraftKey(chatId, item.id, "other"), () => ({}));
  useEffect(() => {
    if (item.answered) for (const f of ["picked", "other"]) drafts.clear(cardDraftKey(chatId, item.id, f));
  }, [item.answered]);

  const answerFor = (q: Question) => {
    const labels = picked[q.question] ?? [];
    const free = other[q.question]?.trim();
    return [...labels, ...(free ? [free] : [])].join(", ");
  };
  const complete = item.questions.every((q) => answerFor(q));

  if (item.answered) {
    return (
      <div className="question done">
        {item.answers ? (
          item.questions.map((q) => (
            <div key={q.question}>
              <span className="muted">{q.question}</span> <b>{item.answers?.[q.question] ?? "—"}</b>
            </div>
          ))
        ) : (
          <div className="muted">{agent} asked: {item.questions.map((q) => q.question).join(" / ")} (answered in the chat or dismissed)</div>
        )}
      </div>
    );
  }

  const toggle = (q: Question, label: string) =>
    setPicked((p) => {
      const cur = p[q.question] ?? [];
      const next = q.multiSelect ? (cur.includes(label) ? cur.filter((l) => l !== label) : [...cur, label]) : [label];
      return { ...p, [q.question]: next };
    });

  return (
    <div className="question open">
      {item.questions.map((q) => (
        <div key={q.question} className="q">
          <div className="q-title">
            <span className="chip">{q.header}</span> {q.question}
            {q.multiSelect && <span className="muted"> (pick any)</span>}
          </div>
          <div className="q-options">
            {q.options.map((o) => (
              <button
                key={o.label}
                className={`q-option${(picked[q.question] ?? []).includes(o.label) ? " picked" : ""}`}
                onClick={() => {
                  toggle(q, o.label);
                  if (!q.multiSelect) setOther((x) => ({ ...x, [q.question]: "" }));
                }}
              >
                <b>{o.label}</b>
                {o.description && <span className="muted">{o.description}</span>}
              </button>
            ))}
            <input
              className="q-other"
              placeholder="Other…"
              value={other[q.question] ?? ""}
              onChange={(e) => {
                const v = e.target.value;
                setOther((x) => ({ ...x, [q.question]: v }));
                if (!q.multiSelect && v) setPicked((p) => ({ ...p, [q.question]: [] }));
              }}
            />
          </div>
        </div>
      ))}
      <div className="permission-actions">
        <button
          className="primary"
          disabled={!complete}
          onClick={() =>
            api.answerQuestion(chatId, item.id, Object.fromEntries(item.questions.map((q) => [q.question, answerFor(q)])))
          }
        >
          Answer
        </button>
        <button onClick={() => api.answerQuestion(chatId, item.id, null)}>Dismiss</button>
        <span className="muted">or just reply below</span>
      </div>
    </div>
  );
}

function ToolRow({ item, rel }: { item: Extract<ChatItem, { kind: "tool" }>; rel: (p: string) => string }) {
  const state = !item.result ? "running" : item.result.isError ? "failed" : "ok";
  return (
    <details className={`tool ${state}`}>
      <summary data-find={findKey(item)}>
        <span className="tool-state" />
        <span className="tool-name">{toolName(item.name)}</span>
        <span className="tool-summary">{toolSummary(item.input, rel)}</span>
      </summary>
      <pre className="tool-io">{JSON.stringify(item.input, null, 2)}</pre>
      {item.result && <pre className="tool-io result">{item.result.content || "(no output)"}</pre>}
    </details>
  );
}

/** "mcp__superconductor__GetWorkspaceDiff" → "superconductor · GetWorkspaceDiff" */
export function toolName(name: string): string {
  const m = /^mcp__(.+?)__(.+)$/.exec(name);
  return m ? `${m[1]} · ${m[2]}` : name;
}

/**
 * What a permission request is about, so it can be judged before allowing:
 * the agent's own description, why it asks (a hook's or a rule's reason), what
 * a shell command does that matters (commits, pushes…), and the whole command,
 * not just its first line.
 */
function PermissionWhat({ item, agent, rel }: { item: Extract<ChatItem, { kind: "permission" }>; agent: string; rel: (p: string) => string }) {
  const input = (item.input ?? {}) as Record<string, unknown>;
  const command = typeof input.command === "string" ? input.command : undefined;
  const description = typeof input.description === "string" ? input.description : undefined;
  const details = pushDetails(item.tool, item.input);
  const effects = command ? shellEffects(command) : [];
  const summary = toolSummary(item.input, rel);
  const open = item.answer === undefined;
  return (
    <>
      <div>
        {agent} wants to use <b>{toolName(item.tool)}</b>
        {(command || details) && description ? <>: {description}</> : summary && <>: <code>{summary}</code></>}
        {effects.map((e) => (
          <span key={e} className="effect-chip">
            {e}
          </span>
        ))}
      </div>
      {item.reason && (
        <div className="permission-reason">
          <span className="muted">Why it asks:</span> {item.reason}
        </div>
      )}
      {command && (command.includes("\n") || command.length > 120 || description) && (
        <details className="permission-command" open={open}>
          <summary className="muted small">The command{command.includes("\n") ? ` (${command.split("\n").length} lines)` : ""}</summary>
          <pre>{command}</pre>
        </details>
      )}
      {details && (
        <details className="permission-command" open={open}>
          <summary className="muted small">What it does</summary>
          <pre>{details}</pre>
        </details>
      )}
    </>
  );
}

export function toolSummary(input: unknown, rel: (p: string) => string): string {
  if (!input || typeof input !== "object") return "";
  const i = input as Record<string, unknown>;
  if (typeof i.file_path === "string") return rel(i.file_path);
  if (typeof i.path === "string" && typeof i.pattern !== "string") return rel(i.path);
  const v = i.command ?? i.pattern ?? i.url ?? i.query ?? i.description ?? i.prompt ?? "";
  const s = String(v).split("\n")[0];
  return s.length > 120 ? `${s.slice(0, 119)}…` : s;
}

/** "4 tool calls, 2 notes and 1 thought hidden" */
function hiddenSummary(h: HiddenSteps): string {
  const parts = [
    h.tools && `${h.tools} tool call${h.tools === 1 ? "" : "s"}`,
    h.notes && `${h.notes} note${h.notes === 1 ? "" : "s"}`,
    h.thinking && `${h.thinking} thought${h.thinking === 1 ? "" : "s"}`,
  ].filter(Boolean) as string[];
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `··· ${list} hidden`;
}

const SHOW_OPTIONS: { key: keyof ChatShow; label: string; hint: string }[] = [
  { key: "notes", label: "Progress notes", hint: "What the agent says between steps (its last message of a turn is always shown)" },
  { key: "thinking", label: "Thinking", hint: "The agent's reasoning" },
  { key: "tools", label: "Tool calls", hint: "Commands run, files read and edited, searches" },
];

/** Under the message box: how chatty the chats are (one choice for all of them). */
function ShowPicker() {
  const show = useChatShow();
  const [open, setOpen] = useState(false);
  const on = SHOW_OPTIONS.filter((o) => show[o.key]);
  const label = on.length === SHOW_OPTIONS.length ? "everything" : on.length ? `answers + ${on.map((o) => o.label.toLowerCase()).join(", ")}` : "answers";
  return (
    <span className="info-wrap show-picker">
      <button className={`show-button${open ? " active" : ""}`} onClick={() => setOpen(!open)} title="What the chats show">
        Show: {label} ▾
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover show-popover">
            <div className="muted small">Always: your messages, the answers, and anything that needs you.</div>
            {SHOW_OPTIONS.map((o) => (
              <label key={o.key} title={o.hint}>
                <input type="checkbox" checked={show[o.key]} onChange={(e) => setChatShow({ ...show, [o.key]: e.target.checked })} />
                {o.label}
                <span className="muted small">{o.hint}</span>
              </label>
            ))}
            <div className="row">
              <button className="link" onClick={() => setChatShow({ notes: false, thinking: false, tools: false })}>
                Answers only
              </button>
              <button className="link" onClick={() => setChatShow(SHOW_ALL)}>
                Everything
              </button>
            </div>
          </div>
        </>
      )}
    </span>
  );
}

/** Each chat's commands, fetched the first time "/" is typed in it. */
const commandLists = new Map<string, Promise<ChatCommand[]>>();

/**
 * Completion for slash commands (skills, project commands, Claude Code's own)
 * while the message is just "/something": ↑/↓ to choose, Tab or Enter to take
 * one, Esc to type on without it.
 */
function useSlashCommands(chat: Chat, text: string, setText: (t: string) => void) {
  const [list, setList] = useState<ChatCommand[]>([]);
  const [pick, setPick] = useState(0);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const typing = /^\/\S*$/.test(text);
  useEffect(() => {
    if (!typing) return;
    let promise = commandLists.get(chat.id);
    if (!promise) {
      promise = api.commands(chat.id);
      commandLists.set(chat.id, promise);
      // Asked again next time: skills can be added while Superconductor runs.
      setTimeout(() => commandLists.delete(chat.id), 60_000);
    }
    let live = true;
    void promise.then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, [chat.id, typing]);

  const query = typing ? text.slice(1).toLowerCase() : "";
  const matches = !typing || dismissed === text
    ? []
    : [
        ...list.filter((c) => c.name.toLowerCase().startsWith(query)),
        ...list.filter((c) => !c.name.toLowerCase().startsWith(query) && c.name.toLowerCase().includes(query)),
      ];
  const open = matches.length > 0;
  const current = Math.min(pick, Math.max(0, matches.length - 1));
  useEffect(() => setPick(0), [query]);
  const take = (c: ChatCommand) => setText(`/${c.name} `);

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!open || e.nativeEvent.isComposing) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setPick((current + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
      return true;
    }
    if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
      e.preventDefault();
      take(matches[current]);
      return true;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      setDismissed(text);
      return true;
    }
    return false;
  };

  const menu = open ? (
    <div className="command-menu" role="listbox">
      {matches.slice(0, 60).map((c, i) => (
        <div
          key={c.name}
          role="option"
          aria-selected={i === current}
          className={`command-item${i === current ? " active" : ""}`}
          ref={i === current ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
          onMouseEnter={() => setPick(i)}
          onMouseDown={(e) => {
            e.preventDefault();
            take(c);
          }}
        >
          <span className="command-name">/{c.name}</span>
          {c.argumentHint && <span className="command-args">{c.argumentHint}</span>}
          <span className="command-desc">{c.description}</span>
        </div>
      ))}
    </div>
  ) : null;
  return { menu, onKey };
}

/** A chat's unsent message (and the files attached to it): kept while switching chats, features and repos, until sent. */
type ComposerDraft = { text: string; attached: string[] };
const draftKey = (chatId: string) => `superconductor-chat-draft-${chatId}`;
function readComposerDraft(chatId: string): ComposerDraft {
  try {
    const d = JSON.parse(localStorage.getItem(draftKey(chatId)) ?? "null") as ComposerDraft | null;
    if (d && typeof d.text === "string" && Array.isArray(d.attached)) return d;
  } catch {
    // An unreadable draft: start empty.
  }
  return { text: "", attached: [] };
}

/** The token breakdown and each model's cost, for the composer's usage title. */
function usageTitle(u: TurnUsage): string {
  const t = u.tokens;
  const lines = ["What this chat used so far" + (u.costUsd !== undefined && u.costUsd > 0 ? "" : " (Copilot reports tokens, not money)")];
  if (t && tokenSum(t)) lines.push(`Tokens: ${count(t.input)} in, ${count(t.output)} out, ${count(t.cacheRead)} cache read, ${count(t.cacheWrite)} cache write`);
  for (const [m, x] of Object.entries(u.models ?? {}).sort((a, b) => (b[1].costUsd ?? 0) - (a[1].costUsd ?? 0) || tokenSum(b[1].tokens) - tokenSum(a[1].tokens)))
    lines.push(`${m}: ${x.costUsd !== undefined && x.costUsd > 0 ? money(x.costUsd) : `${count(tokenSum(x.tokens))} tokens`}`);
  return lines.join("\n");
}

/** The chat's running usage in the composer bar (Claude's cost, else its tokens), read again after each turn; nothing until a turn reports some. */
function ChatUsage({ chatId, running }: { chatId: string; running: boolean }) {
  const [usage, setUsage] = useState<TurnUsage>();
  useEffect(() => {
    let gone = false;
    const load = () => void api.chatUsage(chatId).then((u) => !gone && setUsage(u));
    load();
    const off = api.onChatEvent((id, e) => {
      if (id === chatId && e.t === "result") load();
    });
    return () => {
      gone = true;
      off();
    };
  }, [chatId, running]);
  const text = usageText(usage);
  return text && usage ? (
    <span className="composer-usage" title={usageTitle(usage)}>
      {text}
    </span>
  ) : null;
}

function Composer(props: { chat: Chat; running: boolean; asking: boolean; disabled: boolean; wish: WishMode; onTurns?: () => void; turnsOpen?: boolean }) {
  const { chat, running, disabled } = props;
  const [fullyAnswered, setFullyAnswered] = useState(true);
  const [sending, setSending] = useState(false);
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string }>();
  const models = useModels(agentOf(chat));
  // Copilot models list the efforts they support; the chosen one stays visible either way.
  const supported = models.find((m) => m.value === chat.model)?.efforts?.filter((e) => EFFORTS.includes(e));
  const efforts = supported?.length ? [...new Set([...supported, chat.effort])] : undefined;
  const [draft] = useState(() => readComposerDraft(chat.id));
  const [text, setText] = useState(draft.text);
  // The wish waits for the user: Send answers it on the issue (decision 280); a slash command never does.
  const answering = props.wish.kind === "waiting" && !isSlashCommand(text);
  const input = useRef<HTMLTextAreaElement>(null);
  const slash = useSlashCommands(chat, text, (t) => {
    setText(t);
    requestAnimationFrame(() => {
      const el = input.current;
      if (el) (el.focus(), el.setSelectionRange(t.length, t.length));
    });
  });
  // One line to start with; grows with what is typed (wrapped lines too), up to about ten lines.
  // A hidden chat (another tab) measures 0: leave it be, and measure again once it is shown or its width changes.
  const fit = () => {
    const el = input.current;
    if (!el || !el.offsetParent) return;
    el.style.height = "auto";
    if (!el.scrollHeight) return;
    el.style.height = `${Math.min(el.scrollHeight + 2, 240)}px`;
    el.style.overflowY = el.scrollHeight + 2 > 240 ? "auto" : "hidden";
  };
  useLayoutEffect(fit, [text]);
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    let width = el.clientWidth;
    const watch = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fit();
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // Back to a draft: the cursor goes where the writing left off.
  useEffect(() => {
    const el = input.current;
    if (isTouchOnly()) return; // focusing would raise the on-screen keyboard on every switch
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [chat.id]);
  useCommand((c) => {
    if (c === "focusComposer") requestAnimationFrame(() => input.current?.focus());
    // A prompt of the user's on the Stream Deck: after what is written already, or sent by itself.
    if (c.startsWith("deckWrite:") && input.current?.getClientRects().length) {
      const [, how, words] = /^deckWrite:(write|send):([\s\S]*)$/.exec(c) ?? [];
      if (how === "write") setText((t) => (t.trim() ? `${t.trimEnd()}\n${words}` : words));
      if (how === "write") requestAnimationFrame(() => input.current?.focus());
      // To the chat alone: a prompt made for any chat is never posted as the answer to a waiting wish.
      if (how === "send") void api.sendUser(chat.id, { text: words, attached: [], intent: "chat" }).then((r) => !r.ok && void tell(r.error));
    }
  });

  // Files attached to the message being written (copied into the feature already): their paths.
  const [attached, setAttached] = useState<string[]>(draft.attached);
  const [attaching, setAttaching] = useState(false);
  useEffect(() => {
    if (text || attached.length) localStorage.setItem(draftKey(chat.id), JSON.stringify({ text, attached } satisfies ComposerDraft));
    else localStorage.removeItem(draftKey(chat.id));
  }, [chat.id, text, attached]);
  async function attach(files: { name: string; path?: string; data?: Uint8Array }[]) {
    if (!files.length) return;
    setAttaching(true);
    const r = await api.attachFiles(chat.id, files);
    setAttaching(false);
    if (r.ok) {
      setAttached((a) => [...a, ...r.value]);
      dispatch(`attached:${chat.featureId}`);
    } else void tell(r.error);
  }
  /** Dropped or pasted files: by their path where they have one, else their bytes (a pasted screenshot). */
  async function attachDropped(list: FileList | File[]) {
    const files = await Promise.all(
      [...list].map(async (f) => {
        const path = api.pathForFile(f);
        return path ? { name: f.name, path } : { name: f.name || `pasted-${Date.now()}.png`, data: new Uint8Array(await f.arrayBuffer()) };
      }),
    );
    await attach(files);
  }

  /** Sends what is written: an answer on the wish's issue while it waits ("answer"), else to the chat. Kept on failure. */
  async function send(intent: "answer" | "chat" = answering ? "answer" : "chat") {
    if ((!text.trim() && !attached.length) || sending) return;
    setSending(true);
    setOutcome(undefined);
    const r = await api.sendUser(chat.id, { text, attached, intent, fullyAnswered }).finally(() => setSending(false));
    if (r.ok) {
      setText("");
      setAttached([]);
      if (r.value.answered) setOutcome({ ok: true, text: r.value.answered });
    } else if (intent === "answer") setOutcome({ ok: false, text: `Not posted: ${r.error}` });
    else void tell(r.error);
  }
  useEffect(() => {
    if (!outcome?.ok) return;
    const t = setTimeout(() => setOutcome(undefined), 8000);
    return () => clearTimeout(t);
  }, [outcome]);

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (slash.onKey(e)) return;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !onPhone) {
      e.preventDefault();
      void send();
    }
    if (e.key === "Escape" && running) void api.interrupt(chat.id);
  }

  if (disabled) return <div className="composer muted">This workspace is archived. Restore it to keep chatting.</div>;

  return (
    <div
      className="composer"
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        void attachDropped(e.dataTransfer.files);
      }}
    >
      {slash.menu}
      {(attached.length > 0 || attaching) && (
        <div className="composer-attachments">
          {attached.map((p) => (
            <span key={p} className="attachment-chip" title={p}>
              📎 {fileName(p)}
              <button className="link chip-x" title="Leave it out" onClick={() => setAttached((a) => a.filter((x) => x !== p))}>
                ×
              </button>
            </span>
          ))}
          {attaching && <span className="muted small">Attaching…</span>}
        </div>
      )}
      <textarea
        ref={input}
        value={text}
        rows={1}
        placeholder={
          answering
            ? `Answer the wish: posted on ${props.wish.kind === "waiting" ? props.wish.run.key : "the issue"}, then added to this chat…${onPhone ? "" : "  (Enter answers)"}`
            : props.asking
            ? `Answer ${agentName(chat)}'s question in your own words…`
            : running
              ? `Queue a message for when ${agentName(chat)} is done…`
              : `Ask ${agentName(chat)}…${onPhone ? "" : "  (Enter sends, Shift+Enter for a new line)"}`
        }
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKey}
        onPaste={(e) => {
          // A pasted screenshot or file is attached; pasted text stays text.
          if (!e.clipboardData.files.length) return;
          e.preventDefault();
          void attachDropped([...e.clipboardData.files]);
        }}
      />
      <div className={`composer-bar${answering ? " answering" : ""}`}>
        <button className="icon attach-button" title="Attach files (or drop them here, or paste a screenshot)" onClick={async () => attach((await api.pickFiles()).map((path) => ({ name: fileName(path), path })))}>
          📎
        </button>
        <select value={chat.model} onChange={(e) => api.configureChat(chat.id, { model: e.target.value })}>
          <ModelOptions models={models} current={chat.model} />
        </select>
        {/* Effort is Claude's and Copilot's: a local model or an ACP agent has none. */}
        {hasEffort(agentOf(chat)) && (
          <select value={chat.effort} title="Effort" onChange={(e) => api.configureChat(chat.id, { effort: e.target.value as Chat["effort"] })}>
            {(efforts ?? EFFORTS).map((x) => (
              <option key={x} value={x}>
                Effort: {x}
              </option>
            ))}
          </select>
        )}
        <select value={chat.mode} onChange={(e) => api.configureChat(chat.id, { mode: e.target.value as Chat["mode"] })}>
          {MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
        <ShowPicker />
        {props.onTurns && (
          <button className={`turns-button${props.turnsOpen ? " on" : ""}`} onClick={props.onTurns} title="This chat's turns, each saved when it ends: rewind to one">
            Turns
          </button>
        )}
        <ChatUsage chatId={chat.id} running={running} />
        <span className="spacer" />
        {running && (
          <button className="danger" onClick={() => api.interrupt(chat.id)} title="Stop (Esc)">
            Stop
          </button>
        )}
        {answering ? (
          <span className="wish-answer">
            <label className="check" title="Removes sc:needs-human so the wish carries on. Unticked: the answer is posted and the wish keeps waiting.">
              <input type="checkbox" checked={fullyAnswered} onChange={(e) => setFullyAnswered(e.target.checked)} /> Fully answered
            </label>
            <button onClick={() => void send("chat")} disabled={!text.trim() || sending} title="Only the agent in this chat sees it; nothing goes on the issue">
              Send to chat only
            </button>
            <button className="primary" onClick={() => void send("answer")} disabled={!text.trim() || sending} title="Posts it on the issue, then adds it to this chat (Enter)">
              {sending ? "Posting…" : "Answer wish"}
            </button>
          </span>
        ) : (
          <button className="primary" onClick={() => void send()} disabled={!text.trim() || sending}>
            {running && !props.asking ? "Queue" : "Send"}
          </button>
        )}
      </div>
      {outcome && <div className={`wish-outcome small ${outcome.ok ? "muted" : "error"}`}>{outcome.text}</div>}
    </div>
  );
}

const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** The files attached to a sent message: chips that open them. */
function AttachedFiles({ files }: { files: string[] }) {
  return (
    <div className="msg-attachments">
      {files.map((p) => (
        <button key={p} className="attachment-chip" title={`${p}\nClick to open it`} onClick={() => void api.openPath(p)}>
          📎 {fileName(p)}
        </button>
      ))}
    </div>
  );
}

/** When Cmd+F was pressed with no chat on screen to answer it (0: answered): the chat shown next opens its find bar. */
let findAsked = 0;

/** CSS.highlights is the window's: one panel's find paints it at a time. */
let findPainter: object | null = null;
const canHighlight = typeof CSS !== "undefined" && "highlights" in CSS;

function paintFind(owner: object, others: Range[], current: Range | undefined): void {
  if (!canHighlight) return;
  findPainter = owner;
  CSS.highlights.set("chat-find", new Highlight(...others));
  CSS.highlights.set("chat-find-current", new Highlight(...(current ? [current] : [])));
}

function clearFind(owner: object): void {
  if (!canHighlight || findPainter !== owner) return;
  CSS.highlights.delete("chat-find");
  CSS.highlights.delete("chat-find-current");
  findPainter = null;
}

/** The text nodes under an element, in order. */
function textNodes(el: Element): Text[] {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  return nodes;
}

/** Scrolls the transcript so the match sits in the middle, opening the thinking it is in if that is folded (a tool row's summary shows folded). */
function revealRange(root: HTMLElement, range: Range): void {
  const at = range.startContainer.parentElement;
  const details = at?.closest("details");
  if (details && !details.open && !at?.closest("summary")) details.open = true;
  const box = range.getBoundingClientRect();
  const frame = root.getBoundingClientRect();
  root.scrollTop += box.top - frame.top - (root.clientHeight - box.height) / 2;
}

/**
 * A row's height before it is measured, roughly (a folded tool or thought is one line; text by its lines): the
 * closer, the less the scrollbar and a jump into unmeasured rows are off.
 */
function estimateRow(r: ChatItem | HiddenSteps | undefined): number {
  const lines = (t: string) => t.split("\n").reduce((n, l) => n + (l.trim() ? Math.ceil(l.length / 110) * 22 : 12), 0);
  switch (r?.kind) {
    case "hidden":
    case "tool":
    case "thinking":
      return 23;
    case "result":
      return 17;
    case "user":
      return 18 + lines(splitAttachments(r.text).text);
    case "text":
      return Math.max(22, lines(r.text) + (r.text.includes("```") ? 40 : 0));
    case "error":
      return 18 + lines(r.text);
    default:
      return 120;
  }
}

/** A transcript row's key: an item's kind and id, or the line standing for a turn's hidden steps. */
const rowKey = (r: ChatItem | HiddenSteps) => (r.kind === "hidden" ? `hidden:${r.id}` : `${r.kind}:${r.id}`);

/**
 * Each item's searchable text: what its marked element (`data-find`) renders, read from the element tree without
 * mounting it (chatSearch.ts findText), so find sees the items the virtualised transcript has not rendered. Kept
 * per item object (an item that changes is a new object).
 */
function useItemText(chatId: string, agent: string, rel: (p: string) => string): (item: ChatItem) => string {
  const relNow = useRef(rel);
  relNow.current = rel;
  return useMemo(() => {
    const texts = new WeakMap<ChatItem, string>();
    return (item: ChatItem) => {
      let t = texts.get(item);
      if (t === undefined) {
        try {
          t = findText(<Item item={item} chatId={chatId} agent={agent} rel={relNow.current} />, findKey(item));
        } catch {
          t = "";
        }
        texts.set(item, t);
      }
      return t;
    };
  }, [chatId, agent]);
}

/**
 * The <details> open in each transcript row (a tool call, a thought), by the row's key and their place in it: a row
 * scrolled out of view is unmounted, and opens them again when it is back. Toggles are heard on the way down (they
 * do not bubble).
 */
function useDetailsKept(scroller: { current: HTMLDivElement | null }, onUserToggle: () => void) {
  const open = useRef(new Map<string, Set<number>>());
  // The <details> opened again by `restore`: their toggle is not the user's.
  const restoring = useRef(new WeakSet<HTMLDetailsElement>());
  const userToggle = useRef(onUserToggle);
  userToggle.current = onUserToggle;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onToggle = (e: Event) => {
      const d = e.target;
      if (!(d instanceof HTMLDetailsElement)) return;
      if (restoring.current.has(d)) restoring.current.delete(d);
      else userToggle.current();
      const row = d.closest<HTMLElement>("[data-row]");
      if (!row?.dataset.row) return;
      const i = [...row.querySelectorAll("details")].indexOf(d);
      const set = open.current.get(row.dataset.row) ?? new Set<number>();
      if (d.open) set.add(i);
      else set.delete(i);
      if (set.size) open.current.set(row.dataset.row, set);
      else open.current.delete(row.dataset.row);
    };
    el.addEventListener("toggle", onToggle, true);
    return () => el.removeEventListener("toggle", onToggle, true);
  }, []);
  return useMemo(
    () => ({
      restore(row: HTMLElement | null) {
        const set = row && open.current.get(row.dataset.row ?? "");
        if (!row || !set) return;
        const all = row.querySelectorAll("details");
        for (const i of set)
          if (all[i] && !all[i].open) {
            restoring.current.add(all[i]);
            all[i].open = true;
          }
      },
    }),
    [],
  );
}

type ChatFind = {
  open: boolean;
  query: string;
  count: number;
  /** The current match, from 0 (-1: none). */
  current: number;
  /** A match is shown: new output must not scroll the transcript away from it. */
  holding: boolean;
  focusTick: number;
  setQuery(q: string): void;
  go(dir: 1 | -1): void;
  close(): void;
};

/**
 * Cmd+F in the chat on screen. The matches are found in the shown items' text (searchedKeys, `textOf`: what each
 * renders, mounted or not); the current one's row is scrolled into view (`scrollTo`, the transcript is virtualised),
 * then the match is centred. The matches in the rows mounted are highlighted with the CSS Custom Highlight API, so
 * React's DOM is left alone. `changed`: what changes the transcript on screen (the matches are found again then);
 * `mounted`: what changes the rows mounted (the highlights are painted again).
 */
function useChatFind(
  scroller: { current: HTMLDivElement | null },
  shown: (ChatItem | HiddenSteps)[],
  textOf: (item: ChatItem) => string,
  changed: unknown[],
  mounted: string,
  scrollTo: (key: string) => void,
  unpin: () => void,
): ChatFind {
  const [open, setOpen] = useState(false);
  const [focusTick, setFocusTick] = useState(0);
  const [query, setQueryState] = useState("");
  const [wanted, setWanted] = useState(0);
  // Bumped by every query change and step, so the current match is scrolled to even when it stays the same.
  const [moves, setMoves] = useState(0);
  const reveal = useRef(false);
  const [me] = useState(() => ({}));
  const matches = useMemo<FindMatch[]>(() => {
    if (!open) return [];
    const items = new Map(shown.flatMap((i) => (i.kind === "hidden" ? [] : [[findKey(i), i] as const])));
    return findMatches(
      searchedKeys(shown).map((id) => ({ id, text: textOf(items.get(id)!) })),
      query,
    );
  }, [open, query, textOf, ...changed]);
  const count = matches.length;
  const current = count ? Math.min(wanted, count - 1) : -1;

  // Only the chat on screen answers (other tabs, features and views keep theirs closed). From another view the
  // window switches to the chat first: the chat shown then (often mounted just now) answers.
  const visible = () => (scroller.current?.getClientRects().length ?? 0) > 0;
  const start = () => {
    findAsked = 0;
    setOpen(true);
    setFocusTick((t) => t + 1);
  };
  const startIfAsked = () => Date.now() - findAsked < 1000 && visible() && start();
  useCommand((c) => {
    if (c !== "findInChat") return;
    if (visible()) return start();
    findAsked = Date.now();
    setTimeout(startIfAsked, 50);
  });
  useEffect(() => void startIfAsked(), []);

  const moved = () => {
    reveal.current = true;
    unpin();
    setMoves((m) => m + 1);
  };

  useLayoutEffect(() => {
    const root = scroller.current;
    if (!open || !root) return;
    const byKey = new Map<string, Text[]>();
    for (const el of root.querySelectorAll("[data-find]")) byKey.set(el.getAttribute("data-find") ?? "", textNodes(el));
    // A match in a row mounted now, as a DOM range (none for a row out of view).
    const rangeOf = (m: FindMatch): Range | undefined => {
      const nodes = byKey.get(m.itemId);
      if (!nodes?.length) return undefined;
      const lengths = nodes.map((n) => n.data.length);
      const a = locate(lengths, m.start, false);
      const b = locate(lengths, m.end, true);
      const r = document.createRange();
      r.setStart(nodes[a.piece], a.at);
      r.setEnd(nodes[b.piece], b.at);
      return r;
    };
    const ranges = matches.map(rangeOf);
    const now = current >= 0 ? ranges[current] : undefined;
    paintFind(
      me,
      ranges.filter((r, i): r is Range => Boolean(r) && i !== current),
      now,
    );
    if (!reveal.current || current < 0) return;
    // The current match's row: centre the match once it is mounted, else bring the row into view first.
    if (now) {
      reveal.current = false;
      revealRange(root, now);
    } else scrollTo(matches[current].itemId);
  }, [open, matches, current, moves, mounted]);

  const close = () => {
    setOpen(false);
    setQueryState("");
    setWanted(0);
    clearFind(me);
  };
  useEffect(() => () => clearFind(me), []);

  return {
    open,
    query,
    count,
    current,
    holding: open && current >= 0,
    focusTick,
    setQuery(q) {
      setQueryState(q);
      setWanted(0);
      moved();
    },
    go(dir) {
      if (!count) return;
      setWanted((w) => step(Math.min(w, count - 1), count, dir));
      moved();
    },
    close() {
      close();
      dispatch("focusComposer");
    },
  };
}

/** The find bar over the transcript: Enter / Shift+Enter step through the matches, Esc closes it. */
function FindBar({ find }: { find: ChatFind }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [find.focusTick]);
  return (
    <div
      className="chat-find-bar"
      role="search"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          find.close();
        }
      }}
    >
      <input
        ref={input}
        type="search"
        placeholder="Find in chat"
        aria-label="Find in chat"
        value={find.query}
        onChange={(e) => find.setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            find.go(e.shiftKey ? -1 : 1);
          }
        }}
      />
      <span className="chat-find-count muted">{!find.query.trim() ? "" : find.count ? `${find.current + 1} of ${find.count}` : "No matches"}</span>
      <button className="icon" title="Previous match (Shift+Enter)" aria-label="Previous match" disabled={!find.count} onClick={() => find.go(-1)}>
        ↑
      </button>
      <button className="icon" title="Next match (Enter)" aria-label="Next match" disabled={!find.count} onClick={() => find.go(1)}>
        ↓
      </button>
      <button className="icon" title="Close (Esc)" aria-label="Close find" onClick={() => find.close()}>
        ✕
      </button>
    </div>
  );
}
