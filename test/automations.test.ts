// Automations: when a schedule is due (local time, daylight saving included), how a run is started, archived by
// itself or left in the inbox, and the user's actions on it, with the chats and GitHub faked and git real.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import {
  archivesItself,
  type Automation,
  type AutomationInput,
  type AutomationRun,
  checkAutomation,
  HOUR,
  type InboxInput,
  inboxRows,
  isDue,
  lastDue,
  nextRun,
  refusal,
  runAsk,
  type RunFacts,
  runState,
  savedAutomation,
  type Schedule,
} from "../src/shared/automations.ts";
import { type AutomationDeps, Automations, type RunChats, worktreeChanges } from "../src/main/core/automations.ts";
import { Store } from "../src/main/core/store.ts";
import type { Feature, Result } from "../src/shared/types.ts";

// Daylight saving is the point of some of these: a zone that has it, wherever the tests run.
process.env.TZ = "Europe/Oslo";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-automations-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

const local = (s: string) => new Date(s).getTime(); // no zone in the text: local time
const show = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// --- schedules

test("hourly, daily and weekly: the latest time at or before now, and the next after it, in local time", () => {
  const now = local("2026-12-23T10:20:30"); // a Wednesday
  const at = (s: Schedule) => [show(lastDue(s, now)), show(nextRun(s, now))];
  assert.deepEqual(at({ every: "hour", minute: 5 }), ["2026-12-23 10:05", "2026-12-23 11:05"]);
  assert.deepEqual(at({ every: "hour", minute: 45 }), ["2026-12-23 09:45", "2026-12-23 10:45"]);
  assert.deepEqual(at({ every: "day", at: "07:00" }), ["2026-12-23 07:00", "2026-12-24 07:00"]);
  assert.deepEqual(at({ every: "day", at: "22:15" }), ["2026-12-22 22:15", "2026-12-23 22:15"]);
  assert.deepEqual(at({ every: "week", day: 3, at: "10:20" }), ["2026-12-23 10:20", "2026-12-30 10:20"]);
  assert.deepEqual(at({ every: "week", day: 3, at: "11:00" }), ["2026-12-16 11:00", "2026-12-23 11:00"]);
  assert.deepEqual(at({ every: "week", day: 0, at: "09:00" }), ["2026-12-20 09:00", "2026-12-27 09:00"]);
  assert.equal(lastDue({ every: "day", at: "10:20" }, local("2026-12-23T10:20:00")), local("2026-12-23T10:20:00"), "exactly at its time: due");
});

test("across daylight saving a daily time stays the same local time, once a day", () => {
  const seven: Schedule = { every: "day", at: "07:00" };
  // The clocks go forward on 2026-03-29 and back on 2026-10-25: those days have 23 and 25 hours.
  for (const [from, hours] of [["2026-03-28T07:00", 23], ["2026-10-24T07:00", 25]] as const) {
    const t = nextRun(seven, local(from));
    assert.equal(t - local(from), hours * HOUR);
    assert.equal(new Date(t).getHours(), 7);
    assert.equal(lastDue(seven, t - 1), local(from));
    assert.equal(lastDue(seven, t), t);
  }
  // 02:30 does not exist on the spring day: it runs once, after the change. In autumn it comes twice: once, the first time.
  const half: Schedule = { every: "day", at: "02:30" };
  const runs = (from: string, to: string, s: Schedule) => {
    const out: number[] = [];
    for (let t = nextRun(s, local(from)); t < local(to); t = nextRun(s, t)) out.push(t);
    return out;
  };
  assert.deepEqual(runs("2026-03-28T12:00", "2026-03-30T12:00", half).map(show), ["2026-03-29 03:30", "2026-03-30 02:30"]);
  assert.deepEqual(runs("2026-10-24T12:00", "2026-10-26T12:00", half).map(show), ["2026-10-25 02:30", "2026-10-26 02:30"]);
  // Hourly goes on every hour, the doubled one too.
  const hourly = runs("2026-10-25T00:00", "2026-10-25T05:00", { every: "hour", minute: 30 });
  assert.deepEqual(hourly.map((t) => new Date(t).getHours()), [0, 1, 2, 2, 3, 4]);
  for (const t of hourly) assert.equal(lastDue({ every: "hour", minute: 30 }, t + 5 * 60_000), t, "five past it, it is the latest");
});

const input = (over: Partial<AutomationInput> = {}): AutomationInput => ({ name: "Changelog", prompt: "Update the changelog", repo: "web", schedule: { every: "day", at: "07:00" }, enabled: true, ...over });

test("made, turned on or rescheduled, an automation starts from now: never for a time already past", () => {
  const now = local("2026-12-23T10:00");
  const made = savedAutomation(undefined, input(), "a1", now);
  assert.equal(isDue(made, now), false, "07:00 today is past");
  assert.equal(isDue(made, local("2026-12-24T06:59")), false);
  assert.equal(isDue(made, local("2026-12-24T07:00")), true);
  const off = savedAutomation(made, input({ id: "a1", enabled: false }), "a1", now);
  assert.equal(isDue(off, local("2026-12-26T12:00")), false, "off: never due");
  const later = local("2026-12-26T12:00");
  assert.equal(isDue(savedAutomation(off, input({ id: "a1" }), "a1", later), later), false, "turned on again after days off");
  const moved = savedAutomation(made, input({ id: "a1", schedule: { every: "day", at: "11:00" } }), "a1", later);
  assert.equal(isDue(moved, later), false, "moved to 11:00 at 12:00");
  assert.equal(savedAutomation(made, input({ id: "a1", name: "Other", prompt: "Else" }), "a1", later).firedAt, made.firedAt, "a new name or prompt does not touch the schedule");
});

test("the form's input is checked, in sentences", () => {
  const known = { repos: ["web"], profiles: ["easy"] };
  const error = (over: Partial<AutomationInput>) => {
    const r = checkAutomation(input(over), known);
    return r.ok ? undefined : r.error;
  };
  assert.equal(error({}), undefined);
  assert.equal(error({ profile: "easy", maxUsd: 2.5 }), undefined);
  assert.match(error({ name: " " })!, /name/);
  assert.match(error({ prompt: "" })!, /what it should do/);
  assert.match(error({ repo: "api" })!, /No repository called "api"/);
  assert.match(error({ profile: "gone" })!, /No profile/);
  assert.match(error({ maxUsd: 0 })!, /above 0/);
  for (const schedule of [{ every: "day", at: "24:00" }, { every: "day", at: "7:00" }, { every: "week", at: "07:00" }, { every: "week", day: 7, at: "07:00" }, { every: "hour", minute: 60 }, { every: "hour", minute: -1 }, { every: "cron" }])
    assert.match(error({ schedule: schedule as Schedule })!, /schedule/, JSON.stringify(schedule));
});

// --- a world of fakes

const IDLE: RunChats = { chat: true, working: false, talked: false, program: false };

function world(over: Partial<AutomationDeps> = {}) {
  const w = {
    now: local("2026-12-23T10:00"),
    automations: [] as Automation[],
    features: [] as Feature[],
    chats: new Map<string, RunChats>(),
    sent: [] as { chatId: string; text: string; by: string }[],
    retired: [] as { id: string; mode: string }[],
    created: [] as { a: Automation; firedAt: string }[],
    prsAsked: [] as string[],
    ended: [] as string[],
    prUrl: null as string | null,
    sendError: undefined as string | undefined,
    createError: undefined as string | undefined,
    cost: 0,
    changes: "no" as "yes" | "no" | "unknown",
    others: { wishes: [], auditions: [], tuning: [], tuneUps: [] } as ReturnType<AutomationDeps["others"]>,
  };
  let n = 0;
  const deps: AutomationDeps = {
    now: () => w.now,
    automations: () => w.automations,
    setAutomations: (fn) => void (w.automations = fn(w.automations)),
    known: () => ({ repos: ["web", "api"], profiles: ["easy"] }),
    runs: () => w.features,
    patchRun: (id, patch) => void (w.features = w.features.map((f) => (f.id === id ? { ...f, automation: { ...f.automation!, ...patch } } : f))),
    hallOf: () => "default",
    create: async (a, run) => {
      w.created.push({ a, firedAt: w.automations.find((x) => x.id === a.id)!.firedAt });
      const id = `f${++n}`;
      const path = join(tmp, id);
      w.features = [...w.features, { id, name: `song-${n}`, folder: path, createdAt: "", archived: false, port: 0, automation: run, repos: [{ name: a.repo, source: path, path, branch: "b", baseRef: "main", setup: "none" }] }];
      if (w.createError) return { ok: false, error: w.createError };
      return { ok: true, value: w.features.at(-1)! };
    },
    chat: {
      create: (featureId) => (w.chats.set(featureId, { ...IDLE, working: true }), { ok: true, value: { id: `c-${featureId}`, reportTool: "REPORT" } }),
      send: (chatId, text, by): Result<void> => {
        if (w.sendError) return { ok: false, error: w.sendError };
        w.sent.push({ chatId, text, by });
        const id = chatId.slice(2);
        w.chats.set(id, { ...IDLE, working: true });
        return { ok: true, value: undefined };
      },
      central: (featureId) => (w.chats.get(featureId)?.chat ? `c-${featureId}` : undefined),
      facts: (featureId) => w.chats.get(featureId) ?? { ...IDLE, chat: false },
      endSession: (chatId) => void w.ended.push(chatId),
    },
    changes: async () => w.changes,
    costUsd: () => w.cost,
    createPrs: async (id) => void w.prsAsked.push(id),
    pr: async () => w.prUrl,
    retire: async (id, mode) => {
      w.retired.push({ id, mode });
      w.features = w.features.filter((f) => f.id !== id);
    },
    log: () => {},
    warn: () => {},
    others: () => w.others,
    changed: () => {},
    ...over,
  };
  const auto = new Automations(deps);
  const made = (over2: Partial<AutomationInput> = {}) => {
    const r = auto.save(input(over2));
    assert.ok(r.ok);
    return r.value.id;
  };
  /** A run whose turn has ended: started now, then idle, with its report. */
  const ran = async (outcome?: "nothing" | "found", id = made()) => {
    const r = await auto.runNow(id);
    assert.ok(r.ok, r.ok ? "" : r.error);
    if (outcome) auto.report(r.value, outcome, "Looked around.");
    w.chats.set(r.value, IDLE);
    return r.value;
  };
  const run = (id: string) => w.features.find((f) => f.id === id)?.automation;
  return { w, auto, made, ran, run, one: () => w.automations[0] };
}
const TOMORROW = local("2026-12-24T07:00");

// --- starting

test("a due automation starts one run: its repo, prompt and the fixed instructions, with firedAt saved before", async () => {
  const { w, auto, made, run, one } = world();
  made({ repo: "api", profile: "easy", maxUsd: 3 });
  await auto.tick();
  assert.equal(w.created.length, 0, "not due yet");
  w.now = TOMORROW;
  await auto.tick();
  await auto.tick();
  assert.equal(w.created.length, 1);
  assert.equal(Date.parse(w.created[0].firedAt), TOMORROW, "saved before the run was made");
  assert.equal(w.created[0].a.repo, "api");
  assert.equal(w.created[0].a.profile, "easy");
  assert.equal(w.sent.length, 1);
  const { text, by } = w.sent[0];
  assert.equal(by, "superconductor");
  assert.match(text, /^Update the changelog\n/);
  for (const rule of [/Nobody is watching/, /Do not push and do not open a pull request/, /call REPORT/]) assert.match(text, rule);
  assert.equal(run("f1")!.name, "Changelog");
  assert.equal(run("f1")!.maxUsd, 3);
  assert.equal(one().lastRunAt, new Date(TOMORROW).toISOString());
});

test("times missed while the app was closed give exactly one run at the next start", async () => {
  const { w, auto, made, one } = world();
  made({ schedule: { every: "hour", minute: 0 } });
  w.now = local("2026-12-26T09:30");
  await auto.tick();
  assert.equal(w.created.length, 1);
  w.chats.set("f1", IDLE);
  auto.report("f1", "nothing", "Nothing.");
  await auto.tick();
  assert.deepEqual(w.retired, [{ id: "f1", mode: "archive" }], "out of the way");
  await auto.tick();
  assert.equal(w.created.length, 1, "the other missed hours are gone");
  assert.equal(isDue(one(), local("2026-12-26T10:00")), true);
});

test("at most one run starts per tick, and a tick that comes while one is at work does nothing", async () => {
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const { w, auto, made } = world({ pr: async () => null });
  made({ name: "A" });
  made({ name: "B" });
  w.now = TOMORROW;
  const slow = world({ create: async () => (await gate, { ok: false, error: "no" }) });
  slow.made();
  slow.w.now = TOMORROW;
  const first = slow.auto.tick();
  const again = slow.auto.tick();
  await again;
  release();
  await first;
  assert.equal(slow.one().lastError?.text, "no", "one try only");
  await auto.tick();
  assert.deepEqual(w.created.map((c) => c.a.name), ["A"]);
  await auto.tick();
  assert.deepEqual(w.created.map((c) => c.a.name), ["A", "B"]);
});

test("while its last run works or waits, a scheduled time is skipped and noted, and Run now is refused with the reason", async () => {
  const { w, auto, ran, one } = world();
  const f = await ran();
  w.chats.set(f, { ...IDLE, working: true });
  w.now = TOMORROW;
  await auto.tick();
  assert.equal(w.created.length, 1);
  assert.match(one().lastSkipped!.why, /still working/);
  assert.equal(Date.parse(one().firedAt), TOMORROW, "skipped for good, not tried every tick");
  assert.deepEqual(await auto.runNow(one().id), { ok: false, error: "Its last run is still working." });
  w.chats.set(f, IDLE); // ended without a report: waits for the user
  assert.match(((await auto.runNow(one().id)) as { error: string }).error, /waits for you/);
  w.now += 24 * HOUR;
  await auto.tick();
  assert.match(one().lastSkipped!.why, /waits for you/);
  assert.equal(w.created.length, 1);
  // Approved, it no longer holds up the next.
  w.changes = "yes";
  w.prUrl = "https://github.com/o/r/pull/1";
  assert.ok((await auto.approve(f)).ok);
  w.now += 24 * HOUR;
  await auto.tick();
  assert.equal(w.created.length, 2);
  assert.equal(one().lastSkipped, undefined, "cleared once one starts");
});

test("Run now works while it is off, and leaves the schedule as it is", async () => {
  const { auto, made, one, w } = world();
  const id = made({ enabled: false });
  const { firedAt } = one();
  w.now += 5 * HOUR;
  assert.ok((await auto.runNow(id)).ok);
  assert.equal(one().firedAt, firedAt);
  assert.equal(w.created.length, 1);
});

test("a run that cannot start leaves an error in the inbox until dismissed or the next start, and nothing half-made", async () => {
  const { w, auto, made, one } = world();
  const id = made();
  w.createError = "web: no such folder";
  assert.deepEqual(await auto.runNow(id), { ok: false, error: "web: no such folder" });
  assert.equal(w.features.length, 0);
  assert.deepEqual(w.retired, [{ id: "f1", mode: "delete" }]);
  assert.deepEqual((await auto.overview()).inbox.map((r) => r.kind), ["error"]);
  auto.dismissError(id);
  assert.equal((await auto.overview()).inbox.length, 0);
  w.createError = undefined;
  w.sendError = "Claude is not logged in.";
  await auto.runNow(id);
  assert.equal(one().lastError?.text, "Claude is not logged in.");
  assert.equal(w.features.length, 0, "a run nobody was told about is removed too");
  w.sendError = undefined;
  assert.ok((await auto.runNow(id)).ok);
  assert.equal(one().lastError, undefined);
});

test("deleting an automation leaves its runs usable", async () => {
  const { w, auto, ran, one } = world();
  const f = await ran("found");
  w.changes = "yes";
  assert.ok(auto.remove(one().id).ok);
  const o = await auto.overview();
  assert.equal(o.automations.length, 0);
  assert.equal(o.inbox[0].kind === "run" && o.inbox[0].automation, "Changelog");
  assert.ok((await auto.approve(f)).ok);
});

// --- a run that ended

const sh = (cwd: string, ...a: string[]) => execFileSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=T", ...a], { cwd, stdio: "pipe" });
/** A repo with a worktree on a branch of its own, as a run's feature has it. */
function worktree(name: string): Feature {
  const root = join(tmp, `${name}-main`);
  mkdirSync(root, { recursive: true });
  sh(root, "init", "-q", "-b", "main");
  writeFileSync(join(root, "a.txt"), "hello\n");
  writeFileSync(join(root, ".gitignore"), ".env\n");
  sh(root, "add", ".");
  sh(root, "commit", "-q", "-m", "base");
  const path = join(tmp, name);
  sh(root, "worktree", "add", "-q", "-b", name, path, "main");
  writeFileSync(join(path, ".env"), "copied local file\n");
  return { id: name, name, folder: path, createdAt: "", archived: false, port: 0, repos: [{ name: "web", source: root, path, branch: name, baseRef: "main", setup: "none" }] };
}

test("a run that reported nothing and left a clean worktree archives itself (a real worktree)", async () => {
  const wt = worktree("clean");
  const { w, auto, ran } = world({ changes: () => worktreeChanges(wt) });
  const f = await ran("nothing");
  await auto.turnEnded(f);
  assert.deepEqual(w.retired, [{ id: f, mode: "archive" }]);
  assert.equal((await auto.overview()).inbox.length, 0);
});

const dirty: Record<string, (f: Feature) => void> = {
  "uncommitted changes": (f) => writeFileSync(join(f.repos[0].path, "a.txt"), "changed\n"),
  "untracked files": (f) => {
    mkdirSync(join(f.repos[0].path, "new"));
    writeFileSync(join(f.repos[0].path, "new", "b.txt"), "b\n");
  },
  "a commit of its own": (f) => {
    writeFileSync(join(f.repos[0].path, "a.txt"), "changed\n");
    sh(f.repos[0].path, "commit", "-q", "-am", "mine");
  },
  "a base git does not know": (f) => void (f.repos[0].baseRef = "origin/gone"),
  "a worktree git cannot read": (f) => void (f.repos[0].path = join(tmp, "nowhere")),
  "a second repo with changes": (f) => {
    const other = worktree(`${f.name}-other`);
    writeFileSync(join(other.repos[0].path, "a.txt"), "changed\n");
    f.repos.push(other.repos[0]);
  },
};
for (const [i, [what, make]] of Object.entries(dirty).entries())
  test(`a run that reported nothing but left ${what} waits for the user`, async () => {
    const wt = worktree(`dirty-${i}`);
    make(wt);
    assert.equal(await worktreeChanges(wt), /git/.test(what) ? "unknown" : "yes");
    const { w, auto, ran } = world({ changes: () => worktreeChanges(wt) });
    const f = await ran("nothing");
    await auto.turnEnded(f);
    await auto.tick();
    assert.deepEqual(w.retired, []);
    const [row] = (await auto.overview()).inbox;
    assert.equal(row.kind === "run" && row.state, "changes");
  });

const waits: Record<string, { report?: "nothing" | "found"; chats?: Partial<RunChats>; run?: Partial<AutomationRun>; state?: string }> = {
  "reported found": { report: "found", state: "found" },
  "asks something": { report: "nothing", chats: { working: true, asks: "may it use Bash?" }, state: "asks" },
  failed: { report: "nothing", chats: { error: "API error" }, state: "failed" },
  "ended without a report": { state: "no-report" },
  "was revised": { report: "nothing", run: { revisedAt: "2026-12-23T10:00:00Z" }, state: "nothing" },
  "was talked to": { report: "nothing", chats: { talked: true }, state: "nothing" },
  "has a program running": { report: "nothing", chats: { program: true }, state: "nothing" },
};
for (const [what, c] of Object.entries(waits))
  test(`a run that ${what} is never archived by itself: it waits in the inbox`, async () => {
    const { w, auto, ran } = world();
    const f = await ran(c.report);
    w.chats.set(f, { ...IDLE, ...c.chats });
    if (c.run) w.features[0].automation = { ...w.features[0].automation!, ...c.run };
    await auto.turnEnded(f);
    await auto.tick();
    assert.deepEqual(w.retired, []);
    const [row] = (await auto.overview()).inbox;
    assert.equal(row.kind === "run" && row.state, c.state);
  });

test("a run whose chat stopped on the usage limit counts as working: not archived, not in the inbox", async () => {
  const { w, auto, ran, one } = world();
  const f = await ran("nothing");
  w.chats.set(f, { ...IDLE, working: true });
  await auto.turnEnded(f);
  assert.deepEqual(w.retired, []);
  const o = await auto.overview();
  assert.equal(o.inbox.length, 0);
  assert.equal(o.automations[0].live[0].working, true);
  assert.match(((await auto.runNow(one().id)) as { error: string }).error, /still working/);
});

test("a run that cannot be archived stays in the inbox with why", async () => {
  const { auto, ran, run } = world({ retire: async () => Promise.reject(new Error("disk full")) });
  const f = await ran("nothing");
  await auto.turnEnded(f);
  assert.match(run(f)!.note!, /disk full/);
  assert.equal((await auto.overview()).inbox.length, 1);
});

test("the report is kept on the run, and only for a run", async () => {
  const { auto, ran, run } = world();
  const f = await ran();
  assert.match(auto.report(f, "found", "  Two flaky tests.  "), /Noted/);
  assert.equal(run(f)!.report?.outcome, "found");
  assert.equal(run(f)!.report?.summary, "Two flaky tests.");
  assert.match(auto.report(f, "found", " "), /summary/);
  assert.match(auto.report("other", "nothing", "x"), /not a run/);
});

// --- the user's actions

test("Approve asks for the PR on the existing path; refused without changes or while it works", async () => {
  const { w, auto, ran, run } = world();
  const f = await ran("found");
  assert.match(((await auto.approve(f)) as { error: string }).error, /no changes/);
  w.changes = "yes";
  w.chats.set(f, { ...IDLE, working: true });
  assert.match(((await auto.approve(f)) as { error: string }).error, /still working/);
  assert.deepEqual(w.prsAsked, []);
  w.chats.set(f, IDLE);
  assert.ok((await auto.approve(f)).ok);
  assert.deepEqual(w.prsAsked, [f]);
  assert.ok(run(f)!.approvedAt);
  assert.equal((await auto.overview()).inbox.length, 0, "off the inbox");
  assert.match(((await auto.approve(f)) as { error: string }).error, /approved already/);
});

test("an approved run whose turn ends without a PR is back in the inbox with a note; with one, it stays approved", async () => {
  let github: () => Promise<string | null> = async () => null;
  const { w, auto, ran, run } = world({ pr: () => github() });
  const f = await ran("found");
  w.changes = "yes";
  await auto.approve(f);
  w.chats.set(f, { ...IDLE, working: true });
  await auto.tick();
  assert.ok(run(f)!.approvedAt, "still at it");
  w.chats.set(f, { ...IDLE, error: "push rejected" });
  github = async () => Promise.reject(new Error("offline"));
  await auto.tick();
  assert.ok(run(f)!.approvedAt, "GitHub cannot say: looked at again later");
  github = async () => null;
  await auto.tick();
  assert.equal(run(f)!.approvedAt, undefined);
  assert.match(run(f)!.note!, /no pull request came of it: push rejected/);
  assert.equal((await auto.overview()).inbox.length, 1);
  await auto.approve(f);
  assert.equal(run(f)!.note, undefined);
  w.chats.set(f, IDLE);
  github = async () => "https://github.com/o/r/pull/1";
  await auto.tick();
  assert.ok(run(f)!.approvedAt);
  assert.equal(run(f)!.prUrl, "https://github.com/o/r/pull/1");
});

test("Approve that fails changes nothing; a PR opened by hand already is taken as the approval", async () => {
  const { w, auto, ran, run } = world({ createPrs: async () => Promise.reject(new Error("There are no PRs to create now.")) });
  const f = await ran("found");
  w.changes = "yes";
  assert.deepEqual(await auto.approve(f), { ok: false, error: "There are no PRs to create now." });
  assert.equal(run(f)!.approvedAt, undefined);
  w.prUrl = "https://github.com/o/r/pull/2";
  assert.ok((await auto.approve(f)).ok);
  assert.ok(run(f)!.approvedAt);
});

test("Revise sends the user's words and clears the report; a send that fails changes nothing", async () => {
  const { w, auto, ran, run } = world();
  const f = await ran("found");
  const before = run(f);
  w.sendError = "Not logged in.";
  assert.deepEqual(await auto.revise(f, "Shorter"), { ok: false, error: "Not logged in." });
  assert.deepEqual(run(f), before);
  w.sendError = undefined;
  assert.match(((await auto.revise(f, "  ")) as { error: string }).error, /what to revise/);
  assert.ok((await auto.revise(f, " Shorter ")).ok);
  assert.deepEqual(w.sent.at(-1), { chatId: `c-${f}`, text: "Shorter", by: "you" });
  assert.equal(run(f)!.report, undefined);
  assert.ok(run(f)!.revisedAt);
  assert.equal((await auto.overview()).inbox.length, 0, "working again");
});

test("Discard deletes the run's feature; Archive only takes a run without changes; a run that is gone says so", async () => {
  const { w, auto, ran, one } = world();
  const f = await ran("found");
  w.changes = "yes";
  assert.match(((await auto.archive(f)) as { error: string }).error, /has changes/);
  assert.ok((await auto.discard(f)).ok);
  assert.deepEqual(w.retired, [{ id: f, mode: "delete" }]);
  assert.deepEqual(await auto.discard(f), { ok: false, error: "That run is gone." });
  w.changes = "no";
  const g = await ran("found", one().id);
  assert.ok((await auto.archive(g)).ok);
  assert.deepEqual(w.retired.at(-1), { id: g, mode: "archive" });
});

test("a run's cap: what is left of it, counted afresh when the user lets it carry on", async () => {
  const { w, auto, ran, run, made } = world();
  const f = await ran("found", made({ maxUsd: 2 }));
  assert.equal(auto.budgetLeft(run(f)!, 0.5), 1.5);
  assert.equal(auto.budgetLeft(run(f)!, 5), 0);
  assert.equal(auto.budgetLeft({ id: "a", name: "A", startedAt: "" }, 5), undefined, "no cap");
  w.cost = 2;
  w.sendError = "no";
  await auto.revise(f, "More");
  assert.equal(run(f)!.budgetBase, undefined, "not sent: as it was");
  w.sendError = undefined;
  await auto.revise(f, "More");
  assert.equal(auto.budgetLeft(run(f)!, 2), 2);
  assert.deepEqual(w.ended, [`c-${f}`, `c-${f}`], "a session keeps the cap it started with: it starts again");
});

// --- the inbox

test("the inbox lists exactly what waits: runs, needs-human wishes, ready auditions, repos out of tune", () => {
  const run = (id: string, over: Partial<AutomationRun> = {}, facts: Partial<RunFacts> = {}) => ({
    featureId: id, hall: "default", song: id, repo: "web",
    run: { id: "a", name: "A", startedAt: "2026-12-23T10:00:00Z", report: { outcome: "found" as const, summary: "x", at: "" }, ...over },
    facts: { ...IDLE, changes: "yes" as const, ...facts },
  });
  const nothing = { outcome: "nothing" as const, summary: "", at: "" };
  const d: InboxInput = {
    automations: [{ id: "a", ...input(), createdAt: "", firedAt: "", lastError: { at: "", text: "no" } }, { id: "b", ...input(), createdAt: "", firedAt: "" }],
    runs: [
      run("waits"),
      run("asks", {}, { working: true, asks: "?" }),
      run("works", {}, { working: true }),
      run("approved", { approvedAt: "x" }),
      run("approved-asks", { approvedAt: "x" }, { working: true, asks: "?" }),
      run("leaving", { report: nothing }, { changes: "no" }),
    ],
    wishes: [
      { key: "web#1", title: "Asks", stage: "needs-human", featureId: "w1", askingChatId: "c1" },
      { key: "web~2", title: "A Commission", stage: "needs-human" },
      { key: "web#3", title: "Handed off", stage: "needs-human", handedOff: { at: "" } },
      { key: "web#4", title: "At work", stage: "implementing" },
    ],
    auditions: [{ id: "r", repo: "web", number: 1, title: "t", stage: "ready" }, { id: "s", repo: "web", number: 2, title: "t", stage: "auditioning" }, { id: "t", repo: "web", number: 3, title: "t", stage: "failed" }],
    tuning: [
      { repo: "web", alerts: [{ number: 1, severity: "critical" }, { number: 2, severity: "high" }, { number: 3, severity: "low" }] },
      { repo: "muted", muted: {}, alerts: [{ number: 1, severity: "critical" }] },
      { repo: "minor", alerts: [{ number: 1, severity: "medium" }] },
      { repo: "tuned", alerts: [{ number: 1, severity: "critical" }] },
      { repo: "partly", alerts: [{ number: 1, severity: "critical" }, { number: 2, severity: "high" }] },
    ],
    tuneUps: [{ repo: "tuned", alerts: [1] }, { repo: "partly", alerts: [1] }],
  };
  const rows = inboxRows(d);
  assert.deepEqual(rows.map((r) => r.key).sort(), ["audition:r", "error:a", "run:approved-asks", "run:asks", "run:waits", "tuning:partly", "tuning:web", "wish:web#1", "wish:web~2"].sort());
  const row = (key: string) => rows.find((r) => r.key === key)!;
  assert.deepEqual(row("tuning:web"), { kind: "tuning", key: "tuning:web", repo: "web", critical: 1, high: 1 });
  assert.equal((row("wish:web#1") as { chatId?: string }).chatId, "c1");
  assert.equal((row("wish:web~2") as { featureId?: string }).featureId, undefined);
  assert.deepEqual((row("run:waits") as { can: string[] }).can, ["approve", "revise", "discard"]);
  assert.deepEqual((row("run:asks") as { can: string[] }).can, ["discard"]);
  assert.deepEqual((row("run:approved-asks") as { can: string[] }).can, []);
});

test("a run without a chat never got going: it can only be discarded or archived", () => {
  const run: AutomationRun = { id: "a", name: "A", startedAt: "" };
  const facts: RunFacts = { ...IDLE, chat: false, changes: "no" };
  assert.equal(runState(run, facts), "failed");
  assert.equal(runState(run, { ...facts, starting: true }), "working");
  assert.equal(archivesItself(run, facts), false);
  assert.match(refusal("revise", run, facts)!, /no chat/);
  assert.equal(refusal("discard", run, facts), undefined);
});

test("what a chat asks: a question, a permission, repos to add or a site to open, until answered", () => {
  assert.equal(runAsk([]), undefined);
  assert.match(runAsk([{ kind: "permission", id: "p", tool: "Bash", input: {} }])!, /Bash/);
  assert.equal(runAsk([{ kind: "proposal", id: "p", repos: [{ name: "api", reason: "" }] }]), "add api?");
  assert.equal(runAsk([{ kind: "proposal", id: "p", repos: [], answer: { added: [], declined: [] } }]), undefined);
  assert.match(runAsk([{ kind: "site_ask", id: "s", site: "https://example.com", url: "" }])!, /example\.com/);
});

// --- kept

test("automations are kept across a restart; a state saved before them loads and gives an empty screen", async () => {
  const file = join(tmp, "state", "state.json");
  mkdirSync(join(tmp, "state"));
  const old = { features: [{ id: "f1", name: "one", folder: "/f/1", createdAt: "2026-01-01T00:00:00Z", archived: false, port: 45000, repos: [] }], chats: [], comments: [], visits: [] };
  writeFileSync(file, JSON.stringify(old));
  const store = new Store(file);
  assert.equal(store.get().automations, undefined);
  assert.equal(store.get().features[0].automation, undefined);
  const { auto } = world({
    automations: () => store.get().automations ?? [],
    setAutomations: (fn) => void store.update((s) => ({ ...s, automations: fn(s.automations ?? []) })),
    runs: () => store.get().features.filter((f) => f.automation && !f.archived),
  });
  assert.deepEqual(await auto.overview(), { automations: [], inbox: [] });
  await auto.tick();
  const r = auto.save(input());
  assert.ok(r.ok);
  assert.deepEqual(new Store(file).get().automations, [r.value]);
});

test("while everything is paused none starts by itself; a time that passed meanwhile starts once after, and by hand it starts", async () => {
  let paused = true;
  const { w, auto, made } = world({ paused: () => paused });
  const id = made();
  w.now = TOMORROW + 3_600_000;
  await auto.tick();
  assert.equal(w.created.length, 0);
  paused = false;
  await auto.tick();
  await auto.tick();
  assert.equal(w.created.length, 1);
  paused = true;
  w.chats.set(w.features[0].id, IDLE);
  w.features = [];
  assert.ok((await auto.runNow(id)).ok);
});
