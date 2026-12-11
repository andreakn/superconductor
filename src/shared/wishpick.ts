// Which repo the Add-a-wish dialog picks, and which orchestra it shows. A wish lives in exactly
// one repo, so the filter matches the repo's own orchestra (as wishRepos(line) does), not
// servesLine. `line`: undefined = all, "" = repos in no orchestra.

type Repo = { name: string; line?: string };

/** How "All" is remembered (undefined cannot be stored). */
export const ALL_LINES = "\u0000all";

/** A repo's orchestra ("" = none, or unknown). */
export const wishLineOf = (repos: readonly Repo[], name: string): string => repos.find((r) => r.name === name)?.line?.trim() ?? "";

/** The wish repos shown under `line`. */
export const wishChoices = (wish: readonly string[], repos: readonly Repo[], line?: string): string[] =>
  line === undefined ? [...wish] : wish.filter((w) => wishLineOf(repos, w) === line);

/** What the dialog opens on: the open feature's repo (`prefer`), else the last used, else the first;
 *  and the remembered filter if it shows that repo, else the repo's own orchestra (none: no orchestras). */
export function initialWishPick(
  wish: readonly string[],
  repos: readonly Repo[],
  remembered: { prefer?: readonly string[]; last?: string | null; lastLine?: string | null },
): { repo: string; line?: string } {
  const { prefer, last } = remembered;
  const repo = prefer?.find((p) => wish.includes(p)) ?? (last && wish.includes(last) ? last : wish[0]) ?? "";
  const lines = new Set(repos.map((r) => r.line?.trim()).filter(Boolean));
  if (!lines.size || !repo) return { repo };
  const { lastLine } = remembered;
  const kept = lastLine === ALL_LINES || lastLine == null ? undefined : lastLine;
  const valid = lastLine === ALL_LINES || (kept !== undefined && (kept === "" || lines.has(kept)));
  if (valid && wishChoices(wish, repos, kept).includes(repo)) return { repo, line: kept };
  return { repo, line: wishLineOf(repos, repo) };
}

/** The repo after the filter changed to `line`: the current one if still listed, else the last used, else the first. */
export function repickWish(wish: readonly string[], repos: readonly Repo[], line: string | undefined, current: string, last?: string | null): string {
  const shown = wishChoices(wish, repos, line);
  if (shown.includes(current)) return current;
  if (last && shown.includes(last)) return last;
  return shown[0] ?? "";
}

/** The repos listed before the orchestra filter: only those whose orchestra works its wishes
 *  unsupervised, unless `showAll` ("Show all repos"); in order. */
export const visibleWishRepos = (choices: readonly { name: string; unsupervised: boolean }[], showAll: boolean): string[] =>
  choices.filter((c) => showAll || c.unsupervised).map((c) => c.name);

/** The orchestras worth a button: those with a listed repo. */
export const wishLinesWith = (visible: readonly string[], repos: readonly Repo[], lines: readonly string[]): string[] =>
  lines.filter((l) => wishChoices(visible, repos, l).length > 0);

/** A wish written in one box (the New feature dialog's genie): its first line is the title, the rest its details. */
export function splitWish(text: string): { title: string; body: string } {
  const t = text.trim();
  const nl = t.indexOf("\n");
  return nl < 0 ? { title: t, body: "" } : { title: t.slice(0, nl).trim(), body: t.slice(nl + 1).trim() };
}

/** The OSes the Add-a-wish logo picker offers; each is the tag of the same name (labels sc:on:mac, sc:on:windows). */
export type WishOs = "mac" | "windows";
export const WISH_OSES: readonly WishOs[] = ["mac", "windows"];

/** The picks of the Add-a-wish "Handled by" row, one at most: an OS (the tag of the same name), or who works
 *  it: "me" (claimed for this instance at once), "not-me" (labelled sc:not-by:<this instance>). */
export type WishTarget = WishOs | "me" | "not-me";
export const WISH_TARGETS: readonly WishTarget[] = ["mac", "windows", "me", "not-me"];
/** Who a wish is for, as the form keeps it: "me" (this instance), "others" (not this one). */
export type WishBy = "me" | "others";

/** The pick shown active: the OS in `needs` (one only), else who it is for. */
export function activeTarget(needs: readonly string[], by: WishBy | undefined): WishTarget | undefined {
  const oses = WISH_OSES.filter((o) => needs.includes(o));
  if (oses.length === 1 && !by) return oses[0];
  if (!oses.length) return by === "me" ? "me" : by === "others" ? "not-me" : undefined;
  return undefined;
}

/** A pick clicked: it alone is active (the others cleared: OSes out of `needs`, `by` cleared); clicking the
 *  active one clears it. Other tags (linux, custom) stay as they are. */
export function pickTarget(needs: readonly string[], by: WishBy | undefined, target: WishTarget): { needs: string[]; by: WishBy | undefined } {
  const rest = needs.filter((t) => !WISH_OSES.includes(t as WishOs));
  if (activeTarget(needs, by) === target) return { needs: rest, by: undefined };
  if (target === "me") return { needs: rest, by: "me" };
  if (target === "not-me") return { needs: rest, by: "others" };
  return { needs: [...rest, target], by: undefined };
}

/** A logo clicked: the wish needs that OS only (a wish needs every tag it carries, so two OSes would suit no
 *  machine); clicking the picked one again clears it. Other tags (linux, custom) stay as they are. */
export function toggleOs(needs: readonly string[], os: WishOs): string[] {
  return pickTarget(needs, undefined, os).needs;
}
