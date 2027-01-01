// A chat's turns (each saved when it ends, core/checkpoints.ts): the Turns list with Rewind, and the feature
// header's Fork… dialog, which makes a new feature from one of them.
import { useEffect, useState } from "react";
import type { Chat } from "../../shared/chat.ts";
import { nameLabel } from "../../shared/songs.ts";
import type { ChatTurn, Feature } from "../../shared/types.ts";
import { agentNameNow } from "./agents.ts";
import { dispatch } from "./commands.ts";
import { askConfirm, DialogTitle, tell } from "./Dialog.tsx";
import { repoLabel } from "./labels.ts";

const api = window.superconductor;

/** What a turn is called in a list: the first line of the message that started it. */
export const turnLabel = (t: Pick<ChatTurn, "text">) => t.text ?? "Before the first message";
const when = (at?: string) => (at ? new Date(at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

/** The chat's turns, loaded again a moment after each new checkpoint (its commits are written just after it). */
function useTurns(chatId: string | undefined): [ChatTurn[] | null, () => void] {
  const [turns, setTurns] = useState<ChatTurn[] | null>(null);
  const load = () => {
    if (chatId) void api.chatTurns(chatId).then(setTurns);
  };
  useEffect(() => {
    setTurns(null);
    load();
    if (!chatId) return;
    return api.onChatEvent((id, e) => {
      if (id === chatId && (e.t === "checkpoint" || e.t === "continued")) setTimeout(load, 800);
    });
  }, [chatId]);
  return [turns, load];
}

/** Whether a chat's turns are saved: one working in a feature's worktrees (not a standalone chat, lessons, Coda or an audition). */
export const hasTurns = (chat: Chat, ws: Feature) => !ws.archived && ws.repos.length > 0 && !ws.codaFor && !ws.auditionFor && !chat.lessons && !chat.coda && !chat.audition;

/** The Turns list of a chat, newest first: each with Rewind, behind a confirm that says what goes. */
export function TurnsPanel({ chat, running, onClose, onRewound }: { chat: Chat; running: boolean; onClose: () => void; onRewound: () => void }) {
  const [turns, load] = useTurns(chat.id);
  const [busy, setBusy] = useState(false);
  const agent = agentNameNow(chat.agent ?? "claude");
  const rewind = async (t: ChatTurn) => {
    const later = (turns ?? []).filter((x) => x.n > t.n).length;
    const where = t.repos.map(repoLabel).join(", ");
    const ok = await askConfirm(
      [
        `${where} go${t.repos.length === 1 ? "es" : ""} back to how ${t.repos.length === 1 ? "it was" : "they were"} after turn ${t.n}: changes made since are lost (edits, and commits not pushed). Untracked files made since are deleted; ignored files (.env, node_modules) stay.`,
        later ? `The conversation after turn ${t.n} (${later} turn${later === 1 ? "" : "s"}) is removed from this chat.` : "Nothing in the conversation is removed: this is its last turn.",
        `${agent} starts a new session with your next message and can read the conversation so far. Until then, Undo rewind (here in Turns) brings it all back.`,
      ].join("\n\n"),
      { title: `Rewind to turn ${t.n}?`, ok: "Rewind", danger: true },
    );
    if (!ok) return;
    setBusy(true);
    const r = await api.rewindChat(chat.id, t.n);
    setBusy(false);
    if (!r.ok) return void tell(r.error, "Not rewound");
    onRewound();
    load();
  };
  const undo = async () => {
    setBusy(true);
    const r = await api.undoRewind(chat.id);
    setBusy(false);
    if (!r.ok) return void tell(r.error, "Rewind not undone");
    onRewound();
    load();
  };
  const rw = chat.rewound;
  return (
    <div className="turns-panel">
      <div className="turns-head">
        <b>Turns</b>
        <span className="muted small">Each turn is saved when it ends. Rewind goes back to one.</span>
        <span className="spacer" />
        <button className="icon" onClick={onClose} aria-label="Close" title="Close">
          ✕
        </button>
      </div>
      {rw && (
        <div className="turns-undo">
          <span className="small">
            Rewound to turn {rw.turn} at {when(rw.at)}. Until your next message, Undo rewind brings back {rw.repos.map(repoLabel).join(", ")} as {rw.repos.length === 1 ? "it was" : "they were"} and the
            conversation after it.
          </span>
          <button disabled={busy || running} onClick={() => void undo()} title={running ? "Not while the agent is working" : "Back to how this chat and its worktrees were just before the rewind"}>
            Undo rewind
          </button>
        </div>
      )}
      {turns === null ? (
        <div className="muted small">Loading…</div>
      ) : turns.length === 0 ? (
        <div className="muted small">No turns saved yet.</div>
      ) : (
        <ol className="turns-list">
          {[...turns].reverse().map((t) => (
            <li key={t.n} className="turn-row">
              <span className="turn-n">{t.n}</span>
              <span className={`turn-text${t.text ? "" : " muted"}`} title={t.text}>
                {turnLabel(t)}
              </span>
              <span className="turn-at muted small">{when(t.at)}</span>
              <button
                disabled={busy || running || !t.repos.length}
                onClick={() => void rewind(t)}
                title={running ? "Not while the agent is working" : t.repos.length ? `Back to how ${t.repos.map(repoLabel).join(", ")} and this chat were after this turn` : "This turn's worktrees were not saved"}
              >
                Rewind
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Fork… from the feature header: a new feature from a turn of one of its chats, its worktrees and chats as they were then. */
export function ForkDialog({ f, chats, onCancel }: { f: Feature; chats: Chat[]; onCancel: () => void }) {
  const own = chats.filter((c) => c.featureId === f.id && hasTurns(c, f));
  const [chatId, setChatId] = useState<string | undefined>(() => (own.find((c) => !c.repo) ?? own[0])?.id);
  const [turns] = useTurns(chatId);
  const [n, setN] = useState<number | null>(null);
  const [title, setTitle] = useState(`${f.title || nameLabel(f.name)} (fork)`);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(f.repos.map((r) => r.name)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The latest saved turn, once the chosen chat's turns are in.
  useEffect(() => setN(turns?.filter((t) => t.repos.length).at(-1)?.n ?? null), [turns]);
  const chosen = turns?.find((t) => t.n === n);
  const go = async () => {
    if (!chatId || n === null) return;
    setBusy(true);
    setError(null);
    const r = await api.forkFeature(f.id, chatId, n, { repos: [...picked], ...(title.trim() ? { title: title.trim() } : {}) });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onCancel();
    dispatch(`openFeature:${r.value.id}`);
  };
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="dialog fork-dialog" role="dialog">
        <DialogTitle onClose={onCancel} disabled={busy}>
          Fork {nameLabel(f.name)}
        </DialogTitle>
        <p className="muted">
          A new feature as this one was after a turn of one of its chats: new branches from where each was then, with that turn's uncommitted work, and
          the chats up to then. The same orchestra, Jira task, brief and plan. This feature stays as it is.
        </p>
        <label className="form-row">
          <span>Chat</span>
          <select value={chatId ?? ""} onChange={(e) => setChatId(e.target.value)}>
            {own.map((c) => (
              <option key={c.id} value={c.id}>
                {c.repo ? `${repoLabel(c.repo)}: ` : ""}
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <label className="form-row">
          <span>Turn</span>
          <select value={n ?? ""} disabled={!turns?.length} onChange={(e) => setN(Number(e.target.value))}>
            {turns === null && <option value="">Loading…</option>}
            {turns?.length === 0 && <option value="">No turns saved yet</option>}
            {[...(turns ?? [])].reverse().map((t) => (
              <option key={t.n} value={t.n} disabled={!t.repos.length}>
                {t.n}: {turnLabel(t)}
                {t.at ? ` (${when(t.at)})` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="form-row">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What it is about" />
        </label>
        <div className="continue-repos">
          {f.repos.map((r) => (
            <label key={r.name} title={chosen && !chosen.repos.includes(r.name) ? "Not saved at that turn: it starts from its branch as it is now, without uncommitted work" : undefined}>
              <input
                type="checkbox"
                checked={picked.has(r.name)}
                onChange={(e) => {
                  const next = new Set(picked);
                  if (e.target.checked) next.add(r.name);
                  else next.delete(r.name);
                  setPicked(next);
                }}
              />
              {repoLabel(r.name)}
              {chosen && !chosen.repos.includes(r.name) && <span className="muted small"> (as it is now)</span>}
            </label>
          ))}
        </div>
        {error && <div className="del">{error}</div>}
        <div className="row">
          <span className="spacer" />
          <button onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button className="primary" disabled={busy || !chatId || n === null || !picked.size} onClick={() => void go()}>
            {busy ? "Forking…" : "Fork"}
          </button>
        </div>
      </div>
    </div>
  );
}
