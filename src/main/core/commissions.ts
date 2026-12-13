// Commissions: wishes carried by a Slack thread (decision 349). Each repo has its own channel; a top-level
// message there from someone on the allowlist is a Commission, and its thread is everything a wish's issue
// is: the bot's first reply is the status card (stage, tags it needs, agents: in the message's metadata,
// edited in place), claims are bot replies of their own (edited for each heartbeat, deleted when let go),
// and the rest of the thread is the conversation: the plan, questions, your answers, verification.
//
// The Supervisor reads it all through WishIssue (core/supervisor.ts), as it reads an issue: `n` is your
// message's ts as an integer (shared/commissions.ts tsToNumber), `path` the repo's checkout (its channel is
// looked up from it). Every instance shares the one bot, so whose a claim is is in the claim itself, as on
// GitHub, where every comment is the same login's.
import { holderOf, type Claim } from "../../shared/claims.ts";
import {
  CANCEL_EMOJI,
  osTargets,
  HOLD_HEADING,
  isOkEmoji,
  cardMetadata,
  cardText,
  claimMetadata,
  claimText,
  type CommissionCard,
  commissionLabels,
  commissionTitle,
  fromSlackText,
  numberToTs,
  parseCard,
  parseClaimMetadata,
  STAGE_EMOJI,
  threadLink,
  tsDate,
  tsToNumber,
} from "../../shared/commissions.ts";
import type { Wish, WishStage } from "../../shared/types.ts";
import type { SlackApi, SlackMessage } from "./slackbot.ts";
import { answersSince, type WishIssue } from "./supervisor.ts";
import { PLAN_HEADING, prStateFor, type Runner, stageOf, type TakeoverEvidence, type WishView } from "./wishes.ts";

/** How Superconductor's own messages are attributed in a Commission's conversation. */
export const BOT_AUTHOR = "superconductor";
/** How long a thread read is reused: far below a claim's 2 h staleness, so no takeover ever rests on an old read. */
const FRESH_MS = 20_000;
/** Slack's free plan shows 90 days: older messages are gone, and so is a Commission still open then. */
const HISTORY_MS = 90 * 24 * 3_600_000;

export type CommissionsDeps = {
  slack: SlackApi;
  /** The Commissions channel of the repo checked out at `path` (none: the repo has no channel). */
  channelOf(path: string): string | undefined;
  /** The Slack member ids whose messages count: they create, answer and cancel Commissions. */
  people(): string[];
  /** gh and git in the repo's checkout (the takeover audit's PR and branch evidence). */
  run: Runner;
  now(): number;
};

/** A thread as read: your message, the card (the first one), the claims, the conversation. */
type Thread = {
  root?: SlackMessage;
  card?: { ts: string; card: CommissionCard };
  /** Later cards (two instances made one at once): the first stays, these go. */
  extraCards: string[];
  claims: Claim[];
  conversation: SlackMessage[];
  /** Messages not from you or the bot (left out of what the agents read). */
  hidden: number;
  cancelled: boolean;
};

const unescapeSlack = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

export class Commissions implements WishIssue {
  private d: CommissionsDeps;
  private cache = new Map<string, { at: number; thread: Thread }>();

  constructor(d: CommissionsDeps) {
    this.d = d;
  }

  private channel(path: string): string {
    const c = this.d.channelOf(path);
    if (!c) throw new Error("This repo has no Commissions channel (Configure → Slack).");
    return c;
  }

  private mine(m: SlackMessage, botId: string): boolean {
    return Boolean(m.bot_id) && m.bot_id === botId;
  }

  private yours(m: SlackMessage): boolean {
    return !m.bot_id && Boolean(m.user) && this.d.people().includes(m.user!);
  }

  /** The thread now (a read at most FRESH_MS old, unless `fresh`). */
  private async thread(channel: string, n: number, fresh = false): Promise<Thread> {
    const key = `${channel}:${n}`;
    const hit = this.cache.get(key);
    if (!fresh && hit && this.d.now() - hit.at < FRESH_MS) return hit.thread;
    const { botId } = await this.d.slack.whoAmI();
    let messages: SlackMessage[];
    try {
      messages = await this.d.slack.replies(channel, numberToTs(n));
    } catch (e) {
      if (/thread_not_found|message_not_found/.test(String((e as { code?: string }).code ?? (e as Error).message))) messages = [];
      else throw e;
    }
    const ts = numberToTs(n);
    const root = messages.find((m) => m.ts === ts && m.subtype !== "tombstone");
    const t: Thread = { ...(root ? { root } : {}), extraCards: [], claims: [], conversation: [], hidden: 0, cancelled: false };
    for (const m of messages) {
      if (m.ts === ts) continue;
      if (this.mine(m, botId)) {
        const card = parseCard(m.metadata as never);
        if (card) {
          if (!t.card) t.card = { ts: m.ts, card };
          else t.extraCards.push(m.ts);
          continue;
        }
        const id = tsToNumber(m.ts);
        const claim = id !== undefined ? parseClaimMetadata(id, m.metadata as never) : undefined;
        if (claim) t.claims.push(claim);
        else t.conversation.push(m);
      } else if (this.yours(m)) t.conversation.push(m);
      else t.hidden++;
    }
    t.cancelled = Boolean(root?.reactions?.some((r) => r.name === CANCEL_EMOJI && (r.users ?? []).some((u) => this.d.people().includes(u))));
    this.cache.set(key, { at: this.d.now(), thread: t });
    return t;
  }

  private forget(channel: string, n: number): void {
    this.cache.delete(`${channel}:${n}`);
  }

  /** The conversation as the agents read it: the bot's messages as posted (Markdown), yours as Markdown. */
  private comments(t: Thread): { author: string; body: string; at: string }[] {
    // The conversation holds only the bot's messages and yours (thread()).
    return t.conversation.map((m) => {
      const n = tsToNumber(m.ts) ?? 0;
      const bot = Boolean(m.bot_id);
      const files = (m.files ?? []).map((f) => `[attached: ${f.name ?? f.id}]`).join(" ");
      // The bot's own text comes back as posted, but for Slack's three escapes.
      const body = bot ? unescapeSlack(m.text ?? "") : [fromSlackText(m.text ?? ""), files].filter(Boolean).join("\n\n");
      return { author: bot ? BOT_AUTHOR : (m.user ?? ""), body, at: tsDate(n) };
    });
  }

  /** Whether you have answered since Superconductor last asked (a reply of yours after its question). */
  private answered(t: Thread): boolean {
    return answersSince(this.comments(t)).some((c) => c.author !== BOT_AUTHOR);
  }

  /** The open Commissions in a repo's channel: your top-level messages of the last 90 days, not merged or cancelled. Anyone else's are listed untrusted. */
  async list(repo: { name: string; path: string }): Promise<Wish[]> {
    const channel = this.d.channelOf(repo.path);
    if (!channel) return [];
    const [{ domain }, top] = await Promise.all([this.d.slack.whoAmI(), this.d.slack.history(channel, `${Math.floor((this.d.now() - HISTORY_MS) / 1000)}.000000`)]);
    const out: Wish[] = [];
    for (const m of top) {
      if (m.bot_id || !m.user || (m.subtype && m.subtype !== "file_share") || (m.thread_ts && m.thread_ts !== m.ts)) continue;
      const n = tsToNumber(m.ts);
      if (n === undefined) continue;
      const trusted = this.d.people().includes(m.user);
      if (!trusted) {
        out.push({ repo: repo.name, number: n, carrier: "slack", title: commissionTitle(m.text ?? ""), body: "", url: threadLink(domain, channel, n), labels: ["wish"], createdAt: tsDate(n), author: m.user, stage: "new", trusted: false, untrustedWhy: `written by ${m.user}` });
        continue;
      }
      const t = await this.thread(channel, n);
      if (!t.root || t.cancelled) continue;
      const holder = holderOf(t.claims);
      // Your OS emoji (in the text, or reacted by you) aim it like the logo picker of Add a wish.
      const mine = (t.root.reactions ?? []).filter((r) => (r.users ?? []).some((u) => this.d.people().includes(u))).map((r) => r.name);
      const aimed = osTargets(t.root.text ?? "", mine);
      const card = aimed.length ? { ...(t.card?.card ?? { stage: "new" as const }), needs: [...new Set([...(t.card?.card.needs ?? []), ...aimed])] } : t.card?.card;
      const labels = commissionLabels(card, holder, this.answered(t));
      const stage = stageOf(labels);
      if (stage === "merged") continue;
      out.push({
        repo: repo.name,
        number: n,
        carrier: "slack",
        title: commissionTitle(t.root.text ?? ""),
        body: fromSlackText(t.root.text ?? ""),
        url: threadLink(domain, channel, n),
        labels,
        createdAt: tsDate(n),
        author: m.user,
        stage,
        ...(t.card?.card.agents ? { agents: t.card.card.agents } : {}),
        ...(holder ? { claim: holder } : {}),
        trusted: true,
      });
    }
    return out.sort((a, b) => a.number - b.number);
  }

  /**
   * Changes the card (made if there is none yet). Two instances making one at once: the first stays, later
   * ones are deleted. Read fresh first, so a change is made to what the card says now.
   */
  private async writeCard(path: string, n: number, change: (c: CommissionCard) => CommissionCard): Promise<CommissionCard> {
    const channel = this.channel(path);
    let t = await this.thread(channel, n, true);
    if (!t.root) throw new Error("The Commission's message is gone.");
    const holder = holderOf(t.claims)?.by;
    if (!t.card) {
      const card = change({ stage: "new" });
      await this.d.slack.post({ channel, thread_ts: numberToTs(n), text: cardText(card, holder), metadata: cardMetadata(card) });
      t = await this.thread(channel, n, true);
      for (const ts of t.extraCards) await this.d.slack.remove(channel, ts).catch(() => {});
      if (!t.extraCards.length || !t.card) return card;
    } else for (const ts of t.extraCards) await this.d.slack.remove(channel, ts).catch(() => {});
    const card = change(t.card!.card);
    await this.d.slack.update({ channel, ts: t.card!.ts, text: cardText(card, holder), metadata: cardMetadata(card) });
    this.forget(channel, n);
    return card;
  }

  async comment(path: string, n: number, body: string): Promise<void> {
    const channel = this.channel(path);
    await this.d.slack.post({ channel, thread_ts: numberToTs(n), text: body });
    this.forget(channel, n);
  }

  /** The card's stage, and the emoji on your message follows it. */
  async setStage(path: string, n: number, stage: WishStage): Promise<void> {
    const channel = this.channel(path);
    let was: WishStage | undefined;
    await this.writeCard(path, n, (c) => ((was = c.stage), { ...c, stage }));
    const ts = numberToTs(n);
    const old = was && STAGE_EMOJI[was];
    if (old && old !== STAGE_EMOJI[stage]) await this.d.slack.unreact(channel, ts, old).catch(() => {});
    const now = STAGE_EMOJI[stage];
    if (now) await this.d.slack.react(channel, ts, now).catch(() => {});
  }

  async labels(path: string, n: number): Promise<string[]> {
    const t = await this.thread(this.channel(path), n, true);
    return commissionLabels(t.card?.card, holderOf(t.claims), this.answered(t));
  }

  /** Open while your message is there and you have not cancelled it (❌ on it). */
  async open(path: string, n: number): Promise<boolean> {
    const t = await this.thread(this.channel(path), n, true);
    return Boolean(t.root) && !t.cancelled;
  }

  async view(path: string, n: number): Promise<WishView> {
    const channel = this.channel(path);
    const t = await this.thread(channel, n, true);
    if (!t.root) throw new Error("The Commission's message is gone.");
    const comments = this.comments(t);
    if (!this.yours(t.root)) return { title: "", body: "", comments: [], hiddenComments: t.hidden, trusted: false, untrustedWhy: `written by ${t.root.user ?? "someone else"}` };
    const files = (t.root.files ?? []).map((f) => `[attached: ${f.name ?? f.id}]`).join(" ");
    return {
      title: commissionTitle(t.root.text ?? ""),
      body: [fromSlackText(t.root.text ?? ""), files].filter(Boolean).join("\n\n"),
      ...(t.card?.card.agents ? { agents: t.card.card.agents } : {}),
      comments,
      hiddenComments: t.hidden,
      trusted: true,
    };
  }

  async claims(path: string, n: number): Promise<Claim[]> {
    return [...(await this.thread(this.channel(path), n, true)).claims];
  }

  /**
   * The takeover audit's evidence: the card's stage, the plan posted in the thread, whether one of
   * `branches` exists (or a PR's branch does), and the state of a PR that links the thread.
   */
  async audit(path: string, n: number, branches: string[]): Promise<TakeoverEvidence> {
    const channel = this.channel(path);
    const t = await this.thread(channel, n, true);
    const labels = commissionLabels(t.card?.card, holderOf(t.claims), this.answered(t));
    const plans = this.comments(t).filter((c) => c.author === BOT_AUTHOR && c.body.startsWith(PLAN_HEADING));
    const plan = plans.at(-1)?.body.slice(PLAN_HEADING.length).trim();
    let prs: { state?: string; body?: string; headRefName?: string }[] = [];
    try {
      prs = JSON.parse(await this.d.run("gh", ["pr", "list", "--state", "all", "--search", `p${n}`, "--json", "number,state,body,headRefName", "--limit", "30"], path)) as typeof prs;
    } catch {
      prs = [];
    }
    // A PR of this Commission links its thread (wishPrLine): read as "Closes #n" is for an issue.
    const linked = prs.filter((p) => (p.body ?? "").includes(`/archives/${channel}/p${n}`)).map((p) => ({ ...p, body: `Closes #${n}` }));
    const prState = prStateFor(n, linked);
    let hasBranch = false;
    for (const b of [...new Set([...branches, ...linked.map((p) => p.headRefName ?? "").filter(Boolean)])]) {
      const local = await this.d.run("git", ["branch", "--list", b], path).catch(() => "");
      const remote = await this.d.run("git", ["ls-remote", "--heads", "origin", b], path).catch(() => "");
      if (local.trim() || remote.trim()) hasBranch = true;
    }
    return { stage: stageOf(labels), hasPlanComment: plans.length > 0, ...(plan ? { plan } : {}), hasBranch, prState };
  }

  /** A claim: a reply of its own, its id the reply's ts. */
  async claim(path: string, n: number, c: Omit<Claim, "id">): Promise<number> {
    const channel = this.channel(path);
    const ts = await this.d.slack.post({ channel, thread_ts: numberToTs(n), text: claimText(c), metadata: claimMetadata(c) });
    this.forget(channel, n);
    const id = tsToNumber(ts);
    if (id === undefined) throw new Error(`Slack gave the claim an odd ts (${ts}).`);
    return id;
  }

  /** The heartbeat: the claim edited in place. Throws when it is gone (as GitHub's 404). */
  async beat(path: string, id: number, c: Omit<Claim, "id">): Promise<void> {
    await this.d.slack.update({ channel: this.channel(path), ts: numberToTs(id), text: claimText(c), metadata: claimMetadata(c) });
    this.cache.clear();
  }

  async unclaim(path: string, id: number): Promise<void> {
    await this.d.slack.remove(this.channel(path), numberToTs(id));
    this.cache.clear();
  }

  /** Who holds it is the claims' to say (holderOf); the card only shows it. */
  async setHolder(path: string, n: number, _by: string | undefined): Promise<void> {
    await this.writeCard(path, n, (c) => c);
  }

  async addNeeds(path: string, n: number, tags: string[]): Promise<void> {
    await this.writeCard(path, n, (c) => ({ ...c, needs: [...new Set([...(c.needs ?? []), ...tags])] }));
  }

  /** What the "waits for you" message adds at 🟠 Medium (shared/commissions.ts OK_EMOJI). */
  readonly riskOkHint = "React 👍 to this message to mark it OK at 🟠 Medium: it then merges once CI passes.";

  /**
   * Whether one of your people has put 👍 (any skin tone) on the latest "waits for you" message: OK at
   * 🟠 Medium, as the app's button. A 👍 anywhere else in the thread, or from anyone else, means nothing.
   */
  async riskApproved(path: string, n: number): Promise<boolean> {
    const t = await this.thread(this.channel(path), n, true);
    const held = t.conversation.filter((m) => Boolean(m.bot_id) && unescapeSlack(m.text ?? "").startsWith(HOLD_HEADING)).at(-1);
    return Boolean(held?.reactions?.some((r) => isOkEmoji(r.name) && (r.users ?? []).some((u) => this.d.people().includes(u))));
  }
}
