// The parts of the window loaded apart (React.lazy: the screens off the first paint, xterm). Each is a chunk file
// named by its content's hash: a build while the window runs (the updater before its restart, `npm run build` in
// the clone) replaces those files, and a chunk not loaded by then can no longer be. So every chunk is loaded once
// the window is idle after its first paint (preloadWhenIdle), and a chunk that fails to load says to reload.
import { type ComponentType, lazy } from "react";

export type ChunkState = "idle" | "loading" | "loaded" | "failed";

/** A module loaded once: the screen that shows it and the preload share the same load. */
export type Chunk<M> = { load(): Promise<M>; preload(): Promise<boolean>; state(): ChunkState };

export function createChunks() {
  const all: Chunk<unknown>[] = [];
  function chunk<M>(importer: () => Promise<M>): Chunk<M> {
    let loading: Promise<M> | null = null;
    let state: ChunkState = "idle";
    const load = () => {
      loading ??= importer().then(
        (m) => {
          state = "loaded";
          return m;
        },
        (e: unknown) => {
          // Not kept: a later load (once the files are back) tries again.
          state = "failed";
          loading = null;
          throw e;
        },
      );
      if (state !== "loaded") state = "loading";
      return loading;
    };
    const c: Chunk<M> = { load, preload: () => load().then(() => true, () => false), state: () => state };
    all.push(c as Chunk<unknown>);
    return c;
  }
  /** Loads every chunk not loaded yet, one after another (they are local files). */
  async function preloadAll(): Promise<{ loaded: number; failed: number }> {
    let loaded = 0;
    let failed = 0;
    for (const c of all) {
      if (c.state() === "loaded") continue;
      if (await c.preload()) loaded++;
      else failed++;
    }
    return { loaded, failed };
  }
  return { chunk, preloadAll, list: (): readonly Chunk<unknown>[] => all };
}

/** The window's chunks. */
export const chunks = createChunks();

/** A component of a chunk, for React.lazy. */
export function lazyFrom<M, P extends object>(c: Chunk<M>, pick: (m: M) => ComponentType<P>) {
  return lazy(() => c.load().then((m) => ({ default: pick(m) })));
}

/** An error from loading a chunk (its file gone or changed), as Chromium and Vite word it. */
export function isChunkLoadError(e: unknown): boolean {
  const message = e instanceof Error ? e.message : String(e);
  return (
    (e instanceof Error && e.name === "ChunkLoadError") ||
    /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(message)
  );
}

/** Loads every chunk once the window is idle after its first paint (within a few seconds at most). */
export function preloadWhenIdle(
  idle: (run: () => void) => void = (run) => (typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 3000 }) : setTimeout(run, 1000)),
): void {
  idle(() => void chunks.preloadAll());
}
