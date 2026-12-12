// Slack's Web API with the Commissions app's bot token (xoxb-…): the bot reads the repos' channels and their
// threads, posts and edits its own replies, and sets its emoji. The scopes it needs are in the setup guide
// (channels:history, groups:history, chat:write, reactions:read, reactions:write, …). Each call is one form
// POST; blocks and metadata travel as JSON strings, as Slack takes them.

type Raw = Record<string, any>;

/** Metadata Slack keeps on a message, invisible to people (read back with include_all_metadata). */
export type SlackMetadata = { event_type: string; event_payload: Record<string, unknown> };

/** A message as the bot reads it. */
export type SlackMessage = {
  ts: string;
  thread_ts?: string;
  user?: string;
  bot_id?: string;
  subtype?: string;
  text?: string;
  edited?: { user?: string; ts?: string };
  metadata?: { event_type?: string; event_payload?: Record<string, any> };
  reactions?: { name: string; users?: string[]; count?: number }[];
  files?: { id: string; name?: string; url_private?: string; mimetype?: string }[];
  reply_count?: number;
  latest_reply?: string;
};

/** What the Commissions carrier needs of Slack (SlackBot, or a fake in the tests). */
export type SlackApi = {
  /** The bot's own ids, and the workspace's domain ("acme" of acme.slack.com). */
  whoAmI(): Promise<{ userId: string; botId: string; domain: string }>;
  /** A message (a thread reply with `thread_ts`); Markdown is rendered as Markdown. Its ts. */
  post(m: { channel: string; thread_ts?: string; text: string; metadata?: SlackMetadata }): Promise<string>;
  update(m: { channel: string; ts: string; text: string; metadata?: SlackMetadata }): Promise<void>;
  remove(channel: string, ts: string): Promise<void>;
  /** The channel's top-level messages since `oldest` (a ts), newest first. */
  history(channel: string, oldest: string): Promise<SlackMessage[]>;
  /** A thread: its first message, then the replies in order. Throws "thread_not_found" when the message is gone. */
  replies(channel: string, ts: string): Promise<SlackMessage[]>;
  react(channel: string, ts: string, name: string): Promise<void>;
  unreact(channel: string, ts: string, name: string): Promise<void>;
};

/** Slack's answer to a call that failed: its error code, in words where it helps. */
export class SlackError extends Error {
  readonly method: string;
  readonly code: string;
  constructor(method: string, code: string, message: string) {
    super(message);
    this.method = method;
    this.code = code;
  }
}

/** Slack's error codes in words, with what to do about the common ones. */
export function slackBotError(method: string, code: string, needed?: string): string {
  switch (code) {
    case "invalid_auth":
    case "not_authed":
    case "token_revoked":
    case "account_inactive":
      return "Slack does not accept the Commissions bot token: paste a new one in Configure → Music & Jira → Commissions.";
    case "missing_scope":
      return `The Commissions app lacks a scope${needed ? ` (${needed})` : ""}: add it under OAuth & Permissions, reinstall the app, and paste the new bot token.`;
    case "not_in_channel":
    case "channel_not_found":
      return "The Superconductor bot is not in that channel: /invite @Superconductor there (and check the channel ID in Configure → Orchestras → Unsupervised).";
    case "ratelimited":
      return "Slack asks to slow down (rate limited): it is tried again shortly.";
    default:
      return `Slack refused ${method}: ${code}.`;
  }
}

/** Errors Slack gives for something already so: not failures. */
const HARMLESS: Record<string, string[]> = {
  "reactions.add": ["already_reacted"],
  "reactions.remove": ["no_reaction"],
  "chat.delete": ["message_not_found"],
};

export class SlackBot implements SlackApi {
  private me?: { userId: string; botId: string; domain: string };
  private token: string;
  private fetchFn: typeof fetch;
  constructor(token: string, fetchFn: typeof fetch = fetch) {
    this.token = token;
    this.fetchFn = fetchFn;
  }

  private async call(method: string, params: Record<string, string | undefined>): Promise<Raw> {
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined) body.set(k, v);
    const res = await this.fetchFn(`https://slack.com/api/${method}`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/x-www-form-urlencoded; charset=utf-8" },
      body: body.toString(),
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 429) throw new SlackError(method, "ratelimited", slackBotError(method, "ratelimited"));
    if (!res.ok) throw new SlackError(method, `http_${res.status}`, `Slack answered ${res.status} to ${method}.`);
    const b = (await res.json()) as Raw;
    if (!b.ok) {
      const code = String(b.error ?? "unknown_error");
      if (HARMLESS[method]?.includes(code)) return b;
      throw new SlackError(method, code, slackBotError(method, code, b.needed));
    }
    return b;
  }

  async whoAmI(): Promise<{ userId: string; botId: string; domain: string }> {
    if (this.me) return this.me;
    const b = await this.call("auth.test", {});
    const domain = /^https:\/\/([^.]+)\.slack\.com/.exec(String(b.url ?? ""))?.[1] ?? "";
    this.me = { userId: String(b.user_id ?? ""), botId: String(b.bot_id ?? ""), domain };
    return this.me;
  }

  async post(m: { channel: string; thread_ts?: string; text: string; metadata?: SlackMetadata }): Promise<string> {
    const base = { channel: m.channel, thread_ts: m.thread_ts, text: m.text, unfurl_links: "false", ...(m.metadata ? { metadata: JSON.stringify(m.metadata) } : {}) };
    try {
      return String((await this.call("chat.postMessage", { ...base, blocks: markdownBlocks(m.text) })).ts);
    } catch (e) {
      // A workspace that does not take the markdown block: the text alone (Slack's own mrkdwn).
      if (!(e instanceof SlackError) || e.code !== "invalid_blocks") throw e;
      return String((await this.call("chat.postMessage", base)).ts);
    }
  }

  async update(m: { channel: string; ts: string; text: string; metadata?: SlackMetadata }): Promise<void> {
    const base = { channel: m.channel, ts: m.ts, text: m.text, ...(m.metadata ? { metadata: JSON.stringify(m.metadata) } : {}) };
    try {
      await this.call("chat.update", { ...base, blocks: markdownBlocks(m.text) });
    } catch (e) {
      if (!(e instanceof SlackError) || e.code !== "invalid_blocks") throw e;
      await this.call("chat.update", base);
    }
  }

  async remove(channel: string, ts: string): Promise<void> {
    await this.call("chat.delete", { channel, ts });
  }

  async history(channel: string, oldest: string): Promise<SlackMessage[]> {
    return this.pages("conversations.history", { channel, oldest });
  }

  async replies(channel: string, ts: string): Promise<SlackMessage[]> {
    return this.pages("conversations.replies", { channel, ts });
  }

  /** Every page of a conversations.* listing (at most 10 of 200). */
  private async pages(method: string, params: Record<string, string>): Promise<SlackMessage[]> {
    const out: SlackMessage[] = [];
    let cursor = "";
    for (let page = 0; page < 10; page++) {
      const b = await this.call(method, { ...params, limit: "200", include_all_metadata: "true", ...(cursor ? { cursor } : {}) });
      out.push(...((b.messages ?? []) as SlackMessage[]));
      cursor = b.response_metadata?.next_cursor ?? "";
      if (!cursor || !b.has_more) break;
    }
    return out;
  }

  async react(channel: string, ts: string, name: string): Promise<void> {
    await this.call("reactions.add", { channel, timestamp: ts, name });
  }

  async unreact(channel: string, ts: string, name: string): Promise<void> {
    await this.call("reactions.remove", { channel, timestamp: ts, name });
  }
}

/** Markdown as Slack's markdown block renders it (standard Markdown, up to 12,000 characters). */
function markdownBlocks(text: string): string {
  return JSON.stringify([{ type: "markdown", text: text.length > 12_000 ? `${text.slice(0, 11_990)}\n\n…` : text }]);
}
