// The sidebar's folder tree: pure functions over the saved layout, shared by
// the window and the tests.
import { FEATURE_STATUSES, type Feature, type FeatureStatus, type Sidebar } from "./types.ts";

export const ROOT = "root";
export type Key = string; // "f:<feature id>" | "d:<folder id>"
export type Drop = { key: Key; where: "before" | "after" | "inside" } | { key: typeof ROOT; where: "end" };

/**
 * The sidebar as saved, made to fit the features there are now: features
 * that ended are dropped, new ones are added at the end of the top level.
 */
export function normalize(sb: Sidebar, features: Feature[]): Sidebar {
  const live = new Set(features.map((f) => `f:${f.id}`));
  const folders = new Set(sb.folders.map((d) => `d:${d.id}`));
  const placed = new Set<Key>();
  const children: Record<string, Key[]> = {};
  for (const parent of [ROOT, ...sb.folders.map((d) => d.id)]) {
    children[parent] = (sb.children[parent] ?? []).filter((k) => (live.has(k) || folders.has(k)) && !placed.has(k) && placed.add(k));
  }
  // Folders and features nobody holds go to the top level.
  for (const k of [...folders, ...features.map((f) => `f:${f.id}`)]) if (!placed.has(k)) children[ROOT].push(k);
  // A status section's open/closed state lives here too, as "status:<status>".
  return { folders: sb.folders, children, collapsed: sb.collapsed.filter((id) => folders.has(`d:${id}`) || id.startsWith(STATUS_KEY)) };
}

/** The prefix of a status section's entry in `collapsed`. */
export const STATUS_KEY = "status:";
export const statusOf = (f: Feature): FeatureStatus => f.status ?? "active";

/** The status sections the tree shows, in order: Active always, the others when they hold a feature. */
export const sectionsShown = (features: Feature[]): FeatureStatus[] =>
  FEATURE_STATUSES.filter((s) => s === "active" || features.some((f) => statusOf(f) === s));

/**
 * The one folder tree as one status section shows it: each folder holds only
 * that status's features, so a feature keeps its folder path whatever its
 * status. Folders without such a feature are left out, except folders with
 * no features at all, which every section shows (so a new folder is seen).
 * `shown`: only these (a filter). The others still count as in their folder,
 * so a folder with nothing but those is left out, not shown as an empty one.
 */
export function byStatus(sb: Sidebar, features: Feature[], status: FeatureStatus, shown: (f: Feature) => boolean = () => true): Sidebar {
  const statuses = new Map(features.map((f) => [f.id, shown(f) ? statusOf(f) : "hidden"]));
  const children: Record<string, Key[]> = {};
  /** Lists `parent`'s shown children; tells whether it holds a feature of this status, and any feature. */
  const walk = (parent: string): { mine: boolean; any: boolean } => {
    let mine = false;
    let any = false;
    const list: Key[] = [];
    for (const k of sb.children[parent] ?? []) {
      if (k.startsWith("f:")) {
        const s = statuses.get(k.slice(2));
        if (!s) continue;
        any = true;
        if (s !== status) continue;
        mine = true;
        list.push(k);
      } else {
        const r = walk(k.slice(2));
        any ||= r.any;
        mine ||= r.mine;
        if (r.mine || !r.any) list.push(k);
      }
    }
    children[parent] = list;
    return { mine, any };
  };
  walk(ROOT);
  return { ...sb, children };
}

/** Every feature in the order the tree shows them, section by section (for next/previous feature). */
export function featureOrder(sb: Sidebar, features: Feature[]): string[] {
  const out: string[] = [];
  for (const status of sectionsShown(features)) {
    const view = byStatus(sb, features, status);
    const walk = (parent: string) => {
      for (const k of view.children[parent] ?? []) k.startsWith("f:") ? out.push(k.slice(2)) : walk(k.slice(2));
    };
    walk(ROOT);
  }
  return out;
}

export const parentOf = (sb: Sidebar, key: Key) => Object.keys(sb.children).find((p) => sb.children[p].includes(key));

/** Whether folder `id` is `ancestor` or inside it. */
function within(sb: Sidebar, id: string, ancestor: string): boolean {
  for (let p: string | undefined = id; p && p !== ROOT; p = parentOf(sb, `d:${p}`)) if (p === ancestor) return true;
  return false;
}

/** `key` moved to where it was dropped; unchanged if that would put a folder inside itself. */
export function move(sb: Sidebar, key: Key, drop: Drop): Sidebar {
  if (drop.key === key) return sb;
  const target = drop.where === "end" ? ROOT : drop.where === "inside" ? drop.key.slice(2) : (parentOf(sb, drop.key) ?? ROOT);
  if (key.startsWith("d:") && target !== ROOT && within(sb, target, key.slice(2))) return sb;
  const children = Object.fromEntries(Object.entries(sb.children).map(([p, ks]) => [p, ks.filter((k) => k !== key)]));
  const list = (children[target] ??= []);
  if (drop.where === "before" || drop.where === "after") {
    const i = list.indexOf(drop.key);
    list.splice(drop.where === "before" ? i : i + 1, 0, key);
  } else list.push(key);
  // Dropping into a closed folder opens it, so you see where it went.
  const collapsed = drop.where === "inside" ? sb.collapsed.filter((id) => id !== target) : sb.collapsed;
  return { ...sb, children, collapsed };
}


/** The layout with feature `featureId` at the end of folder `folderId`, opened; unchanged when that folder is gone. */
export function placeInFolder(sb: Sidebar, featureId: string, folderId: string): Sidebar {
  if (!sb.folders.some((d) => d.id === folderId)) return sb;
  return move(sb, `f:${featureId}`, { key: `d:${folderId}`, where: "inside" });
}

/** The sum of `per` over the features in folder `folder` (and its subfolders) of a view, such as one from `byStatus`. */
export function sumIn(view: Sidebar, folder: string, per: (featureId: string) => number): number {
  return (view.children[folder] ?? []).reduce((n, k) => n + (k.startsWith("f:") ? per(k.slice(2)) : sumIn(view, k.slice(2), per)), 0);
}

/** How many features in folder `folder` (and its subfolders) of a view match `pred`. */
export const countIn = (view: Sidebar, folder: string, pred: (featureId: string) => boolean): number => sumIn(view, folder, (id) => (pred(id) ? 1 : 0));
