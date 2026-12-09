// A symphony's movements (a feature's waves) are numbered as movements are:
// I, II, III… "II. Migrate the data" with a title, "Movement II" without.

export function roman(n: number): string {
  const table: [number, string][] = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
    [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  let out = "";
  let rest = Math.max(1, Math.floor(n));
  for (const [value, numeral] of table) {
    while (rest >= value) {
      out += numeral;
      rest -= value;
    }
  }
  return out;
}

/** "II. Migrate the data", or "Movement II" when it has no title. */
export const movementName = (n: number, goal?: string) => (goal?.trim() ? `${roman(n)}. ${goal.trim()}` : `Movement ${roman(n)}`);

/**
 * Each repo's releases are followed in one movement only: the last one it
 * matters to. Repos carry over from movement to movement, so a repo an
 * earlier movement merged drops out of that movement once a later one has it
 * too: a later earlier movement that merged it (superseded ones do not
 * count), or the current movement with a PR that is not closed. Per earlier
 * movement (superseded ones are left out), the releases it still follows.
 */
export function lastMovementReleases<P extends { superseded?: boolean; releases?: { repo: string }[] }>(
  platforms: P[],
  current: { name: string; pr?: { state: string } | null }[],
): { platform: P; releases: NonNullable<P["releases"]> }[] {
  const live = platforms.filter((p) => !p.superseded);
  const now = new Set(current.filter((r) => r.pr && r.pr.state !== "CLOSED").map((r) => r.name));
  return live.map((p, i) => {
    const later = new Set([...now, ...live.slice(i + 1).flatMap((q) => (q.releases ?? []).map((r) => r.repo))]);
    return { platform: p, releases: (p.releases ?? []).filter((r) => !later.has(r.repo)) as NonNullable<P["releases"]> };
  });
}
