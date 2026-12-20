// Every hall at once: one Store per hall (its own state.json), seen by the rest of the app as one State.
// Features, chats, comments and visits are each hall's own: an update is split back by the hall each
// feature belongs to, and only the halls whose part changed are written. The sidebar is the shown
// hall's. Everything else the state keeps (wish runs, release news, planning, reviewers, Slack, Spotify)
// is machine-wide and lives in the Home hall's state. A new feature goes to the hall it names
// (`Feature.hall`), else to the shown one; `move` takes a feature to another hall.
import type { Hall, State } from "../../shared/types.ts";
import { DEFAULT_HALL_ID, type HallPaths } from "./halls.ts";
import { type Archived, Store } from "./store.ts";

/** What the app's state is read and changed through: a Store, or every hall's at once (`archived`: the history moved out of it, state-archive.json). */
export type StateStore = Pick<Store, "get" | "update" | "subscribe"> & Partial<Pick<Store, "archived">>;

type Live = { hall: Hall; paths: HallPaths; store: Store };

/** The parts of the state each hall keeps for itself. */
const OWN = ["features", "chats", "comments", "visits", "sidebar"] as const;

const sameList = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export class HallStores implements StateStore {
  private halls = new Map<string, Live>();
  private shown: string;
  private state!: State;
  /** Which hall each feature (and so its chats, comments and visit) is in. */
  private featureHall = new Map<string, string>();
  private listeners = new Set<(s: State) => void>();

  /** `halls`: every hall (the default one among them), each with its folders. */
  constructor(halls: { hall: Hall; paths: HallPaths }[], shown: string, open: (file: string) => Store = (f) => new Store(f)) {
    this.open = open;
    for (const h of halls) this.halls.set(h.hall.id, { ...h, store: open(h.paths.stateFile) });
    if (!this.halls.has(DEFAULT_HALL_ID)) throw new Error("The Home hall is missing.");
    this.shown = this.halls.has(shown) ? shown : DEFAULT_HALL_ID;
    this.merge();
  }
  private open: (file: string) => Store;

  /** The halls' state as one: features, chats, comments and visits of every hall; the shown hall's sidebar; the Home hall's machine-wide rest. */
  private merge(): void {
    const home = this.halls.get(DEFAULT_HALL_ID)!.store.get();
    const { features: _f, chats: _c, comments: _m, visits: _v, sidebar: _s, ...shared } = home;
    const out: State = { ...shared, features: [], chats: [], comments: [], visits: [], sidebar: this.halls.get(this.shown)!.store.get().sidebar };
    this.featureHall.clear();
    for (const [id, h] of this.halls) {
      const s = h.store.get();
      for (const f of s.features) this.featureHall.set(f.id, id);
      // Visits outlive their features: they too are the hall's.
      for (const v of s.visits) if (!this.featureHall.has(v.featureId)) this.featureHall.set(v.featureId, id);
      out.features.push(...s.features);
      out.chats.push(...s.chats);
      out.comments.push(...s.comments);
      out.visits.push(...s.visits);
    }
    this.state = out;
  }

  get(): State {
    return this.state;
  }

  update(fn: (s: State) => State): State {
    const next = fn(this.state);
    const byFeature = new Map<string, string>();
    for (const f of next.features) byFeature.set(f.id, this.featureHall.get(f.id) ?? (f.hall && this.halls.has(f.hall) ? f.hall : this.shown));
    const hallOf = (featureId: string) => byFeature.get(featureId) ?? this.featureHall.get(featureId) ?? this.shown;
    const { features: _f, chats: _c, comments: _m, visits: _v, sidebar: _s, ...shared } = next;
    for (const [id, h] of this.halls) {
      const was = h.store.get();
      const part = {
        features: next.features.filter((f) => byFeature.get(f.id) === id),
        chats: next.chats.filter((c) => hallOf(c.featureId) === id),
        comments: next.comments.filter((c) => hallOf(c.featureId) === id),
        visits: next.visits.filter((v) => hallOf(v.featureId) === id),
        sidebar: id === this.shown ? next.sidebar : was.sidebar,
      };
      const home = id === DEFAULT_HALL_ID;
      const sharedChanged = home && !sameShared(was, shared);
      const changed = sharedChanged || part.sidebar !== was.sidebar || !sameList(part.features, was.features) || !sameList(part.chats, was.chats) || !sameList(part.comments, was.comments) || !sameList(part.visits, was.visits);
      if (!changed) continue;
      // The Home hall keeps the machine-wide rest; another hall's own leftovers (from before halls ran together) stay as they were.
      h.store.update((s) => (home ? { ...shared, ...part } : { ...s, ...part }));
    }
    for (const [fid, hall] of byFeature) this.featureHall.set(fid, hall);
    this.state = next;
    for (const l of this.listeners) l(this.state);
    return this.state;
  }

  subscribe(listener: (s: State) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * The history moved out of the halls' state files (each hall's state-archive.json): every hall's visits, or
   * only `hall`'s; the wish runs are the Home hall's (they are machine-wide).
   */
  archived(hall?: string): Archived {
    const visits = [...this.halls]
      .filter(([id]) => hall === undefined || id === hall)
      .flatMap(([, h]) => h.store.archived().visits);
    return { wishRuns: this.halls.get(DEFAULT_HALL_ID)!.store.archived().wishRuns, visits };
  }

  /** The hall the window shows (new features go there unless they name another). */
  get active(): string {
    return this.shown;
  }

  /** Shows another hall: its sidebar becomes the state's. Nothing stops anywhere. */
  show(id: string): void {
    if (!this.halls.has(id)) throw new Error("No such hall.");
    if (id === this.shown) return;
    this.shown = id;
    this.state = { ...this.state, sidebar: this.halls.get(id)!.store.get().sidebar };
    for (const l of this.listeners) l(this.state);
  }

  /** The halls' ids, the default first. */
  ids(): string[] {
    return [...this.halls.keys()];
  }

  has(id: string): boolean {
    return this.halls.has(id);
  }

  /** A hall's folders. */
  paths(id: string): HallPaths {
    const h = this.halls.get(id) ?? this.halls.get(DEFAULT_HALL_ID)!;
    return h.paths;
  }

  /** The hall a feature is in (the shown one for a feature it does not know). */
  hallOf(featureId: string): string {
    return this.featureHall.get(featureId) ?? this.shown;
  }

  /** The hall a chat is in, by its feature. */
  hallOfChat(chatId: string): string {
    const c = this.state.chats.find((x) => x.id === chatId);
    return c ? this.hallOf(c.featureId) : this.shown;
  }

  /** One hall's part of the state (`sidebar` its own). */
  of(id: string): State {
    const keep = (featureId: string) => this.hallOf(featureId) === id;
    return {
      ...this.state,
      features: this.state.features.filter((f) => keep(f.id)),
      chats: this.state.chats.filter((c) => keep(c.featureId)),
      comments: this.state.comments.filter((c) => keep(c.featureId)),
      visits: this.state.visits.filter((v) => keep(v.featureId)),
      sidebar: (this.halls.get(id) ?? this.halls.get(this.shown)!).store.get().sidebar,
    };
  }

  /** A hall added (or pointed at another folder): its state is read from its folder. */
  put(hall: Hall, paths: HallPaths): void {
    const had = this.halls.get(hall.id);
    this.halls.set(hall.id, { hall, paths, store: had && had.paths.stateFile === paths.stateFile ? had.store : this.open(paths.stateFile) });
    this.merge();
    for (const l of this.listeners) l(this.state);
  }

  /** A hall renamed: only its name changes. */
  rename(hall: Hall): void {
    const had = this.halls.get(hall.id);
    if (had) had.hall = hall;
  }

  /**
   * A feature moves to another hall, its chats, comments and visits with it: written into that hall's state
   * file and out of the one it was in, `Feature.hall` following. Its folder and files are the caller's to
   * move (Features.moveToHall). Throws for an unknown hall or feature.
   */
  move(featureId: string, hall: string): void {
    if (!this.halls.has(hall)) throw new Error("No such hall.");
    if (!this.state.features.some((f) => f.id === featureId)) throw new Error("Unknown feature.");
    if (this.featureHall.get(featureId) === hall) return;
    // update() splits by featureHall: the feature, and everything keyed by it, leaves the old hall's part and joins the new one's.
    this.featureHall.set(featureId, hall);
    this.update((s) => ({ ...s, features: s.features.map((f) => (f.id === featureId ? { ...f, hall } : f)) }));
  }

  /** A hall forgotten: its features leave the state (its folder and state file stay as they are). */
  drop(id: string): void {
    if (id === DEFAULT_HALL_ID || id === this.shown) throw new Error("The Home hall and the hall on screen cannot be dropped.");
    if (!this.halls.delete(id)) return;
    this.merge();
    for (const l of this.listeners) l(this.state);
  }
}

/** The machine-wide rest of the state, unchanged (by reference, key by key). */
function sameShared(was: State, shared: Omit<State, (typeof OWN)[number]>): boolean {
  const { features: _f, chats: _c, comments: _m, visits: _v, sidebar: _s, ...before } = was;
  const keys = new Set([...Object.keys(before), ...Object.keys(shared)]);
  for (const k of keys) if ((before as Record<string, unknown>)[k] !== (shared as Record<string, unknown>)[k]) return false;
  return true;
}
