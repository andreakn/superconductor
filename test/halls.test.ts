// Halls: roots of features, archive, Coda and state; which is active is kept in halls.json.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { applyHall, loadLocalConfig } from "../src/main/core/config.ts";
import { activate, activeHall, addHall, allHalls, DEFAULT_HALL_ID, defaultHall, ensureHall, hallPaths, moveHall, readHalls, removeHall, renameHall, writeHalls } from "../src/main/core/halls.ts";
import type { HallsFile } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-halls-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const configDir = join(tmp, "config");
mkdirSync(configDir);
writeFileSync(
  join(configDir, "superconductor.local.json"),
  JSON.stringify({ featuresRoot: join(tmp, "home", "features"), archiveRoot: join(tmp, "home", "archive"), codaRoot: join(tmp, "home", "coda"), repos: [], lines: { work: { featuresRoot: join(tmp, "work-features") } } }),
);
const cfg = loadLocalConfig(configDir);
const data = join(tmp, "data");
const none: HallsFile = { halls: [], active: DEFAULT_HALL_ID };

test("the default hall's paths are today's config paths and state", () => {
  const p = hallPaths(defaultHall(cfg), cfg, data);
  assert.equal(p.featuresRoot, cfg.featuresRoot);
  assert.equal(p.archiveRoot, cfg.archiveRoot);
  assert.equal(p.codaRoot, cfg.codaRoot);
  assert.equal(p.linerNotesRoot, join(tmp, "home", "liner-notes"));
  assert.equal(p.stateFile, join(data, "state.json"));
  assert.equal(p.logsDir, join(data, "logs"));
  assert.equal(p.watchDir, join(data, "watch"));
  // The default hall changes nothing on the config.
  assert.equal(applyHall(cfg, p), cfg);
});

test("another hall's paths all derive from its root", () => {
  const { hall } = addHall(none, cfg, "Band", join(tmp, "band"), "b1");
  const p = hallPaths(hall, cfg, data);
  assert.deepEqual(p, {
    featuresRoot: join(tmp, "band", "features"),
    chatsRoot: join(tmp, "band", "features"),
    archiveRoot: join(tmp, "band", "archive"),
    codaRoot: join(tmp, "band", "coda"),
    linerNotesRoot: join(tmp, "band", "liner-notes"),
    stateFile: join(tmp, "band", ".hall", "state.json"),
    logsDir: join(tmp, "band", ".hall", "logs"),
    watchDir: join(tmp, "band", ".hall", "watch"),
    isDefault: false,
  });
  const c = applyHall(cfg, p);
  assert.equal(c.featuresRoot, p.featuresRoot);
  assert.equal(c.archiveRoot, p.archiveRoot);
  assert.equal(c.codaRoot, p.codaRoot);
  assert.equal(c.linerNotesRoot, p.linerNotesRoot);
  // Settings are shared; the lines' own folders are not carried into the hall.
  assert.equal(c.repos, cfg.repos);
  assert.equal(c.lines.work.featuresRoot, undefined);
  assert.equal(cfg.lines.work.featuresRoot, join(tmp, "work-features"));
  ensureHall(p);
  for (const d of ["features", "archive", "coda", "liner-notes", join(".hall", "logs"), join(".hall", "watch")]) assert.ok(existsSync(join(tmp, "band", d)), d);
});

test("addHall expands ~ and rejects relative, empty, duplicate and nested roots", () => {
  assert.equal(addHall(none, cfg, "Home", "~/halls-test-never-created").hall.root, join(homedir(), "halls-test-never-created"));
  assert.throws(() => addHall(none, cfg, "x", "relative/dir"), /absolute/);
  assert.throws(() => addHall(none, cfg, " ", join(tmp, "a")), /needs a name/);
  assert.throws(() => addHall(none, cfg, "x", " "), /needs a folder/);
  const { halls } = addHall(none, cfg, "Band", join(tmp, "band"), "b1");
  assert.throws(() => addHall(halls, cfg, "Again", join(tmp, "band")), /in that folder already/);
  assert.throws(() => addHall(halls, cfg, "Inside", join(tmp, "band", "sub")), /nested/);
  assert.throws(() => addHall(halls, cfg, "Around", tmp), /nested/);
  // Nor in or around the default hall's folders.
  assert.throws(() => addHall(none, cfg, "In", join(cfg.featuresRoot, "x")), /nested/);
  assert.throws(() => addHall(none, cfg, "Same", cfg.archiveRoot), /nested/);
  // A file is no folder.
  const file = join(tmp, "a-file");
  writeFileSync(file, "x");
  assert.throws(() => addHall(none, cfg, "File", join(file, "sub")), /is a file/);
  assert.ok(addHall(halls, cfg, "Beside", join(tmp, "band2")).hall.id);
});

test("rename and move change the entry only; the default and the active hall are protected", () => {
  const a = addHall(none, cfg, "Band", join(tmp, "band"), "b1");
  const b = addHall(a.halls, cfg, "Choir", join(tmp, "choir"), "c1");
  assert.equal(renameHall(b.halls, "c1", " Choir 2 ").halls[1].name, "Choir 2");
  assert.throws(() => renameHall(b.halls, DEFAULT_HALL_ID, "x"), /cannot be changed/);
  const moved = moveHall(b.halls, cfg, "c1", join(tmp, "choir-new"));
  assert.equal(moved.halls[1].root, join(tmp, "choir-new"));
  assert.throws(() => moveHall(b.halls, cfg, "c1", join(tmp, "band")), /in that folder already/);
  // Its own folder again is fine.
  assert.equal(moveHall(b.halls, cfg, "c1", join(tmp, "choir")).halls[1].root, join(tmp, "choir"));
  const inBand = activate(b.halls, "b1");
  assert.throws(() => moveHall(inBand, cfg, "b1", join(tmp, "elsewhere")), /switch to another/);
});

test("removeHall refuses the default and the active hall, and never touches files", () => {
  const { halls, hall } = addHall(none, cfg, "Band", join(tmp, "removable"), "r1");
  ensureHall(hallPaths(hall, cfg, data));
  writeFileSync(join(tmp, "removable", "features", "keep.txt"), "x");
  assert.throws(() => removeHall(halls, DEFAULT_HALL_ID), /cannot be removed/);
  assert.throws(() => removeHall(activate(halls, "r1"), "r1"), /switch to another/);
  assert.throws(() => removeHall(halls, "nope"), /gone/);
  const before = readdirSync(join(tmp, "removable"), { recursive: true });
  assert.deepEqual(removeHall(halls, "r1").halls, []);
  assert.deepEqual(readdirSync(join(tmp, "removable"), { recursive: true }), before);
  assert.ok(existsSync(join(tmp, "removable", "features", "keep.txt")));
});

test("halls.json roundtrips; a missing or corrupt file is the default hall", () => {
  const file = join(tmp, "halls.json");
  assert.deepEqual(readHalls(file), none);
  const { halls } = addHall(none, cfg, "Band", join(tmp, "band"), "b1");
  writeHalls(file, activate(halls, "b1"));
  const back = readHalls(file);
  assert.equal(back.active, "b1");
  assert.deepEqual(back.halls, halls.halls);
  assert.equal(activeHall(back, cfg).name, "Band");
  assert.deepEqual(allHalls(back, cfg).map((h) => h.id), [DEFAULT_HALL_ID, "b1"]);
  writeFileSync(file, "{ not json");
  assert.deepEqual(readHalls(file), none);
  // An active hall that is gone, and entries that are not halls, fall back too.
  writeFileSync(file, JSON.stringify({ halls: [{ id: "x", name: "Rel", root: "relative" }, null, { id: DEFAULT_HALL_ID, name: "d", root: tmp }], active: "x" }));
  assert.deepEqual(readHalls(file), none);
  assert.equal(activeHall(readHalls(file), cfg).id, DEFAULT_HALL_ID);
});
