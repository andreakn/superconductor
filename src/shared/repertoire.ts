// The repertoire's repo filter: several repos can be chosen at once.

/** A feature matches when no repo is chosen or it included every chosen repo. */
export function hasAllRepos(itemRepos: string[], filter: string[]): boolean {
  return filter.every((r) => itemRepos.includes(r));
}

/**
 * A dropped repo matches when no repo is chosen or it is one of the chosen repos.
 * Any-of, not all-of: a dropped-repo row has exactly one repo, so all-of could never
 * match once two repos are chosen.
 */
export function orphanMatchesRepos(repo: string, filter: string[]): boolean {
  return filter.length === 0 || filter.includes(repo);
}
