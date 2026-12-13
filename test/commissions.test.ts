// Commissions: wishes carried by a Slack thread. The pure parts (ts numbers, the card, the labels a thread
// stands for, Slack's text), the carrier over a fake workspace, the bot's Web API calls, and Socket Mode.
import assert from "node:assert/strict";
import { test } from "node:test";
import { holderOf } from "../src/shared/claims.ts";
import { cardMetadata, commissionLabels, commissionTitle, fromSlackText, osTargets, numberToTs, parseCard, parseClaimMetadata, threadLink, tsToNumber } from "../src/shared/commissions.ts";
import { Commissions } from "../src/main/core/commissions.ts";
import type { Runner } from "../src/main/core/wishes.ts";
import { SlackBot, SlackError } from "../src/main/core/slackbot.ts";
import { backoffMs, SlackSocket, type SlackSocketEvent } from "../src/main/core/slacksocket.ts";
import { BOT_ID, fakeSlack } from "./fakeslack.ts";
import { applyConfigInput, commissionsTokens, configView, type SecretCodec } from "../src/main/core/config.ts";

test("a Slack ts is an exact, ordered integer and back", () => {
  assert.equal(tsToNumber("1734000000.123456"), 1734000000123456);
  assert.equal(numberToTs(1734000000123456), "1734000000.123456");
  assert.equal(numberToTs(1734000000000001), "1734000000.000001", "leading zeros kept");
  assert.ok(tsToNumber("1734000000.000002")! > tsToNumber("1734000000.000001")!);
  assert.ok(tsToNumber("1734000001.000000")! > tsToNumber("1734000000.999999")!);
  for (const bad of ["", "1734000000", "1734000000.12345", "x.123456", undefined]) assert.equal(tsToNumber(bad), undefined, String(bad));
  assert.ok(Number.isSafeInteger(tsToNumber("9000000000.999999")), "safe until the year 2255");
  assert.equal(threadLink("acme", "C1", 1734000000123456), "https://acme.slack.com/archives/C1/p1734000000123456");
});

test("a thread stands for the labels an issue would have: stage (needs-human gone once you answered), holder, needs, not-by", () => {
  const claim = { id: 5, by: "mac", at: "t", beat: "t" };
  assert.deepEqual(commissionLabels(undefined, undefined, false), ["wish"], "no card yet: new");
  assert.deepEqual(commissionLabels({ stage: "implementing", needs: ["mac"], notBy: "pc" }, claim, false), ["wish", "sc:in-progress", "sc:by:mac", "sc:on:mac", "sc:not-by:pc"]);
  assert.deepEqual(commissionLabels({ stage: "needs-human" }, claim, false), ["wish", "sc:needs-human", "sc:by:mac"]);
  assert.deepEqual(commissionLabels({ stage: "needs-human" }, claim, true), ["wish", "sc:by:mac"], "answered: it carries on");
});

test("an OS emoji in the message or as your reaction aims the Commission at that OS", () => {
  assert.deepEqual(osTargets("Fix the dock :apple-logo:"), ["mac"]);
  assert.deepEqual(osTargets("Fix the installer :window:"), ["windows"]);
  assert.deepEqual(osTargets("Fix it", ["Windows_Logo"]), ["windows"]);
  assert.deepEqual(osTargets("Fix it :apple: :windows:"), [], "both named: no single machine suits");
  assert.deepEqual(osTargets("a :tada: plain one"), []);
});

test("the card and claims are read only from well-formed metadata", () => {
  assert.deepEqual(parseCard(cardMetadata({ stage: "pr", needs: ["mac"] })), { stage: "pr", needs: ["mac"] });
  assert.equal(parseCard({ event_type: "superconductor_card", event_payload: { json: '{"stage":"bogus"}' } }), undefined);
  assert.equal(parseCard({ event_type: "superconductor_card", event_payload: { json: "{not json" } }), undefined);
  assert.equal(parseCard({ event_type: "other", event_payload: { json: '{"stage":"pr"}' } }), undefined);
  assert.deepEqual(parseClaimMetadata(7, { event_type: "superconductor_claim", event_payload: { json: JSON.stringify({ by: "pc", at: "a", beat: "b", n: 2 }) } }), { id: 7, by: "pc", at: "a", beat: "b", n: 2 });
  assert.equal(parseClaimMetadata(7, { event_type: "superconductor_claim", event_payload: { json: JSON.stringify({ at: "a" }) } }), undefined, "no one claims it");
});

test("Slack's text is read as Markdown; the title is its first line", () => {
  assert.equal(fromSlackText("See <https://x.io/a|the docs> &amp; <https://y.io> &lt;b&gt; for <@U123>, in <#C9|web>"), "See [the docs](https://x.io/a) & https://y.io <b> for @U123, in #web");
  assert.equal(commissionTitle("\n  Add a dark mode toggle  \nto the settings"), "Add a dark mode toggle");
  assert.equal(commissionTitle("x".repeat(100)).length, 80);
});

const C = "C1";
const ME = "U1";
function carrier(now = () => Date.parse("2024-12-13T00:00:00Z"), run: Runner = async () => "[]") {
  const slack = fakeSlack();
  const c = new Commissions({ slack: slack.api, channelOf: (path) => (path === "/w" ? C : undefined), people: () => [ME], run, now });
  return { slack, c, repo: { name: "web", path: "/w" } };
}

test("the channel's Commissions: your top-level messages, not replies, the bot's, cancelled or merged ones; others' untrusted", async () => {
  const { slack, c, repo } = carrier();
  const a = slack.say(C, ME, "Add a dark mode toggle\n\nIn settings.");
  slack.say(C, ME, "a reply is not a Commission", a);
  slack.say(C, "U2", "Make it pink");
  const cancelled = slack.say(C, ME, "Never mind this");
  slack.react(C, cancelled, "x", ME);
  const merged = slack.say(C, ME, "Done already");
  await c.setStage("/w", tsToNumber(merged)!, "merged");
  const otherCancel = slack.say(C, ME, "Someone else's ❌ does not cancel it");
  slack.react(C, otherCancel, "x", "U2");
  slack.say(C, ME, "joined", undefined, { subtype: "channel_join" });

  const list = await c.list(repo);
  const mine = list.filter((w) => w.trusted);
  assert.deepEqual(mine.map((w) => w.title), ["Add a dark mode toggle", "Someone else's ❌ does not cancel it"]);
  const w = mine[0];
  assert.deepEqual(
    { number: w.number, carrier: w.carrier, url: w.url, stage: w.stage, labels: w.labels, author: w.author, body: w.body },
    { number: tsToNumber(a), carrier: "slack", url: `https://acme.slack.com/archives/C1/p${tsToNumber(a)}`, stage: "new", labels: ["wish"], author: ME, body: "Add a dark mode toggle\n\nIn settings." },
  );
  assert.deepEqual(list.filter((x) => !x.trusted).map((x) => x.untrustedWhy), ["written by U2"]);
  assert.deepEqual(await c.list({ name: "api", path: "/a" }), [], "a repo without a channel has none");
});

test("the status card is made once, changed in place, and the emoji on your message follows the stage", async () => {
  const { slack, c } = carrier();
  const ts = slack.say(C, ME, "Add it");
  const n = tsToNumber(ts)!;
  await c.setStage("/w", n, "triaging");
  await c.setStage("/w", n, "implementing");
  await c.addNeeds("/w", n, ["mac"]);
  const cards = slack.thread(C, ts).filter((m) => parseCard(m.metadata as never));
  assert.equal(cards.length, 1);
  assert.deepEqual(parseCard(cards[0].metadata as never), { stage: "implementing", needs: ["mac"] });
  assert.match(cards[0].text ?? "", /Implementing.*needs mac/);
  assert.deepEqual(slack.message(C, ts)?.reactions?.map((r) => r.name), ["hammer_and_wrench"], "🔍 replaced by 🛠️");
  assert.deepEqual(await c.labels("/w", n), ["wish", "sc:in-progress", "sc:on:mac"]);
});

test("two instances making the card at once: the first stays, the later one is deleted", async () => {
  const { slack, c } = carrier();
  const ts = slack.say(C, ME, "Add it");
  // Another instance's card got there first.
  await slack.api.post({ channel: C, thread_ts: ts, text: "card", metadata: cardMetadata({ stage: "triaging" }) });
  await slack.api.post({ channel: C, thread_ts: ts, text: "card", metadata: cardMetadata({ stage: "new" }) });
  await c.setStage("/w", tsToNumber(ts)!, "implementing");
  const cards = slack.thread(C, ts).filter((m) => parseCard(m.metadata as never));
  assert.equal(cards.length, 1);
  assert.equal(parseCard(cards[0].metadata as never)?.stage, "implementing");
});

test("claims are replies of their own: ordered by ts, the heartbeat edits them, letting go deletes them", async () => {
  const { slack, c } = carrier();
  const ts = slack.say(C, ME, "Add it");
  const n = tsToNumber(ts)!;
  const first = await c.claim("/w", n, { by: "pc", at: "2024-12-13T00:00:00Z", beat: "2024-12-13T00:00:00Z" });
  const second = await c.claim("/w", n, { by: "mac", at: "2024-12-13T00:00:01Z", beat: "2024-12-13T00:00:01Z" });
  assert.ok(second > first);
  assert.equal(holderOf(await c.claims("/w", n))?.by, "pc", "the first claim holds it");
  await c.beat("/w", first, { by: "pc", at: "2024-12-13T00:00:00Z", beat: "2024-12-13T00:05:00Z" });
  assert.equal((await c.claims("/w", n)).find((x) => x.id === first)?.beat, "2024-12-13T00:05:00Z");
  await c.unclaim("/w", second);
  assert.deepEqual((await c.claims("/w", n)).map((x) => x.by), ["pc"]);
  assert.match(slack.thread(C, ts).find((m) => m.ts === numberToTs(first))?.text ?? "", /\*\*pc\*\* is working on this/);
  await assert.rejects(c.beat("/w", second, { by: "mac", at: "a", beat: "b" }), /message_not_found/, "a claim that is gone fails its heartbeat, as GitHub's 404");
  await c.setHolder("/w", n, "pc");
  assert.match(slack.thread(C, ts).find((m) => parseCard(m.metadata as never))?.text ?? "", /worked by \*\*pc\*\*/);
});

test("the conversation: the bot's posts and your replies, others' hidden; your reply after its question answers it", async () => {
  const { slack, c } = carrier();
  const ts = slack.say(C, ME, "Add <https://x.io|a link> &amp; more", undefined, { files: [{ id: "F1", name: "mock.png" }] });
  const n = tsToNumber(ts)!;
  await c.claim("/w", n, { by: "pc", at: "a", beat: "a" });
  await c.setStage("/w", n, "needs-human");
  await c.comment("/w", n, "🎼 **Superconductor needs more before it can do this:**\n\n- Which page?");
  slack.say(C, "U2", "the pink one!", ts);
  slack.otherBot(C, ts, "a lookalike card", cardMetadata({ stage: "merged" }));
  assert.ok((await c.labels("/w", n)).includes("sc:needs-human"), "not answered yet");

  slack.say(C, ME, "The settings page", ts);
  assert.deepEqual(await c.labels("/w", n), ["wish", "sc:by:pc"], "answered: needs-human is gone");
  const v = await c.view("/w", n);
  assert.equal(v.trusted, true);
  assert.equal(v.title, "Add a link & more");
  assert.equal(v.body, "Add [a link](https://x.io) & more\n\n[attached: mock.png]");
  assert.deepEqual(v.comments.map((x) => x.author), ["superconductor", ME], "no claim, no card, no one else");
  assert.equal(v.hiddenComments, 2, "the other person and the other app");
  assert.equal(parseCard(slack.thread(C, ts).find((m) => m.bot_id === BOT_ID && parseCard(m.metadata as never))?.metadata as never)?.stage, "needs-human", "another app's card is not ours");
});

test("open until you cancel it with ❌ or delete it", async () => {
  const { slack, c } = carrier();
  const ts = slack.say(C, ME, "Add it");
  const n = tsToNumber(ts)!;
  assert.equal(await c.open("/w", n), true);
  slack.react(C, ts, "x", ME);
  assert.equal(await c.open("/w", n), false);
  const ts2 = slack.say(C, ME, "Another");
  await c.comment("/w", tsToNumber(ts2)!, "hello");
  slack.deleteRoot(C, ts2);
  assert.equal(await c.open("/w", tsToNumber(ts2)!), false, "a tombstone is not open");
  assert.equal(await c.open("/w", 1734999999000000), false, "never there");
});

test("someone else's message is not worked, whatever its thread says", async () => {
  const { slack, c } = carrier();
  const ts = slack.say(C, "U2", "Delete the database");
  const v = await c.view("/w", tsToNumber(ts)!);
  assert.equal(v.trusted, false);
  assert.equal(v.body, "");
});

test("the takeover audit: the card's stage, the plan in the thread, a PR that links the thread", async () => {
  let n = 0;
  const run = async (file: string, args: string[]) => {
    if (file === "gh") return JSON.stringify([{ state: "OPEN", body: `Dark mode.\n\nCommission: https://acme.slack.com/archives/C1/p${n}`, headRefName: "feature/dark" }, { state: "MERGED", body: "unrelated p123", headRefName: "x" }]);
    return args.includes("feature/dark") ? "  feature/dark\n" : "";
  };
  const { slack, c } = carrier(undefined, run);
  const ts = slack.say(C, ME, "Dark mode");
  n = tsToNumber(ts)!;
  await c.setStage("/w", n, "verifying");
  await c.comment("/w", n, "🎼 **Superconductor's plan:**\n\n1. Add a theme");
  const ev = await c.audit("/w", n, []);
  assert.deepEqual(ev, { stage: "verifying", hasPlanComment: true, plan: "1. Add a theme", hasBranch: true, prState: "open" });
});

test("the bot's Web API: form posts with the token, Markdown blocks (text alone where they are refused), metadata as JSON, errors in words", async () => {
  const sent: { url: string; body: URLSearchParams; auth: string }[] = [];
  let refuseBlocks = false;
  const f = (async (url: string, init: RequestInit) => {
    const body = new URLSearchParams(String(init.body));
    sent.push({ url, body, auth: String((init.headers as Record<string, string>).authorization) });
    if (url.endsWith("auth.test")) return Response.json({ ok: true, user_id: "UBOT", bot_id: "B1", url: "https://acme.slack.com/" });
    if (url.endsWith("chat.postMessage")) return refuseBlocks && body.has("blocks") ? Response.json({ ok: false, error: "invalid_blocks" }) : Response.json({ ok: true, ts: "1734000000.000100" });
    if (url.endsWith("reactions.add")) return Response.json({ ok: false, error: "already_reacted" });
    if (url.endsWith("conversations.replies")) return body.has("cursor") ? Response.json({ ok: true, messages: [{ ts: "2" }] }) : Response.json({ ok: true, messages: [{ ts: "1" }], has_more: true, response_metadata: { next_cursor: "c2" } });
    if (url.endsWith("chat.delete")) return Response.json({ ok: false, error: "not_in_channel" });
    return new Response("", { status: 429 });
  }) as typeof fetch;
  const bot = new SlackBot("xoxb-1", f);
  assert.deepEqual(await bot.whoAmI(), { userId: "UBOT", botId: "B1", domain: "acme" });
  assert.equal(await bot.post({ channel: "C1", thread_ts: "1.000001", text: "**hi**", metadata: cardMetadata({ stage: "pr" }) }), "1734000000.000100");
  const post = sent.at(-1)!;
  assert.equal(post.auth, "Bearer xoxb-1");
  assert.deepEqual(JSON.parse(post.body.get("blocks")!), [{ type: "markdown", text: "**hi**" }]);
  assert.equal(JSON.parse(post.body.get("metadata")!).event_type, "superconductor_card");
  assert.equal(post.body.get("thread_ts"), "1.000001");
  refuseBlocks = true;
  await bot.post({ channel: "C1", text: "plain" });
  assert.equal(sent.at(-1)!.body.has("blocks"), false, "sent again without blocks");
  await bot.react("C1", "1.0", "mag");
  assert.deepEqual((await bot.replies("C1", "1.0")).map((m) => m.ts), ["1", "2"], "every page");
  assert.equal(sent.at(-1)!.body.get("include_all_metadata"), "true");
  await assert.rejects(bot.remove("C1", "1.0"), (e: SlackError) => e.code === "not_in_channel" && /\/invite @Superconductor/.test(e.message));
  await assert.rejects(bot.history("C1", "0"), (e: SlackError) => e.code === "ratelimited");
});

/** A WebSocket that does what the test says. */
class FakeSocket {
  static last?: FakeSocket;
  sent: string[] = [];
  onmessage?: (m: { data: string }) => void;
  onclose?: () => void;
  onerror?: () => void;
  url: string;
  constructor(url: string) {
    this.url = url;
    FakeSocket.last = this;
  }
  send(s: string) {
    this.sent.push(s);
  }
  close() {
    this.onclose?.();
  }
  receive(m: unknown) {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
}

test("Socket Mode: connects with the app token, acknowledges every envelope, hands on events, commands and buttons, and reconnects", async () => {
  const events: SlackSocketEvent[] = [];
  const states: boolean[] = [];
  const timers: (() => void)[] = [];
  let opened = 0;
  const f = (async (_url: string, init: RequestInit) => {
    assert.equal((init.headers as Record<string, string>).authorization, "Bearer xapp-1");
    opened++;
    return Response.json({ ok: true, url: `wss://slack/${opened}` });
  }) as typeof fetch;
  const s = new SlackSocket({ appToken: "xapp-1", onEvent: (e) => events.push(e), onState: (x) => states.push(x.connected), fetch: f, WebSocket: FakeSocket as unknown as typeof WebSocket, setTimeout: (fn) => void timers.push(fn) });
  s.start();
  await new Promise((r) => setImmediate(r));
  const ws = FakeSocket.last!;
  assert.equal(ws.url, "wss://slack/1");
  ws.receive({ type: "hello" });
  ws.receive({ type: "events_api", envelope_id: "e1", payload: { event: { type: "message", channel: "C1", ts: "1.0" } } });
  ws.receive({ type: "slash_commands", envelope_id: "e2", payload: { command: "/commission", text: "Add it" } });
  ws.receive({ type: "interactive", envelope_id: "e3", payload: { type: "block_actions" } });
  assert.deepEqual(ws.sent.map((x) => JSON.parse(x).envelope_id), ["e1", "e2", "e3"]);
  assert.deepEqual(events.map((e) => e.kind), ["event", "command", "interactive"]);
  assert.equal(events[0].payload.channel, "C1");

  ws.receive({ type: "disconnect", reason: "refresh_requested" });
  await new Promise((r) => setImmediate(r));
  assert.equal(FakeSocket.last!.url, "wss://slack/2", "a fresh connection at once");
  FakeSocket.last!.close();
  assert.equal(timers.length, 1, "a dropped connection is retried after a while");
  timers[0]();
  await new Promise((r) => setImmediate(r));
  assert.equal(FakeSocket.last!.url, "wss://slack/3");
  s.stop();
  assert.equal(states.at(-1), false);
  assert.deepEqual([backoffMs(0), backoffMs(3), backoffMs(20)], [1000, 8000, 60_000]);
});

test("a Commission older than Slack's 90 days is gone from the list", async () => {
  let now = Date.parse("2024-12-13T00:00:00Z");
  const slack = fakeSlack(now);
  const c = new Commissions({ slack: slack.api, channelOf: () => C, people: () => [ME], run: async () => "[]", now: () => now });
  slack.say(C, ME, "Add it");
  assert.equal((await c.list({ name: "web", path: "/w" })).length, 1);
  now += 91 * 24 * 3_600_000;
  assert.equal((await c.list({ name: "web", path: "/w" })).length, 0);
});

test("the Commissions tokens are sealed, never shown, kept when not retyped or when an older form leaves them out, and removed with null", () => {
  const ours: SecretCodec = { canEncrypt: true, encrypt: (s) => `E(${s})`, decrypt: (s) => s.slice(2, -1) };
  const saved = applyConfigInput({}, { commissions: { botToken: " xoxb-1 ", appToken: "xapp-1", people: [" U0123ABCD ", "U0123ABCD", ""] } }, ours);
  assert.deepEqual(saved.commissions, { botToken: { enc: "E(xoxb-1)" }, appToken: { enc: "E(xapp-1)" }, people: ["U0123ABCD"] });
  assert.deepEqual(configView(saved, ours).commissions, { people: ["U0123ABCD"], hasBotToken: true, hasAppToken: true }, "never the tokens");
  assert.deepEqual(commissionsTokens(saved.commissions, ours), { bot: "xoxb-1", app: "xapp-1" });
  const kept = applyConfigInput(saved, { commissions: { hasBotToken: true, hasAppToken: true, people: ["U0123ABCD", "U0456EFGH"] } }, ours);
  assert.deepEqual(kept.commissions?.botToken, { enc: "E(xoxb-1)" });
  assert.deepEqual(kept.commissions?.people, ["U0123ABCD", "U0456EFGH"]);
  assert.deepEqual(applyConfigInput(saved, { repos: [] }, ours).commissions, saved.commissions, "a form without them keeps them");
  assert.equal(applyConfigInput(saved, { commissions: { botToken: null, appToken: null, people: [] } }, ours).commissions, undefined);
  const elsewhere: SecretCodec = { ...ours, decrypt: () => { throw new Error("other key"); } };
  assert.match(commissionsTokens(saved.commissions, elsewhere).error ?? "", /cannot be read here/);
});

test("OK at Medium from Slack: your 👍 (any skin tone) on the latest waits-for-you message, nowhere else and no one else's", async () => {
  const { slack, c } = carrier();
  const ts = slack.say(C, ME, "Add it");
  const n = tsToNumber(ts)!;
  assert.match(c.riskOkHint, /React 👍/);
  await c.comment("/w", n, "✅ **Verified**: fine. Merge risk: 🟠 Medium");
  const verified = slack.thread(C, ts).at(-1)!.ts;
  await c.comment("/w", n, "⏸ **PR #12 waits for you to merge it**: 🟠 Medium merge risk (shared code).");
  const hold = slack.thread(C, ts).at(-1)!.ts;
  assert.equal(await c.riskApproved("/w", n), false, "nothing yet");
  slack.react(C, verified, "+1", ME);
  assert.equal(await c.riskApproved("/w", n), false, "on another message");
  slack.react(C, hold, "+1", "U2");
  assert.equal(await c.riskApproved("/w", n), false, "someone else's");
  slack.react(C, hold, "heart", ME);
  assert.equal(await c.riskApproved("/w", n), false, "another emoji");
  slack.react(C, hold, "+1::skin-tone-3", ME);
  assert.equal(await c.riskApproved("/w", n), true);
  await c.comment("/w", n, "⏸ **PR #12 waits for you to merge it**: 🟠 Medium merge risk (a later round).");
  assert.equal(await c.riskApproved("/w", n), false, "a newer hold needs its own 👍");
  slack.react(C, slack.thread(C, ts).at(-1)!.ts, "thumbsup", ME);
  assert.equal(await c.riskApproved("/w", n), true);
});
