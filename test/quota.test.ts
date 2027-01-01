// The usage limit: reading when it resets, and resuming stopped chats with a feature's budget (core/quotaresume.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Chat } from "../src/shared/chat.ts";
import { isQuotaText, parseResetsAt, QUOTA_GRACE_MS, QUOTA_RESUME_TEXT, QUOTA_RETRY_MS, quotaStopText, resumeAt, untilText } from "../src/shared/quota.ts";
import type { Feature } from "../src/shared/types.ts";
import { QuotaResumer } from "../src/main/core/quotaresume.ts";

const at = (iso: string) => Date.parse(iso);

test("Claude Code's reset time is read in its own time zone, as its next occurrence", () => {
  const text = "You've hit your 5-hour limit · resets 3:30am (Europe/Oslo)";
  // 22:58 in Oslo: 3:30am is tomorrow (Oslo is UTC+1 in December).
  assert.equal(parseResetsAt(text, at("2026-12-19T21:58:45Z")), at("2026-12-20T02:30:00Z"));
  // 02:00 in Oslo: later today.
  assert.equal(parseResetsAt(text, at("2026-12-20T01:00:00Z")), at("2026-12-20T02:30:00Z"));
  // Summer time (UTC+2).
  assert.equal(parseResetsAt("resets 3pm (Europe/Oslo)", at("2026-07-01T08:00:00Z")), at("2026-07-01T13:00:00Z"));
  assert.equal(parseResetsAt("resets 12am (UTC)", at("2026-07-01T08:00:00Z")), at("2026-07-02T00:00:00Z"));
  assert.equal(parseResetsAt("resets 12pm (UTC)", at("2026-07-01T08:00:00Z")), at("2026-07-01T12:00:00Z"));
  assert.equal(parseResetsAt("resets 17:45 (UTC)", at("2026-07-01T08:00:00Z")), at("2026-07-01T17:45:00Z"));
});

test("a weekly limit's date is read too, rolling into next year only when it is long gone", () => {
  assert.equal(parseResetsAt("You've hit your weekly limit · resets Dec 23, 5pm (Europe/Oslo)", at("2026-12-20T09:00:00Z")), at("2026-12-23T16:00:00Z"));
  assert.equal(parseResetsAt("resets Jan 2, 9am (UTC)", at("2026-12-30T09:00:00Z")), at("2027-01-02T09:00:00Z"));
});

test("no time, a bad zone or no reset at all", () => {
  assert.equal(parseResetsAt("Claude stopped."), undefined);
  assert.equal(parseResetsAt("resets soon"), undefined);
  assert.equal(parseResetsAt("resets 5 (UTC)"), undefined, "neither am/pm nor minutes");
  assert.equal(parseResetsAt("resets 13pm (UTC)"), undefined);
  // An unknown zone falls back to this machine's: some time within the next day.
  const now = Date.now();
  const t = parseResetsAt("resets 3:30am (Mars/Olympus)", now);
  assert.ok(t !== undefined && t > now - 5 * 60_000 && t < now + 25 * 3600_000);
});

test("what reads as the usage limit, and what does not", () => {
  assert.ok(isQuotaText("You've hit your 5-hour limit · resets 3:30am (Europe/Oslo)"));
  assert.ok(isQuotaText("You have reached your weekly limit"));
  assert.ok(isQuotaText("Sorry, you have been rate-limited."));
  assert.ok(isQuotaText("Usage limit reached"));
  assert.equal(isQuotaText("API Error: 500"), false);
  assert.equal(isQuotaText("Stopped: its budget ran out."), false);
  assert.equal(isQuotaText(undefined), false);
});

test("a stopped chat resumes a minute after the reset, or half an hour after the stop when no reset was said", () => {
  assert.equal(resumeAt({ at: "2026-12-19T21:58:45.000Z", resetsAt: "2026-12-20T02:30:00.000Z" }), at("2026-12-20T02:30:00Z") + QUOTA_GRACE_MS);
  assert.equal(resumeAt({ at: "2026-12-19T21:58:45.000Z" }), at("2026-12-19T21:58:45Z") + QUOTA_RETRY_MS);
  assert.equal(untilText(at("2026-12-20T02:30:00Z"), at("2026-12-20T00:15:00Z")), "in 2 h 15 min");
  assert.equal(untilText(1000, 2000), "now");
  const words = quotaStopText({ at: "2026-12-19T21:58:45.000Z" }, at("2026-12-19T22:00:00Z"));
  assert.equal(words.resets, "the agent did not say when it resets");
});

function world(budget: number | undefined, opts: { archived?: boolean; held?: boolean } = {}) {
  let held = Boolean(opts.held);
  const features: Feature[] = [
    { id: "f1", name: "lonely-day", folder: "/x", createdAt: "", archived: Boolean(opts.archived), port: 1, repos: [], ...(budget !== undefined ? { quotaResumes: budget } : {}) },
  ];
  const chats: Chat[] = [
    { id: "c1", featureId: "f1", title: "Conductor", model: "default", effort: "high", mode: "default", createdAt: "", quotaStop: { at: "2026-12-19T21:58:45.000Z", resetsAt: "2026-12-20T02:30:00.000Z" } },
    { id: "c2", featureId: "f1", repo: "api", title: "api", model: "default", effort: "high", mode: "default", createdAt: "", quotaStop: { at: "2026-12-19T21:59:00.000Z", resetsAt: "2026-12-20T02:30:00.000Z" } },
    { id: "c3", featureId: "f1", title: "idle", model: "default", effort: "high", mode: "default", createdAt: "" },
  ];
  let now = at("2026-12-19T22:00:00Z");
  const timers: { fn: () => void; due: number; cleared?: boolean }[] = [];
  const sent: [string, string][] = [];
  const logs: string[] = [];
  const r = new QuotaResumer({
    state: () => ({ features, chats }),
    held: () => held,
    send: (chatId, text) => {
      sent.push([chatId, text]);
      const c = chats.find((x) => x.id === chatId)!;
      delete c.quotaStop;
      return { ok: true, value: undefined };
    },
    setBudget: (id, n) => {
      const f = features.find((x) => x.id === id)!;
      f.quotaResumes = n;
    },
    log: (_id, text) => logs.push(text),
    now: () => now,
    setTimer: (fn, ms) => {
      const t = { fn, due: now + ms };
      timers.push(t);
      return t;
    },
    clearTimer: (h) => void ((h as { cleared?: boolean }).cleared = true),
  });
  const live = () => timers.filter((t) => !t.cleared);
  /** Moves the clock and runs the timers that are due. */
  const advance = (to: number) => {
    now = to;
    for (const t of live().filter((x) => x.due <= now)) {
      t.cleared = true;
      t.fn();
    }
  };
  return { r, features, chats, sent, logs, live, advance, release: () => void (held = false), setNow: (t: number) => (now = t) };
}

test("with budget, one reset resumes all the feature's stopped chats and uses one", () => {
  const w = world(2);
  w.r.plan();
  assert.equal(w.live().length, 1, "one timer for the feature");
  assert.equal(w.live()[0].due, at("2026-12-20T02:30:00Z") + QUOTA_GRACE_MS);
  w.advance(at("2026-12-20T02:00:00Z"));
  assert.deepEqual(w.sent, [], "not before the reset");
  w.advance(at("2026-12-20T02:31:00Z"));
  assert.deepEqual(w.sent, [["c1", QUOTA_RESUME_TEXT], ["c2", QUOTA_RESUME_TEXT]]);
  assert.equal(w.features[0].quotaResumes, 1);
  assert.match(w.logs[0], /resumed “Conductor”, “api” by itself \(1 automatic resume left\)/);
  assert.equal(w.live().length, 0, "nothing more waits");
});

test("without budget nothing is resumed until some is given; given after the reset, it resumes at once", () => {
  const w = world(undefined);
  w.r.plan();
  assert.equal(w.live().length, 0);
  w.advance(at("2026-12-20T09:00:00Z"));
  assert.deepEqual(w.sent, []);
  w.features[0].quotaResumes = 1;
  w.r.plan();
  assert.equal(w.live()[0].due, at("2026-12-20T09:00:00Z"), "already past the reset: now");
  w.advance(at("2026-12-20T09:00:00Z"));
  assert.equal(w.sent.length, 2);
  assert.equal(w.features[0].quotaResumes, 0);
});

test("taking the budget away, or archiving, cancels the resume", () => {
  const w = world(1);
  w.r.plan();
  w.features[0].quotaResumes = 0;
  w.r.plan();
  assert.equal(w.live().length, 0);
  const a = world(1, { archived: true });
  a.r.plan();
  assert.equal(a.live().length, 0);
});

test("a weekly reset days away waits in steps of at most a day", () => {
  const w = world(1);
  for (const c of w.chats) if (c.quotaStop) c.quotaStop.resetsAt = "2026-12-23T16:00:00.000Z";
  w.r.plan();
  assert.equal(w.live()[0].due, at("2026-12-19T22:00:00Z") + 24 * 3600_000);
  w.advance(at("2026-12-20T22:00:00Z"));
  assert.deepEqual(w.sent, [], "a step, not the reset");
  assert.equal(w.live().length, 1, "planned again");
  for (const day of ["2026-12-21T22:00:00Z", "2026-12-22T22:00:00Z", "2026-12-23T16:01:00Z"]) w.advance(at(day));
  assert.equal(w.sent.length, 2);
});

test("Resume now resumes the stopped chats without using budget", () => {
  const w = world(3);
  const r = w.r.resumeNow("f1");
  assert.ok(r.ok);
  assert.deepEqual(r.value, ["“Conductor”", "“api”"]);
  assert.equal(w.features[0].quotaResumes, 3);
  assert.equal(w.r.resumeNow("f1").ok, false, "none left waiting");
});

test("while everything is paused a reset resumes nothing and uses no budget; once the feature is resumed it does", () => {
  const w = world(1, { held: true });
  w.r.plan();
  w.advance(at("2026-12-20T03:00:00Z"));
  assert.deepEqual([w.sent, w.features[0].quotaResumes], [[], 1]);
  w.release();
  w.r.plan();
  w.advance(at("2026-12-20T03:00:00Z"));
  assert.deepEqual([w.sent.length, w.features[0].quotaResumes], [2, 0]);
});
