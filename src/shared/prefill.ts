// "Make music" from a Planning issue: how the dialog opens when it is started from a Jira issue.

/**
 * What the Make music dialog opens on. A Jira issue: `key` and `summary`, `line` the orchestra whose Jira it is in,
 * `concert` its concert group. Without a `key` it is plain text (a Todo item): `summary` is the description, no task.
 */
export type Prefill = { key?: string; summary: string; line?: string; concert?: string };

/**
 * The dialog's starting state for a prefill: the description "KEY Summary", the Jira task, and the issue's
 * orchestra and concert where they exist here (`lines`; `concertsOf(line)` the concerts of that orchestra's
 * Jira). An orchestra or concert that does not exist falls back to `base`'s line and no concert. Everything
 * else of `base` stays. No prefill: `base` as it is.
 */
export function prefillDraft<D extends { text: string; key: string; line: string }>(
  base: D,
  prefill: Prefill | null | undefined,
  lines: string[],
  concertsOf: (line: string) => string[],
): { draft: D; concert: string } {
  if (!prefill) return { draft: base, concert: "" };
  const line = prefill.line && lines.includes(prefill.line) ? prefill.line : base.line;
  const concert = prefill.concert && concertsOf(line).includes(prefill.concert) ? prefill.concert : "";
  const summary = prefill.summary.trim();
  if (!prefill.key) return { draft: { ...base, text: summary, line }, concert };
  return { draft: { ...base, text: summary ? `${prefill.key} ${summary}` : prefill.key, key: prefill.key, line }, concert };
}
