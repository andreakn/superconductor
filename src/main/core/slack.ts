// Slack's Web API with one orchestra's user token: messages go out as the user. The token needs the
// user scopes chat:write (post), im:write (open a DM) and users:read (find people to link).
import { channelLabel, slackDomain, type SlackPerson, type SlackSend, type SlackSent, sendText } from "../../shared/slack.ts";

type Raw = Record<string, any>;
export type SlackDirectoryPerson = SlackPerson & { display?: string };

export class Slack {
  private token: string;
  private fetchFn: typeof fetch;
  constructor(token: string, fetchFn: typeof fetch = fetch) {
    this.token = token;
    this.fetchFn = fetchFn;
  }

  private async call(method: string, params: Record<string, string>): Promise<Raw> {
    const res = await this.fetchFn(`https://slack.com/api/${method}`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.token}`, "content-type": "application/x-www-form-urlencoded; charset=utf-8" },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Slack answered ${res.status} to ${method}.`);
    const body = (await res.json()) as Raw;
    if (!body.ok) throw new Error(slackError(method, String(body.error ?? "unknown_error"), body.needed));
    return body;
  }

  /** Who the token is, and its workspace's domain ("acme" of acme.slack.com). */
  async whoAmI(): Promise<{ user: string; team: string; domain: string }> {
    const b = await this.call("auth.test", {});
    return { user: String(b.user ?? ""), team: String(b.team ?? ""), domain: slackDomain(String(b.url ?? "")) };
  }

  /** Every active person in the workspace (no bots, no deactivated accounts). */
  async people(): Promise<SlackDirectoryPerson[]> {
    const out: SlackDirectoryPerson[] = [];
    let cursor = "";
    for (let page = 0; page < 50; page++) {
      const b = await this.call("users.list", { limit: "200", ...(cursor ? { cursor } : {}) });
      for (const m of (b.members ?? []) as Raw[]) {
        if (m.deleted || m.is_bot || m.id === "USLACKBOT") continue;
        const name = m.profile?.real_name || m.real_name || m.name;
        const display = m.profile?.display_name || undefined;
        out.push({ id: m.id, name, ...(m.name ? { handle: m.name } : {}), ...(display ? { display } : {}) });
      }
      cursor = b.response_metadata?.next_cursor ?? "";
      if (!cursor) break;
    }
    return out;
  }

  /** Sends one message; with its link when Slack gives one. */
  async send(s: SlackSend): Promise<SlackSent> {
    try {
      const channel = s.to.kind === "dm" ? String((await this.call("conversations.open", { users: s.to.person.id })).channel?.id) : channelLabel(s.to.channel);
      const posted = await this.call("chat.postMessage", { channel, text: sendText(s) });
      const link = await this.call("chat.getPermalink", { channel: String(posted.channel), message_ts: String(posted.ts) })
        .then((b) => String(b.permalink))
        .catch(() => undefined);
      return { to: s.to, ok: true, ...(link ? { link } : {}) };
    } catch (e) {
      return { to: s.to, ok: false, error: (e as Error).message };
    }
  }
}

/** Slack's error codes in words, with what to do about the common ones. */
export function slackError(method: string, code: string, needed?: string): string {
  switch (code) {
    case "invalid_auth":
    case "not_authed":
    case "token_revoked":
    case "account_inactive":
      return "Slack does not accept the orchestra's token: paste a new one in Configure → Orchestras → Slack.";
    case "missing_scope":
      return `The Slack token lacks a scope${needed ? ` (${needed})` : ""}: give the Slack app the user scopes chat:write, im:write and users:read, reinstall it, and paste the new token.`;
    case "channel_not_found":
      return "Slack knows no such channel (or you are not in it): use the channel's name, or its link from Copy link.";
    case "not_in_channel":
      return "You are not in that channel: join it in Slack first.";
    case "ratelimited":
      return "Slack asks to slow down: try again in a minute.";
    default:
      return `Slack's ${method} failed: ${code}.`;
  }
}
