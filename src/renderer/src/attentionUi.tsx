// Attention in the window: the state tag, a feature's state, and the inbox (the 🔔's list of what asked or finished).
import { useState } from "react";
import { ATTENTION_LABEL, type AttentionLine, featureAttention, type InboxEntry, unreadCount, waitingText } from "../../shared/attention.ts";
import type { Chat } from "../../shared/chat.ts";
import { agoText } from "../../shared/slack.ts";
import { nameLabel } from "../../shared/songs.ts";
import type { Feature, FeatureOverview } from "../../shared/types.ts";
import { chatLine, inboxEntries, readAll, readChat, useActivityVersion } from "./activity.ts";
import { repoLabel } from "./labels.ts";

/** A feature's state and line: the most urgent of its chats and repos (PRs, what the agents reported) and comments to bless. */
export function featureLine(f: Feature, chats: Chat[], ov: FeatureOverview | null | undefined): AttentionLine {
  return featureAttention({ chats: chats.filter((c) => c.featureId === f.id).map((c) => chatLine(c.id)), repos: ov?.repos ?? [], ...(f.autopilot?.blessing ? { blessing: f.autopilot.blessing } : {}) });
}

/** The state as a small tag; its title says what it waits for. */
export function StateTag({ line }: { line: AttentionLine }) {
  return (
    <span className={`state-tag st-${line.state}`} title={waitingText(line) || ATTENTION_LABEL[line.state]}>
      {ATTENTION_LABEL[line.state]}
    </span>
  );
}

/** The row's one-liner: "waiting for: …", only when something waits on the user. */
export function WaitingLine({ line }: { line: AttentionLine }) {
  if (!line.waitingFor || line.state === "working" || line.state === "done") return null;
  return (
    <span className={`ws-wait st-${line.state}`} title={waitingText(line)}>
      waiting for: {line.waitingFor}
    </span>
  );
}

const KIND_LABEL: Record<InboxEntry["kind"], string> = { needs: "asked", failing: "stopped", review: "finished" };
const mac = typeof navigator !== "undefined" && navigator.platform.toLowerCase().includes("mac");
export const NEXT_UNREAD_KEYS = mac ? "⇧⌘U" : "Ctrl+Shift+U";

/**
 * 🔔 n in the sidebar: the inbox, the last attention events (a chat asked, finished or stopped) newest first, unread
 * ones marked; a click opens the chat, and "Next unread" jumps to the most urgent unread one. `chats`: every live chat
 * (entries of chats since closed are left out); `wanting`: how many of them want the user now (the badge).
 */
export function Inbox({ chats, features, wanting, onOpen, onNext }: { chats: Chat[]; features: Feature[]; wanting: number; onOpen: (c: Chat) => void; onNext: () => void }) {
  const [open, setOpen] = useState(false);
  useActivityVersion();
  const byId = new Map(chats.map((c) => [c.id, c]));
  const entries = inboxEntries().filter((e) => byId.has(e.chatId));
  if (!entries.length && !wanting) return null;
  const unread = unreadCount(entries);
  const now = Date.now();
  return (
    <span className="info-wrap">
      <button
        className={`brand-icon bell${entries.some((e) => !e.read && e.kind === "needs") || chats.some((c) => chatLine(c.id).state === "needs") ? " needs" : ""}`}
        onClick={() => setOpen(!open)}
        title={`Inbox: ${unread ? `${unread} unread` : "nothing unread"}, ${wanting} chat${wanting === 1 ? "" : "s"} want${wanting === 1 ? "s" : ""} you now (${NEXT_UNREAD_KEYS}: next unread)`}
      >
        🔔{wanting > 0 && <span className="bell-count">{wanting}</span>}
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover bell-popover">
            <div className="inbox-head">
              <b>Inbox</b>
              <span className="spacer" />
              <button
                className="link small"
                disabled={!unread}
                title={`Open the most urgent unread one (${NEXT_UNREAD_KEYS})`}
                onClick={() => {
                  setOpen(false);
                  onNext();
                }}
              >
                Next unread
              </button>
              <button className="link small" disabled={!unread} onClick={() => readAll()}>
                Mark all read
              </button>
            </div>
            {entries.length === 0 && <span className="muted small inbox-empty">Nothing yet.</span>}
            {entries.map((e) => {
              const c = byId.get(e.chatId)!;
              const f = features.find((x) => x.id === c.featureId);
              const still = e.kind === "needs" && chatLine(c.id).state === "needs";
              return (
                <button
                  key={e.id}
                  className={`bell-row inbox-row${e.read ? " read" : ""}`}
                  onClick={() => {
                    setOpen(false);
                    readChat(c.id);
                    onOpen(c);
                  }}
                >
                  <b>{f ? f.title || nameLabel(f.name) : "?"}</b>
                  <span className="inbox-what">{c.repo ? `${repoLabel(c.repo)}'s chat` : c.title === "New chat" ? "feature chat" : c.title}</span>
                  <span className="muted small inbox-text">
                    <span className={`inbox-kind k-${e.kind}`}>{KIND_LABEL[e.kind]}</span>
                    {still ? " · still waiting" : ""} · {agoText(new Date(e.at).toISOString(), now)}
                    <br />
                    {e.text}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </span>
  );
}

