// Which of the feature's changed files a piece of to-do text names, so the To
// do tab can link it to that repo's Changes tab. Pure: no React, no window.

/** A repo's changed files, as `useFeatureChanges` gives them (repo-relative paths). */
export type ChangedFiles = Record<string, { files: { path: string }[] } | undefined>;

export type FileRef = { repo: string; path: string };

/**
 * The changed file `text` names: an exact repo-relative path (optionally
 * `./`-prefixed, with `\` separators, or prefixed with `<repo>/`), else a
 * unique path suffix or bare file name. When several repos match equally, the
 * preferred repo (the to-do's own) wins; otherwise null, as for no match.
 */
export function findChangedFile(text: string, byRepo: ChangedFiles, preferRepo?: string): FileRef | null {
  let t = text.trim().replace(/\\/g, "/");
  while (t.startsWith("./")) t = t.slice(2);
  if (!t || t.endsWith("/") || /\s/.test(t)) return null;

  const all: FileRef[] = [];
  for (const [repo, changes] of Object.entries(byRepo)) for (const f of changes?.files ?? []) all.push({ repo, path: f.path });
  if (!all.length) return null;

  // "<repo>/<path>": only that repo, by its exact path.
  const slash = t.indexOf("/");
  if (slash > 0) {
    const repo = t.slice(0, slash);
    const rest = t.slice(slash + 1);
    if (repo in byRepo) {
      const hit = all.find((f) => f.repo === repo && f.path === rest);
      if (hit) return hit;
    }
  }

  const pick = (hits: FileRef[]): FileRef | null | undefined => {
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) {
      const own = hits.filter((f) => f.repo === preferRepo);
      return own.length === 1 ? own[0] : null;
    }
    return undefined;
  };
  const exact = pick(all.filter((f) => f.path === t));
  if (exact !== undefined) return exact;
  const suffix = pick(all.filter((f) => f.path.endsWith(`/${t}`)));
  return suffix ?? null;
}
