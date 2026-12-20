// Every hall at once: one State over each hall's own state file, split back by the hall each feature is in.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { HallStores } from "../src/main/core/hallstores.ts";
import { backupPath, StateCorruptError } from "../src/main/core/store.ts";
import { DEFAULT_HALL_ID, type HallPaths } from "../src/main/core/halls.ts";
import type { Chat } from "../src/shared/chat.ts";
import type { Feature, Hall, State } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-hallstores-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

let n = 0;
/** A fresh set of halls: the Home hall and "work", each with its state file. */
function setup(states: Partial<Record<string, Partial<State>>> = {}) {
  const dir = join(tmp, `case-${++n}`);
  const paths = (id: string): HallPaths => ({
    featuresRoot: join(dir, id, "features"),
    chatsRoot: join(dir, id, "features"),
    archiveRoot: join(dir, id, "archive"),
    codaRoot: join(dir, id, "coda"),
    linerNotesRoot: join(dir, id, "liner-notes"),
    stateFile: join(dir, id, ".hall", "state.json"),
    logsDir: join(dir, id, ".hall", "logs"),
    watchDir: join(dir, id, ".hall", "watch"),
    isDefault: id === DEFAULT_HALL_ID,
  });
  const halls: Hall[] = [
    { id: DEFAULT_HALL_ID, name: "Home hall", root: join(dir, DEFAULT_HALL_ID) },
    { id: "work", name: "Work", root: join(dir, "work") },
  ];
  for (const [id, s] of Object.entries(states)) {
    const file = paths(id).stateFile;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(s));
  }
  const read = (id: string) => JSON.parse(readFileSync(paths(id).stateFile, "utf8")) as State;
  return { halls: halls.map((hall) => ({ hall, paths: paths(hall.id) })), paths, read };
}
const feature = (id: string, extra: Partial<Feature> = {}): Feature => ({ id, name: id, folder: `/f/${id}`, createdAt: "2026-01-01T00:00:00Z", archived: false, port: 45000, repos: [], ...extra });
const chat = (id: string, featureId: string): Chat => ({ id, featureId, agent: "claude", title: id, model: "m", effort: "high", mode: "default", createdAt: "2026-01-01T00:00:00Z" }) as Chat;

test("the halls' features and chats are read as one state; the sidebar is the shown hall's", () => {
  const h = setup({
    [DEFAULT_HALL_ID]: { features: [feature("home-1")], chats: [chat("c1", "home-1")], sidebar: { folders: [{ id: "h", name: "Home" }], children: {}, collapsed: [] } },
    work: { features: [feature("work-1")], chats: [chat("c2", "work-1")], sidebar: { folders: [{ id: "w", name: "Work" }], children: {}, collapsed: [] } },
  });
  const s = new HallStores(h.halls, "work");
  assert.deepEqual(
    s.get().features.map((f) => f.id),
    ["home-1", "work-1"],
  );
  assert.deepEqual(
    s.get().chats.map((c) => c.id),
    ["c1", "c2"],
  );
  assert.equal(s.hallOf("work-1"), "work");
  assert.equal(s.hallOfChat("c1"), DEFAULT_HALL_ID);
  assert.deepEqual(s.get().sidebar.folders, [{ id: "w", name: "Work" }]);
  assert.deepEqual(s.of(DEFAULT_HALL_ID).sidebar.folders, [{ id: "h", name: "Home" }]);
  s.show(DEFAULT_HALL_ID);
  assert.deepEqual(s.get().sidebar.folders, [{ id: "h", name: "Home" }]);
  assert.deepEqual(
    s.of(DEFAULT_HALL_ID).features.map((f) => f.id),
    ["home-1"],
  );
});

test("a change is written to the hall it belongs to, and only that hall's file is touched", () => {
  const h = setup({ [DEFAULT_HALL_ID]: { features: [feature("home-1")] }, work: { features: [feature("work-1")] } });
  const s = new HallStores(h.halls, DEFAULT_HALL_ID);
  const workBefore = readFileSync(h.paths("work").stateFile, "utf8");
  s.update((st) => ({ ...st, chats: [...st.chats, chat("c1", "home-1")] }));
  assert.deepEqual(
    h.read(DEFAULT_HALL_ID).chats.map((c) => c.id),
    ["c1"],
  );
  assert.equal(readFileSync(h.paths("work").stateFile, "utf8"), workBefore);
  s.update((st) => ({ ...st, features: st.features.map((f) => (f.id === "work-1" ? { ...f, title: "Renamed" } : f)) }));
  assert.equal(h.read("work").features[0].title, "Renamed");
  assert.equal(h.read(DEFAULT_HALL_ID).features.length, 1);
});

test("a new feature goes to the hall it names, else to the shown one; its chats follow it", () => {
  const h = setup();
  const s = new HallStores(h.halls, "work");
  s.update((st) => ({ ...st, features: [...st.features, feature("a"), feature("b", { hall: DEFAULT_HALL_ID })] }));
  s.update((st) => ({ ...st, chats: [...st.chats, chat("ca", "a"), chat("cb", "b")] }));
  assert.deepEqual(
    h.read("work").features.map((f) => f.id),
    ["a"],
  );
  assert.deepEqual(
    h.read(DEFAULT_HALL_ID).features.map((f) => f.id),
    ["b"],
  );
  assert.deepEqual(
    h.read("work").chats.map((c) => c.id),
    ["ca"],
  );
  // Switching the hall on screen moves nothing.
  s.show(DEFAULT_HALL_ID);
  s.update((st) => ({ ...st, features: st.features.map((f) => ({ ...f, title: "t" })) }));
  assert.deepEqual(
    h.read("work").features.map((f) => f.id),
    ["a"],
  );
  assert.equal(s.hallOf("a"), "work");
});

test("a feature that ends keeps its visit (and its chats' removal) in its own hall", () => {
  const h = setup({ work: { features: [feature("w")], chats: [chat("cw", "w")] } });
  const s = new HallStores(h.halls, DEFAULT_HALL_ID);
  s.update((st) => ({
    ...st,
    features: st.features.filter((f) => f.id !== "w"),
    chats: st.chats.filter((c) => c.featureId !== "w"),
    visits: [...st.visits, { station: "w", featureId: "w", repos: [], createdAt: "x", endedAt: "y", ended: "archived", merged: false }],
  }));
  const work = h.read("work");
  assert.equal(work.features.length, 0);
  assert.equal(work.chats.length, 0);
  assert.deepEqual(
    work.visits.map((v) => v.featureId),
    ["w"],
  );
  assert.equal(existsSync(h.paths(DEFAULT_HALL_ID).stateFile), false, "the Home hall had nothing to write");
});

test("the machine-wide rest of the state lives in the Home hall; the sidebar in the shown hall", () => {
  const h = setup({ work: { features: [feature("w")], wishRuns: [{ key: "old" }] as never } });
  const s = new HallStores(h.halls, "work");
  s.update((st) => ({ ...st, recentReviewers: { "a/b": [] }, sidebar: { ...st.sidebar, collapsed: ["x"] } }));
  assert.deepEqual(h.read(DEFAULT_HALL_ID).recentReviewers, { "a/b": [] });
  assert.equal(h.read("work").recentReviewers, undefined);
  assert.deepEqual(h.read("work").sidebar.collapsed, ["x"]);
  // What another hall kept from before halls ran together stays in its file.
  assert.deepEqual(h.read("work").wishRuns, [{ key: "old" }]);
});

test("halls come and go: a dropped hall's features leave the state, a re-added one brings them back", () => {
  const h = setup({ work: { features: [feature("w")] } });
  const s = new HallStores([h.halls[0]], DEFAULT_HALL_ID);
  assert.equal(s.get().features.length, 0);
  s.put(h.halls[1].hall, h.halls[1].paths);
  assert.deepEqual(
    s.get().features.map((f) => f.id),
    ["w"],
  );
  assert.throws(() => s.drop(DEFAULT_HALL_ID));
  s.drop("work");
  assert.equal(s.get().features.length, 0);
  assert.equal(s.has("work"), false);
});

test("listeners hear every change and every switch", () => {
  const h = setup();
  const s = new HallStores(h.halls, DEFAULT_HALL_ID);
  let heard = 0;
  s.subscribe(() => heard++);
  s.update((st) => ({ ...st, features: [...st.features, feature("x")] }));
  s.show("work");
  s.show("work");
  assert.equal(heard, 2);
  assert.equal(s.active, "work");
  assert.throws(() => s.show("nope"));
});

test("a feature moves to another hall with its chats, comments and visits; the state files and hallOf follow", () => {
  const h = setup({
    [DEFAULT_HALL_ID]: { features: [feature("home-1")], chats: [chat("c1", "home-1")] },
    work: {
      features: [feature("w", { hall: "work" })],
      chats: [chat("cw", "w")],
      comments: [{ id: "m1", featureId: "w" } as never],
      visits: [{ station: "w", featureId: "w", repos: [], createdAt: "x" } as never],
    },
  });
  const s = new HallStores(h.halls, DEFAULT_HALL_ID);
  let heard = 0;
  s.subscribe(() => heard++);
  s.move("w", DEFAULT_HALL_ID);
  assert.equal(heard, 1);
  assert.equal(s.hallOf("w"), DEFAULT_HALL_ID);
  assert.equal(s.hallOfChat("cw"), DEFAULT_HALL_ID);
  const home = h.read(DEFAULT_HALL_ID);
  assert.deepEqual(
    home.features.map((f) => f.id),
    ["home-1", "w"],
  );
  assert.equal(home.features[1].hall, DEFAULT_HALL_ID);
  assert.deepEqual(
    home.chats.map((c) => c.id),
    ["c1", "cw"],
  );
  assert.deepEqual(
    home.comments.map((c) => c.id),
    ["m1"],
  );
  assert.deepEqual(
    home.visits.map((v) => v.featureId),
    ["w"],
  );
  const work = h.read("work");
  assert.deepEqual([work.features, work.chats, work.comments, work.visits], [[], [], [], []]);
  // The state as one keeps everything; each hall's view follows.
  assert.deepEqual(
    s.get().features.map((f) => f.id),
    ["home-1", "w"],
  );
  assert.deepEqual(
    s.of(DEFAULT_HALL_ID).chats.map((c) => c.id),
    ["c1", "cw"],
  );
  assert.equal(s.of("work").features.length, 0);
  // Later changes to it are written to its new hall.
  s.update((st) => ({ ...st, features: st.features.map((f) => (f.id === "w" ? { ...f, title: "t" } : f)) }));
  assert.equal(h.read(DEFAULT_HALL_ID).features[1].title, "t");
  assert.equal(h.read("work").features.length, 0);
  // The same hall again changes nothing; an unknown hall or feature is refused.
  s.move("w", DEFAULT_HALL_ID);
  assert.equal(heard, 2);
  assert.throws(() => s.move("w", "nope"), /No such hall/);
  assert.throws(() => s.move("nope", "work"), /Unknown feature/);
});

// --- A hall's corrupt state file (wish #101): refused, never written over; the Home hall's left alone too.
for (const [name, bytes] of [
  ["truncated", Buffer.from(JSON.stringify({ features: [feature("work-1")], chats: [] }).slice(0, 20))],
  ["garbage", Buffer.from("\u0000ÿnot json at all")],
] as const) {
  test(`a hall whose state file is ${name} is refused at start and by put(), and no state file is written`, () => {
    const h = setup({ [DEFAULT_HALL_ID]: { features: [feature("home-1")] } });
    const workFile = h.paths("work").stateFile;
    mkdirSync(dirname(workFile), { recursive: true });
    writeFileSync(workFile, bytes);
    const homeFile = h.paths(DEFAULT_HALL_ID).stateFile;
    const homeBefore = readFileSync(homeFile);

    assert.throws(() => new HallStores(h.halls, DEFAULT_HALL_ID), (e: unknown) => e instanceof StateCorruptError && e.file === workFile);
    assert.ok(readFileSync(workFile).equals(bytes));
    assert.ok(readFileSync(homeFile).equals(homeBefore));

    // Home alone starts; adding the corrupt hall throws and leaves both files as they were.
    const s = new HallStores(h.halls.filter((x) => x.hall.id === DEFAULT_HALL_ID), DEFAULT_HALL_ID);
    const homeNow = readFileSync(homeFile);
    const work = h.halls.find((x) => x.hall.id === "work")!;
    assert.throws(() => s.put(work.hall, work.paths), StateCorruptError);
    assert.equal(s.has("work"), false);
    s.update((x) => ({ ...x, features: [...x.features, feature("home-2")] }));
    assert.ok(readFileSync(workFile).equals(bytes));
    assert.notDeepEqual(readFileSync(homeFile), homeNow); // the Home hall is still written as usual
    assert.deepEqual(
      s.get().features.map((f) => f.id),
      ["home-1", "home-2"],
    );
  });
}

test("every hall's state file is backed up on load", () => {
  const h = setup({ [DEFAULT_HALL_ID]: { features: [feature("home-1")] }, work: { features: [feature("work-1")] } });
  new HallStores(h.halls, DEFAULT_HALL_ID);
  for (const id of [DEFAULT_HALL_ID, "work"]) {
    const file = h.paths(id).stateFile;
    assert.equal(readFileSync(backupPath(file, 1), "utf8"), readFileSync(file, "utf8"));
  }
});

test("archived(): every hall's old visits (or one hall's), and the Home hall's old wish runs", () => {
  const ago = (d: number) => new Date(Date.now() - d * 24 * 60 * 60 * 1000).toISOString();
  const visit = (featureId: string) => ({ station: featureId, featureId, repos: [], createdAt: ago(210), endedAt: ago(200), ended: "archived" as const, merged: true });
  const run = { key: "acme/web#1", repo: "acme/web", number: 1, title: "t", url: "u", line: "", stage: "merged" as const, rounds: 1, startedAt: ago(60), updatedAt: ago(40) };
  const h = setup({ [DEFAULT_HALL_ID]: { visits: [visit("home-old")], wishRuns: [run] }, work: { visits: [visit("work-old")] } });
  const s = new HallStores(h.halls, "work");
  assert.deepEqual(s.get().visits, []);
  assert.deepEqual(s.get().wishRuns, []);
  assert.deepEqual(
    s.archived().visits.map((v) => v.featureId),
    ["home-old", "work-old"],
  );
  assert.deepEqual(
    s.archived("work").visits.map((v) => v.featureId),
    ["work-old"],
  );
  assert.deepEqual(
    s.archived("work").wishRuns.map((r) => r.key),
    ["acme/web#1"],
  );
  assert.ok(existsSync(join(dirname(h.paths("work").stateFile), "state-archive.json")));
});
