// The Todo log: which days music was worked on (from the chats' saved lines), and the log built from them.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileDays, workedMusic } from "../src/main/core/worklog.ts";
import type { Chat } from "../src/shared/chat.ts";
import { addNode, EMPTY_TODOLIST, markBecame, type TodoList, toggleCheckIn } from "../src/shared/todolist.ts";
import type { ArchivedFeature, Feature } from "../src/shared/types.ts";
import { daysBetween, linkedIds, musicLog, userDays, type WorkedMusic, workLog } from "../src/shared/worklog.ts";

/** A local moment as ISO (what the chats save), so the tests do not depend on the machine's time zone. */
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString();
const user = (when: string) => JSON.stringify({ t: "user", id: "u", text: "hi", at: when });

test("userDays: only your messages count, by their local day, within the range", () => {
  const lines = [
    user(at(2026, 11, 18, 0, 5)),
    user(at(2026, 11, 18, 23, 55)),
    JSON.stringify({ t: "text", id: "t", text: "answer", at: at(2026, 11, 19) }),
    JSON.stringify({ t: "status", at: at(2026, 11, 19) }),
    user(at(2026, 11, 20)),
    user(at(2026, 11, 25)),
    '{"t":"user", broken',
    JSON.stringify({ t: "user", id: "x", text: "no time" }),
    "",
  ];
  assert.deepEqual(userDays(lines, "2026-11-18", "2026-11-20"), ["2026-11-18", "2026-11-20"]);
  assert.deepEqual(userDays(lines, "2026-11-19", "2026-11-19"), []);
  assert.deepEqual(userDays(lines, "2026-11-25", "2026-11-25"), ["2026-11-25"]);
});

test("userDays: history carried over from an archived feature is not counted again", () => {
  const lines = [user(at(2026, 10, 1)), JSON.stringify({ t: "continued", id: "c", from: "old", archivedAt: at(2026, 10, 2), at: at(2026, 11, 1) }), user(at(2026, 11, 2))];
  assert.deepEqual(userDays(lines, "2026-01-01", "2026-12-31"), ["2026-11-02"]);
});

test("daysBetween: newest first, both ends in, either order, across months", () => {
  assert.deepEqual(daysBetween("2026-10-30", "2026-11-02"), ["2026-11-02", "2026-11-01", "2026-10-31", "2026-10-30"]);
  assert.deepEqual(daysBetween("2026-11-02", "2026-10-31"), ["2026-11-02", "2026-11-01", "2026-10-31"]);
  assert.deepEqual(daysBetween("2026-11-20", "2026-11-20"), ["2026-11-20"]);
});

const m = (id: string, days: string[], extra: Partial<WorkedMusic> = {}): WorkedMusic => ({ id, name: id, archived: false, days, ...extra });

test("musicLog: leaves out music a todo became, filters by orchestra (standalone chats have none), keeps to the range", () => {
  const music = [m("a", ["2026-11-18", "2026-11-20"], { line: "web" }), m("b", ["2026-11-20"], { line: "app" }), m("c", ["2026-11-20"], { kind: "chat" }), m("linked", ["2026-11-20"], { line: "web" })];
  const linked = new Set(["linked"]);
  const all = musicLog(music, linked, "2026-11-18", "2026-11-20");
  assert.deepEqual(all.get("2026-11-20")?.map((x) => x.id), ["a", "b", "c"]);
  assert.deepEqual(all.get("2026-11-18")?.map((x) => x.id), ["a"]);
  const web = musicLog(music, linked, "2026-11-18", "2026-11-20", "web");
  assert.deepEqual(web.get("2026-11-20")?.map((x) => x.id), ["a"]);
  assert.deepEqual([...musicLog(music, linked, "2026-11-19", "2026-11-19").keys()], []);
  assert.deepEqual([...musicLog(music, linked, "2026-11-20", "2026-11-21").keys()], ["2026-11-20"]);
});

test("workLog: per day, checked-in items, items whose music was worked on (via), then music without a todo", () => {
  let l: TodoList = EMPTY_TODOLIST;
  l = addNode(l, null, "folder", "Work", "work", "T");
  l = addNode(l, "work", "item", "Fix login", "fix", "T");
  l = addNode(l, null, "item", "Ship it", "ship", "T");
  l = addNode(l, null, "item", "Wished", "wish", "T");
  l = markBecame(l, "fix", "music", "2026-11-19", "feat-fix");
  l = markBecame(l, "wish", "wish", "2026-11-18", "https://github.com/o/r/issues/1");
  l = toggleCheckIn(l, "ship", "2026-11-20");
  l = toggleCheckIn(l, "fix", "2026-11-20");
  assert.deepEqual([...linkedIds(l.nodes)], ["feat-fix"], "a wish's URL is not music");
  const music = [m("feat-fix", ["2026-11-19", "2026-11-20"]), m("other", ["2026-11-20"], { archived: true, folder: "/arch/other" })];
  const log = workLog(l.nodes, music, "2026-11-18", "2026-11-20");
  assert.deepEqual(log.map((d) => d.day), ["2026-11-20", "2026-11-19", "2026-11-18"], "newest first, empty days left out");
  assert.deepEqual(
    log[0].todos.map((t) => [t.id, t.checkedIn, t.via?.id ?? null, t.path]),
    [
      ["fix", true, "feat-fix", ["Work"]],
      ["ship", true, null, []],
    ],
  );
  assert.deepEqual(log[0].music.map((x) => x.id), ["other"]);
  assert.deepEqual(log[1].todos.map((t) => [t.id, t.checkedIn, t.finished, t.via?.id]), [["fix", false, true, "feat-fix"]], "worked on and done that day without a check-in: once, with its music");
  assert.deepEqual(log[1].music, []);
  assert.deepEqual(log[2].todos.map((t) => [t.id, t.checkedIn, t.finished]), [["wish", false, true]], "a done item shows on the day it was done");
  assert.deepEqual(workLog(l.nodes, music, "2026-11-20", "2026-11-19").map((d) => d.day), ["2026-11-20", "2026-11-19"], "either order");
  assert.deepEqual(workLog(l.nodes, music, "2026-11-20", "2026-11-20", "web")[0].music, [], "the orchestra filter narrows the music");
});

test("workedMusic: live and archived features from their chat files; Coda runs, lessons chats and quiet features left out", () => {
  const dir = mkdtempSync(join(tmpdir(), "worklog-"));
  try {
    const chatsDir = join(dir, "chats");
    mkdirSync(chatsDir);
    const file = (id: string) => join(chatsDir, `${id}.jsonl`);
    writeFileSync(file("c1"), `${user(at(2026, 11, 20))}\n`);
    writeFileSync(file("c2"), `${user(at(2026, 11, 19))}\n`);
    writeFileSync(file("lessons"), `${user(at(2026, 11, 18))}\n`);
    writeFileSync(file("coda"), `${user(at(2026, 11, 18))}\n`);
    writeFileSync(file("old"), `${user(at(2026, 11, 20))}\n`);
    // Last written long before the range: not read at all.
    utimesSync(file("old"), new Date(2020, 0, 1), new Date(2020, 0, 1));
    const f = (id: string, extra: Partial<Feature> = {}) => ({ id, name: id, folder: dir, createdAt: "T", archived: false, port: 0, repos: [], ...extra }) as Feature;
    const c = (id: string, featureId: string, extra: Partial<Chat> = {}) => ({ id, featureId, title: id, model: "m", effort: "e", mode: "x", createdAt: "T", ...extra }) as unknown as Chat;
    const live = {
      features: [f("f1", { line: "web", title: "Login" }), f("f2"), f("coda-run", { codaFor: { name: "f1", folder: dir, archived: false, repos: [] } }), f("quiet")],
      chats: [c("c1", "f1"), c("c2", "f1"), c("lessons", "f2", { lessons: true }), c("coda", "coda-run"), c("old", "quiet")],
    };
    const arch = join(dir, "arch");
    mkdirSync(join(arch, "chats"), { recursive: true });
    writeFileSync(join(arch, "chats", "01-x.jsonl"), `${user(at(2026, 11, 18))}\n`);
    const archived: ArchivedFeature[] = [
      { id: "a1", name: "a1", kind: "chat", folder: arch, archivedAt: "T", createdAt: "T", repos: [], closedPrs: [], chats: [{ id: "x", title: "x", agent: "claude", file: join("chats", "01-x.jsonl"), messages: 1 }] },
      { id: "a2", name: "a2", coda: true, folder: arch, archivedAt: "T", createdAt: "T", repos: [], closedPrs: [], chats: [{ id: "x", title: "x", agent: "claude", file: join("chats", "01-x.jsonl"), messages: 1 }] },
    ];
    const got = workedMusic(live, file, archived, "2026-11-01", "2026-11-30");
    assert.deepEqual(got, [
      { id: "f1", name: "f1", title: "Login", line: "web", archived: false, days: ["2026-11-19", "2026-11-20"] },
      { id: "a1", name: "a1", kind: "chat", archived: true, folder: arch, days: ["2026-11-18"] },
    ]);
    assert.deepEqual(fileDays(join(dir, "missing.jsonl"), "2026-11-01", "2026-11-30"), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
