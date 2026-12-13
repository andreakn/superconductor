// A Slack workspace in memory, for the Commissions tests: channels of messages with threads, the bot's
// metadata, reactions, and Slack's own errors for what is not there.
import { numberToTs } from "../src/shared/commissions.ts";
import { SlackError, type SlackApi, type SlackMessage, type SlackMetadata } from "../src/main/core/slackbot.ts";

export const BOT_ID = "B0BOT";

/** Slack keeps a posted message's emoji as their names: the bot reads its own messages back changed. */
const NAMES: Record<string, string> = { "🎼": "musical_score", "⏸": "double_vertical_bar", "✅": "white_check_mark", "🟠": "large_orange_circle", "👍": "+1" };
const asSlackKeepsIt = (text: string): string => text.replace(/🎼|⏸|✅|🟠|👍/gu, (e) => `:${NAMES[e]}:`);

/** `startMs`: when the first message is written (each later one a second on). */
export function fakeSlack(startMs = 1734000000_000) {
  const channels = new Map<string, SlackMessage[]>();
  let clock = startMs * 1000;
  const calls: string[] = [];
  const next = () => numberToTs((clock += 1_000_000));
  const all = (channel: string) => {
    if (!channels.has(channel)) channels.set(channel, []);
    return channels.get(channel)!;
  };
  const find = (channel: string, ts: string) => all(channel).find((m) => m.ts === ts);
  const api: SlackApi = {
    whoAmI: async () => ({ userId: "UBOT", botId: BOT_ID, domain: "acme" }),
    post: async ({ channel, thread_ts, text, metadata }) => {
      calls.push(`post ${metadata?.event_type ?? "text"}`);
      const ts = next();
      all(channel).push({ ts, ...(thread_ts ? { thread_ts } : {}), bot_id: BOT_ID, text: asSlackKeepsIt(text), ...(metadata ? { metadata: metadata as SlackMessage["metadata"] } : {}) });
      return ts;
    },
    update: async ({ channel, ts, text, metadata }) => {
      calls.push(`update ${metadata?.event_type ?? "text"}`);
      const m = find(channel, ts);
      if (!m || m.bot_id !== BOT_ID) throw new SlackError("chat.update", "message_not_found", "Slack refused chat.update: message_not_found.");
      m.text = asSlackKeepsIt(text);
      if (metadata) m.metadata = metadata as SlackMessage["metadata"];
    },
    remove: async (channel, ts) => {
      calls.push("remove");
      channels.set(channel, all(channel).filter((m) => m.ts !== ts));
    },
    history: async (channel, oldest) => all(channel).filter((m) => (!m.thread_ts || m.thread_ts === m.ts) && m.ts >= oldest).reverse(),
    replies: async (channel, ts) => {
      const root = find(channel, ts);
      if (!root) throw new SlackError("conversations.replies", "thread_not_found", "Slack refused conversations.replies: thread_not_found.");
      return [root, ...all(channel).filter((m) => m.thread_ts === ts && m.ts !== ts)];
    },
    react: async (channel, ts, name) => react(channel, ts, name, "UBOT"),
    unreact: async (channel, ts, name) => {
      const m = find(channel, ts);
      if (!m) return;
      m.reactions = (m.reactions ?? []).map((r) => (r.name === name ? { ...r, users: (r.users ?? []).filter((u) => u !== "UBOT") } : r)).filter((r) => r.users?.length);
    },
  };
  function react(channel: string, ts: string, name: string, user: string) {
    const m = find(channel, ts);
    if (!m) return;
    const r = (m.reactions ??= []).find((x) => x.name === name);
    if (r) r.users = [...new Set([...(r.users ?? []), user])];
    else m.reactions.push({ name, users: [user] });
  }
  return {
    api,
    calls,
    /** A person writes in a channel (in a thread, given its ts): the message's ts. */
    say: (channel: string, user: string, text: string, thread_ts?: string, extra: Partial<SlackMessage> = {}) => {
      const ts = next();
      all(channel).push({ ts, user, text, ...(thread_ts ? { thread_ts } : {}), ...extra });
      return ts;
    },
    /** Another app of the workspace posts (with metadata that looks like ours). */
    otherBot: (channel: string, thread_ts: string, text: string, metadata?: SlackMetadata) => {
      const ts = next();
      all(channel).push({ ts, thread_ts, bot_id: "BOTHER", text, ...(metadata ? { metadata: metadata as SlackMessage["metadata"] } : {}) });
      return ts;
    },
    react,
    thread: (channel: string, ts: string) => [find(channel, ts), ...all(channel).filter((m) => m.thread_ts === ts && m.ts !== ts)].filter(Boolean) as SlackMessage[],
    message: find,
    /** A thread's root deleted (Slack leaves a tombstone when it has replies). */
    deleteRoot: (channel: string, ts: string) => {
      const m = find(channel, ts);
      if (m) Object.assign(m, { subtype: "tombstone", text: "This message was deleted.", user: undefined });
    },
  };
}
