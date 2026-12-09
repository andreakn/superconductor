// Telling reviewers on Slack: where messages go, the orchestra's token kept sealed, and Slack's API as called.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyConfigInput, configView, type SecretCodec, slackToken } from "../src/main/core/config.ts";
import { Slack } from "../src/main/core/slack.ts";
import { agoText, bumpNudge, DEFAULT_NUDGE, groupSends, matchPeople, normalizeChannel, nudgeMessage, pruneNudges, pushRecentChannel, sendText, slackDomain } from "../src/shared/slack.ts";

const ours: SecretCodec = { canEncrypt: true, encrypt: (s) => `ours:${s}`, decrypt: (s) => s.replace(/^ours:/, "") };
const ann = { id: "U1", name: "Ann" };
const bo = { id: "U2", name: "Bo" };

test("a channel is typed as a name, an id or a link", () => {
  assert.equal(normalizeChannel(" #Team-Web "), "team-web");
  assert.equal(normalizeChannel("C0123ABCD"), "C0123ABCD");
  assert.equal(normalizeChannel("https://acme.slack.com/archives/C0123ABCD/p1700000000"), "C0123ABCD");
  assert.equal(normalizeChannel("  "), "");
  assert.deepEqual(pushRecentChannel(["a", "b", "c"], "b", 2), ["b", "a"]);
});

test("a workspace domain is typed however", () => {
  assert.equal(slackDomain("https://Acme.slack.com/"), "acme");
  assert.equal(slackDomain("acme.enterprise.slack.com"), "acme");
  assert.equal(slackDomain("acme"), "acme");
  assert.equal(slackDomain(undefined), "");
});

test("one message per DM and per channel; a channel mentions each linked reviewer sent there", () => {
  const sends = groupSends(
    [
      { to: { kind: "dm", person: ann }, mention: "U1" },
      { to: { kind: "channel", channel: "web" }, mention: "U2" },
      { to: { kind: "channel", channel: "web" } },
      { to: { kind: "channel", channel: "web" }, mention: "U3" },
      { to: null, mention: "U4" },
      { to: { kind: "dm", person: ann } },
    ],
    "Please review",
  );
  assert.deepEqual(sends, [
    { to: { kind: "dm", person: ann }, text: "Please review" },
    { to: { kind: "channel", channel: "web" }, text: "Please review", mention: ["U2", "U3"] },
  ]);
  assert.equal(sendText(sends[1]), "<@U2> <@U3> Please review");
  assert.equal(sendText(sends[0]), "Please review");
});

test("people match on every word of name or handle", () => {
  const people = [
    { ...ann, name: "Ann Berg", handle: "annb" },
    { ...bo, name: "Bo Ek", handle: "bo", display: "Bosse" },
  ];
  assert.deepEqual(matchPeople(people, "ann berg").map((p) => p.id), ["U1"]);
  assert.deepEqual(matchPeople(people, "bosse").map((p) => p.id), ["U2"]);
  assert.deepEqual(matchPeople(people, " "), []);
});

test("an orchestra's Slack token is sealed, never shown, kept when not retyped, and removed with null", () => {
  const saved = applyConfigInput({}, { lines: { Work: { slack: { domain: "https://Acme.slack.com", token: " xoxp-1 " } } } }, ours);
  assert.deepEqual(saved.lines?.Work?.slack, { domain: "acme", token: { enc: "ours:xoxp-1" } });
  assert.equal(slackToken(saved.lines?.Work?.slack, ours), "xoxp-1");
  assert.deepEqual(configView(saved, ours).lines?.Work?.slack, { domain: "acme", hasToken: true });
  const kept = applyConfigInput(saved, { lines: { Work: { slack: { domain: "acme", hasToken: true } } } }, ours);
  assert.deepEqual(kept.lines?.Work?.slack, saved.lines?.Work?.slack);
  const renamed = applyConfigInput(saved, { lines: { Job: { slack: { domain: "acme" }, renamedFrom: "Work" } } }, ours);
  assert.deepEqual(renamed.lines?.Job?.slack?.token, { enc: "ours:xoxp-1" });
  assert.equal(applyConfigInput(saved, { lines: { Work: { slack: { token: null } } } }, ours).lines, undefined);
});

test("a DM is opened, posted to and linked; Slack's errors come back in words", async () => {
  const calls: { method: string; params: Record<string, string>; auth: string }[] = [];
  const answers: Record<string, unknown> = {
    "conversations.open": { ok: true, channel: { id: "D9" } },
    "chat.postMessage": { ok: true, channel: "D9", ts: "1.2" },
    "chat.getPermalink": { ok: true, permalink: "https://acme.slack.com/archives/D9/p12" },
  };
  const fake = (async (url: string, init: RequestInit) => {
    const method = url.split("/api/")[1];
    calls.push({ method, params: Object.fromEntries(new URLSearchParams(String(init.body))), auth: String((init.headers as Record<string, string>).authorization) });
    return new Response(JSON.stringify(answers[method] ?? { ok: false, error: "channel_not_found" }));
  }) as typeof fetch;
  const slack = new Slack("xoxp-1", fake);
  const sent = await slack.send({ to: { kind: "dm", person: ann }, text: "hi" });
  assert.deepEqual(sent, { to: { kind: "dm", person: ann }, ok: true, link: "https://acme.slack.com/archives/D9/p12" });
  assert.deepEqual(
    calls.map((c) => [c.method, c.params]),
    [
      ["conversations.open", { users: "U1" }],
      ["chat.postMessage", { channel: "D9", text: "hi" }],
      ["chat.getPermalink", { channel: "D9", message_ts: "1.2" }],
    ],
  );
  assert.equal(calls[0].auth, "Bearer xoxp-1");
  delete answers["chat.postMessage"];
  const failed = await slack.send({ to: { kind: "channel", channel: "nope" }, text: "hi" });
  assert.equal(failed.ok, false);
  assert.match(failed.error ?? "", /no such channel/);
});

test("the workspace's people are read page by page, without bots or deactivated accounts", async () => {
  const pages: Record<string, unknown> = {
    "": { ok: true, members: [{ id: "U1", name: "annb", profile: { real_name: "Ann Berg" } }, { id: "B1", is_bot: true }], response_metadata: { next_cursor: "p2" } },
    p2: { ok: true, members: [{ id: "U2", name: "bo", real_name: "Bo", profile: { display_name: "Bosse" } }, { id: "U3", deleted: true }, { id: "USLACKBOT" }], response_metadata: { next_cursor: "" } },
  };
  const fake = (async (_url: string, init: RequestInit) => new Response(JSON.stringify(pages[new URLSearchParams(String(init.body)).get("cursor") ?? ""]))) as typeof fetch;
  assert.deepEqual(await new Slack("t", fake).people(), [
    { id: "U1", name: "Ann Berg", handle: "annb" },
    { id: "U2", name: "Bo", handle: "bo", display: "Bosse" },
  ]);
});

test("a nudge (and the review wizard's first message) fills the orchestra's template, or the default: the PR's link, eyes, please", () => {
  const pr = { number: 7, title: "Fix it", url: "https://github.com/o/r/pull/7" };
  assert.equal(DEFAULT_NUDGE, "{pr} 👀 🙏");
  assert.equal(nudgeMessage(undefined, pr, "r"), "https://github.com/o/r/pull/7 👀 🙏");
  assert.equal(nudgeMessage("", pr, "r"), "https://github.com/o/r/pull/7 👀 🙏");
  assert.equal(nudgeMessage("  ", pr, "r"), "https://github.com/o/r/pull/7 👀 🙏");
  assert.equal(nudgeMessage("{pr} please review {title}", pr, "r"), "https://github.com/o/r/pull/7 please review Fix it");
  assert.equal(nudgeMessage("Hey, {repo} #{number} ({title}) wants eyes: {pr} {pr}", pr, "r"), "Hey, r #7 (Fix it) wants eyes: https://github.com/o/r/pull/7 https://github.com/o/r/pull/7");
});

test("nudges count up, and how long ago reads in its two largest units", () => {
  const n = bumpNudge(bumpNudge(undefined, "2026-01-01T00:00:00Z"), "2026-01-02T00:00:00Z");
  assert.deepEqual(n, { count: 2, at: "2026-01-02T00:00:00Z" });
  const t = Date.parse("2026-01-10T12:00:00Z");
  assert.equal(agoText("2026-01-10T11:59:30Z", t), "just now");
  assert.equal(agoText("2026-01-10T11:53:00Z", t), "7m ago");
  assert.equal(agoText("2026-01-10T10:00:00Z", t), "2h ago");
  assert.equal(agoText("2026-01-10T09:55:00Z", t), "2h 5m ago");
  assert.equal(agoText("2026-01-07T08:00:00Z", t), "3d 4h ago");
  assert.equal(agoText("2026-01-08T12:00:00Z", t), "2d ago");
});

test("a PR's nudges are forgotten once its latest is old", () => {
  const now = Date.parse("2026-06-01T00:00:00Z");
  const kept = pruneNudges({ old: { ann: { count: 1, at: "2026-01-01T00:00:00Z" } }, mixed: { ann: { count: 1, at: "2026-01-01T00:00:00Z" }, bo: { count: 3, at: "2026-05-20T00:00:00Z" } } }, now);
  assert.deepEqual(Object.keys(kept), ["mixed"]);
});

test("an orchestra keeps its nudge template, trimmed; an empty one is dropped", () => {
  const saved = applyConfigInput({}, { lines: { Work: { slack: { domain: "acme", nudgeTemplate: "  {pr} pls  " } } } }, ours);
  assert.equal(saved.lines?.Work?.slack?.nudgeTemplate, "{pr} pls");
  assert.equal(configView(saved, ours).lines?.Work?.slack?.nudgeTemplate, "{pr} pls", "the window sees it");
  const cleared = applyConfigInput(saved, { lines: { Work: { slack: { domain: "acme", nudgeTemplate: "" } } } }, ours);
  assert.equal(cleared.lines?.Work?.slack?.nudgeTemplate, undefined);
});

test("a repo's mute in Tuning is kept as stored when the Configure form saves", () => {
  const stored = { repos: [{ name: "idp", path: "/r/idp", tuningMute: { until: "2026-12-07T10:00:00.000Z" } }, { name: "web", path: "/r/web" }] };
  const saved = applyConfigInput(stored, { repos: [{ name: "idp", path: "/r/idp" }, { name: "web", path: "/r/web", tuningMute: {} }] }, ours);
  assert.deepEqual(saved.repos?.[0].tuningMute, { until: "2026-12-07T10:00:00.000Z" });
  assert.equal(saved.repos?.[1].tuningMute, undefined);
});
