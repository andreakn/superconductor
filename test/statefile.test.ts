// A corrupt state file at start: the main-process dialog (core/statefile.ts), with a fake Electron.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { recoverCorrupt, type RecoverUi } from "../src/main/core/statefile.ts";
import { backupPath, StateCorruptError, Store } from "../src/main/core/store.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-statefile-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

/** A corrupt state.json (and, if asked, a good .bak-1 beside it), and the error loading it gave. */
function setup(withBackup: boolean) {
  const dir = mkdtempSync(join(tmp, "case-"));
  const file = join(dir, "state.json");
  writeFileSync(file, "{ garbage");
  if (withBackup) writeFileSync(backupPath(file, 1), JSON.stringify({ features: [{ id: "f1", name: "One", folder: "/f", createdAt: "2026-01-01T00:00:00Z", archived: false, port: 1, repos: [] }] }));
  let err: StateCorruptError | undefined;
  try {
    new Store(file);
  } catch (e) {
    err = e as StateCorruptError;
  }
  assert.ok(err instanceof StateCorruptError);
  return { dir, file, err };
}

/** A fake Electron answering the dialog with the buttons named, in turn. */
function fakeUi(answers: string[]) {
  const calls: string[] = [];
  const shown: { message: string; detail: string; buttons: string[] }[] = [];
  const ui: RecoverUi = {
    showMessageBox: async (o) => {
      shown.push(o);
      const label = answers.shift()!;
      const i = o.buttons.indexOf(label);
      assert.notEqual(i, -1, `no "${label}" button among ${o.buttons.join(", ")}`);
      return { response: i };
    },
    relaunch: () => calls.push("relaunch"),
    exit: (code) => calls.push(`exit ${code}`),
    showItemInFolder: (p) => calls.push(`show ${p}`),
  };
  return { ui, calls, shown };
}

test("the dialog names the file, the error and the latest backup; Restore restores it and relaunches", async () => {
  const { dir, file, err } = setup(true);
  const f = fakeUi(["Restore latest backup"]);
  assert.equal(await recoverCorrupt([err], f.ui), "restored");
  assert.ok(f.shown[0].detail.includes(file));
  assert.ok(f.shown[0].detail.includes(err.reason));
  assert.ok(f.shown[0].detail.includes(backupPath(file, 1)));
  assert.deepEqual(f.calls, ["relaunch", "exit 0"]);
  assert.deepEqual(
    new Store(file).get().features.map((x) => x.id),
    ["f1"],
  );
  const kept = readdirSync(dir).find((x) => x.startsWith("state.json.corrupt-"));
  assert.ok(kept);
  assert.equal(readFileSync(join(dir, kept), "utf8"), "{ garbage");
});

test("Quit exits and writes nothing", async () => {
  const { dir, file, err } = setup(true);
  const before = readdirSync(dir).sort();
  const f = fakeUi(["Quit"]);
  assert.equal(await recoverCorrupt([err], f.ui), "quit");
  assert.deepEqual(f.calls, ["exit 0"]);
  assert.equal(readFileSync(file, "utf8"), "{ garbage");
  assert.deepEqual(readdirSync(dir).sort(), before);
});

test("Show in folder shows the file and asks again", async () => {
  const { file, err } = setup(true);
  const f = fakeUi(["Show in folder", "Quit"]);
  await recoverCorrupt([err], f.ui);
  assert.deepEqual(f.calls, [`show ${file}`, "exit 0"]);
  assert.equal(f.shown.length, 2);
});

test("without a good backup there is no Restore button", async () => {
  const { err } = setup(false);
  const f = fakeUi(["Quit"]);
  await recoverCorrupt([err], f.ui);
  assert.deepEqual(f.shown[0].buttons, ["Show in folder", "Quit"]);
  assert.ok(f.shown[0].detail.includes("No good backup"));
});

test("while running (a hall added), Cancel exits nothing and Restore does not relaunch", async () => {
  const a = setup(true);
  const f = fakeUi(["Cancel"]);
  assert.equal(await recoverCorrupt([a.err], f.ui, { atStart: false }), "cancelled");
  assert.deepEqual(f.calls, []);
  const g = fakeUi(["Restore latest backup"]);
  assert.equal(await recoverCorrupt([a.err], g.ui, { atStart: false }), "restored");
  assert.deepEqual(g.calls, []);
  assert.deepEqual(
    new Store(a.file).get().features.map((x) => x.id),
    ["f1"],
  );
});
