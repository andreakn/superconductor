// The parts of the window loaded apart (chunks.ts): loaded once and shared with the preload, preloaded all at idle,
// and a failed load is tried again later and recognised, so the window offers a reload.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createChunks, isChunkLoadError, preloadWhenIdle } from "../src/renderer/src/chunks.ts";

test("a chunk is imported once: the preload and the screen share the load", async () => {
  const c = createChunks();
  let imports = 0;
  const screen = c.chunk(async () => (imports++, { Screen: "configure" }));
  assert.equal(screen.state(), "idle");
  const a = screen.load();
  assert.equal(screen.state(), "loading");
  assert.equal(await screen.preload(), true);
  assert.equal(await a, await screen.load());
  assert.equal(imports, 1);
  assert.equal(screen.state(), "loaded");
});

test("a failed load is not kept: the next load imports again", async () => {
  const c = createChunks();
  let there = false;
  let imports = 0;
  const xterm = c.chunk(async () => {
    imports++;
    if (!there) throw new TypeError("Failed to fetch dynamically imported module: file:///app/out/renderer/assets/XtermView-abc.js");
    return { XtermView: "x" };
  });
  await assert.rejects(xterm.load(), (e) => isChunkLoadError(e));
  assert.equal(xterm.state(), "failed");
  assert.equal(await xterm.preload(), false);
  there = true;
  assert.deepEqual(await xterm.load(), { XtermView: "x" });
  assert.equal(xterm.state(), "loaded");
  assert.equal(imports, 3);
});

test("preloadAll loads each chunk not loaded yet, and counts the failures", async () => {
  const c = createChunks();
  const seen: string[] = [];
  const ok = (name: string) => c.chunk(async () => (seen.push(name), name));
  const a = ok("a");
  ok("b");
  c.chunk(async () => {
    seen.push("broken");
    throw new Error("Failed to fetch dynamically imported module: x.js");
  });
  await a.load();
  assert.deepEqual(await c.preloadAll(), { loaded: 1, failed: 1 });
  assert.deepEqual(seen, ["a", "b", "broken"], "a was loaded already: not imported again");
  assert.deepEqual(c.list().map((x) => x.state()), ["loaded", "loaded", "failed"]);
});

test("preloadWhenIdle waits for the idle callback it is given", () => {
  let scheduled: (() => void) | null = null;
  preloadWhenIdle((run) => void (scheduled = run));
  assert.equal(typeof scheduled, "function");
});

test("chunk load errors are told apart from other errors", () => {
  assert.ok(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: file:///x/Configure-1.js")));
  assert.ok(isChunkLoadError(new Error("Unable to preload CSS for /assets/XtermView-1.css")));
  assert.ok(isChunkLoadError(new TypeError("Importing a module script failed.")));
  assert.ok(isChunkLoadError(Object.assign(new Error("x"), { name: "ChunkLoadError" })));
  assert.ok(!isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'repos')")));
  assert.ok(!isChunkLoadError("nope"));
});
