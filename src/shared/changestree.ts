// The Changes view's tree mode: the changed files under their folders.

export interface ChangesDir {
  /** What the row shows: one folder, or a compacted chain of them ("src/renderer/src"). */
  name: string;
  /** The full path of the (deepest) folder; "" for the root. */
  path: string;
  dirs: ChangesDir[];
  files: { name: string; path: string }[];
}

/**
 * Builds a folder tree from file paths: folders first, then files, each alphabetically.
 * A folder whose only content is one folder reads as one row (src/main/core), as in most editors.
 */
export function changesTree(paths: string[]): ChangesDir {
  const root: ChangesDir = { name: "", path: "", dirs: [], files: [] };
  for (const p of paths) {
    const parts = p.split("/");
    let dir = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const path = parts.slice(0, i + 1).join("/");
      let sub = dir.dirs.find((d) => d.path === path);
      if (!sub) dir.dirs.push((sub = { name: parts[i], path, dirs: [], files: [] }));
      dir = sub;
    }
    dir.files.push({ name: parts[parts.length - 1], path: p });
  }
  return finish(root);
}

function finish(d: ChangesDir): ChangesDir {
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const dirs = d.dirs.map((sub) => {
    let shown = sub;
    let name = sub.name;
    while (shown.files.length === 0 && shown.dirs.length === 1) {
      shown = shown.dirs[0];
      name += `/${shown.name}`;
    }
    return finish({ ...shown, name });
  });
  return { ...d, dirs: dirs.sort(byName), files: [...d.files].sort(byName) };
}
