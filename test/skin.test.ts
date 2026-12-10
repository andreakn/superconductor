// The opt-in psychedelic skin: the choice persists in localStorage and sets data-skin on <html>.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

const store = new Map<string, string>();
const root = { dataset: {} as Record<string, string | undefined> };
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  document: { documentElement: root },
});
const { applyPsychedelic, psychedelicOn } = await import("../src/renderer/src/prefs.ts");

beforeEach(() => {
  store.clear();
  root.dataset = {};
});

test("off by default", () => {
  assert.equal(psychedelicOn(), false);
});

test("on: persisted and applied; off: both cleared", () => {
  applyPsychedelic(true);
  assert.equal(psychedelicOn(), true);
  assert.equal(root.dataset.skin, "psychedelic");
  applyPsychedelic(false);
  assert.equal(psychedelicOn(), false);
  assert.equal(root.dataset.skin, undefined);
});
