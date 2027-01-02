// Snooze and quiet hours (shared/snooze.ts, DECISIONS 418): when a snooze ends, what lifts it, quiet hours across
// midnight, the pager holding what is new, and the setting as saved.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { applyConfigInput, loadLocalConfig, plainCodec, saveLocalConfig } from "../src/main/core/config.ts";
import { Pager, type PagerReport, type PagerWaiting } from "../src/main/core/pager.ts";
import { inQuietHours, liftsSnooze, quietHoursOf, snoozedNow, snoozeFor, snoozeLabel } from "../src/shared/snooze.ts";

const dir = mkdtempSync(join(tmpdir(), "superconductor-snooze-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("an hour is an hour, tomorrow is 08:00 the next day, until it changes has no end", () => {
  const now = new Date(2027, 0, 2, 21, 30);
  const hour = snoozeFor("hour", now);
  assert.equal(Date.parse(hour.until!) - now.getTime(), 3_600_000);
  assert.ok(snoozedNow(hour, now.getTime() + 3_599_000));
  assert.ok(!snoozedNow(hour, now.getTime() + 3_600_000));
  const tomorrow = new Date(snoozeFor("tomorrow", now).until!);
  assert.deepEqual([tomorrow.getDate(), tomorrow.getHours(), tomorrow.getMinutes()], [3, 8, 0]);
  const change = snoozeFor("change", now);
  assert.ok(snoozedNow(change, now.getTime() + 1e10));
  assert.ok(!snoozedNow(undefined, 0));
  assert.equal(snoozeLabel(hour, now), "until 22:30");
  assert.equal(snoozeLabel(snoozeFor("tomorrow", now), now), "until tomorrow 08:00");
  assert.equal(snoozeLabel(change, now), "until it changes");
});

test("a new question lifts any snooze; the end of a turn only one until it changes", () => {
  const hour = snoozeFor("hour", new Date());
  const change = snoozeFor("change", new Date());
  for (const e of ["permission", "question", "proposal", "site_ask"]) assert.ok(liftsSnooze(hour, e), e);
  assert.ok(!liftsSnooze(hour, "result"));
  assert.ok(liftsSnooze(change, "result"));
  for (const e of ["text", "tool", "thinking"]) assert.ok(!liftsSnooze(change, e), e);
  assert.ok(!liftsSnooze(undefined, "question"));
});

test("quiet hours: within a day, across midnight, and a bad setting is none", () => {
  const at = (h: number, m = 0) => new Date(2027, 0, 2, h, m);
  const night = { from: "22:00", to: "07:00" };
  assert.ok(inQuietHours(night, at(23)));
  assert.ok(inQuietHours(night, at(2)));
  assert.ok(inQuietHours(night, at(22)));
  assert.ok(!inQuietHours(night, at(7)));
  assert.ok(!inQuietHours(night, at(12)));
  const lunch = { from: "12:00", to: "13:30" };
  assert.ok(inQuietHours(lunch, at(13, 29)));
  assert.ok(!inQuietHours(lunch, at(13, 30)));
  assert.ok(!inQuietHours(lunch, at(11, 59)));
  assert.equal(quietHoursOf({ from: "25:00", to: "07:00" }), undefined);
  assert.equal(quietHoursOf({ from: "07:00", to: "07:00" }), undefined);
  assert.equal(quietHoursOf({ from: "22:00" }), undefined);
  assert.deepEqual(quietHoursOf({ from: " 7:05 ", to: "9:00" }), { from: "7:05", to: "9:00" });
  assert.ok(!inQuietHours(undefined, at(2)));
});

test("quiet hours are saved when valid and dropped when not", () => {
  saveLocalConfig(dir, applyConfigInput({}, { quietHours: { from: "22:00", to: "07:00" } }, plainCodec));
  assert.deepEqual(loadLocalConfig(dir).quietHours, { from: "22:00", to: "07:00" });
  assert.ok(!("quietHours" in applyConfigInput({ quietHours: { from: "22:00", to: "07:00" } }, { quietHours: { from: "x", to: "07:00" } }, plainCodec)));
  assert.ok(!("quietHours" in applyConfigInput({ quietHours: { from: "22:00", to: "07:00" } }, { quietHours: undefined }, plainCodec)));
});

test("while held, the pager sends only what it sent before, and the rest once the hold ends", async () => {
  const posts: PagerReport[] = [];
  let hold = false;
  const a: PagerWaiting = { chat: "a", feature: "Autumn Leaves", title: "One", ask: "Which?" };
  const b: PagerWaiting = { chat: "b", feature: "Blue Moon", title: "Two", ask: "Where?" };
  let waiting: PagerWaiting[] = [a];
  const pager = new Pager({
    url: () => "https://p.example/sc-pager",
    station: () => "bring your daughter to the slaughter",
    instance: () => ({ id: "inst", label: "test", url: null }),
    waiting: () => waiting,
    hold: () => hold,
    post: async (_u, body) => (posts.push(body), { status: 200, text: '{"ok":true}' }),
  });
  await pager.send(false);
  assert.deepEqual(posts.at(-1)!.waiting, [a]);
  hold = true;
  waiting = [a, b];
  await pager.send(false);
  assert.equal(posts.length, 1, "b is held, and a is unchanged: nothing to send");
  waiting = [b];
  await pager.send(false);
  assert.deepEqual(posts.at(-1)!.waiting, [], "a answered: its removal goes out, b still held");
  hold = false;
  await pager.send(false);
  assert.deepEqual(posts.at(-1)!.waiting, [b], "the hold ended: b goes");
  pager.stop();
});
