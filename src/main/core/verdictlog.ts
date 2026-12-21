// The verdict log and the shadow trial (decision in docs/DECISIONS.md, "Shadow mode when widening maxMergeRisk").
//
// Every wish that ends (merged by itself or by you, its PR or issue closed, let go, or "Would not merge") appends one
// line to <data>/verdicts.jsonl: its verifier's last verdict and risk, what was decided, and the PR's fate. From it
// the Unsupervised view shows how often you agreed where the setting would have merged.
//
// Raising an orchestra's "Merges up to" starts a shadow trial (MergeShadow, kept in the app's state): until
// shadowMerges verdicts at the new level were agreed with in a row, each waits for you as "Would have merged".
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { type MergeShadow, type Risk, RISKS, type VerdictRecord, type VerdictStats } from "../../shared/types.ts";

/** Appends one record (one JSON line); the file and its folder are made if missing. */
export async function appendVerdict(file: string, rec: VerdictRecord): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await appendFile(file, `${JSON.stringify(rec)}\n`, "utf8");
}

/** Every record in the file (none if there is no file); a line that is not a record (cut off by a crash) is skipped. */
export async function readVerdicts(file: string): Promise<VerdictRecord[]> {
  const text = await readFile(file, "utf8").catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return "";
    throw e;
  });
  const out: VerdictRecord[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as VerdictRecord;
      if (r && typeof r === "object" && typeof r.line === "string" && typeof r.decision === "string") out.push(r);
    } catch {
      // a half-written line
    }
  }
  return out;
}

/**
 * An orchestra's records summed up: how many, how many a person decided where the setting would have merged
 * (`decided`), and how many of those they agreed with (merged it, or marked it OK). With its shadow trial, its progress.
 */
export function verdictStats(records: VerdictRecord[], line: string, shadow?: MergeShadow, needed = 3): VerdictStats {
  const mine = records.filter((r) => r.line === line);
  const decided = mine.filter((r) => typeof r.agreed === "boolean");
  const agreed = decided.filter((r) => r.agreed).length;
  return {
    total: mine.length,
    decided: decided.length,
    agreed,
    ...(decided.length ? { rate: agreed / decided.length } : {}),
    ...(shadow ? { shadow: { agreed: shadow.agreed, needed, from: shadow.from, to: shadow.to } } : {}),
  };
}

const rank = (r: Risk) => RISKS.indexOf(r);

/**
 * The shadow trial after an orchestra's "Merges up to" was saved as `next` (it was `prev`): raised, a trial from
 * the lower level (the trial's own, if one runs) to the new one, its count from 0; lowered to or below where the
 * trial started, none; otherwise the trial as it was (ending at the new level). `needed` 0: no trials.
 */
export function nextShadow(shadow: MergeShadow | undefined, prev: Risk, next: Risk, needed: number, now: string): MergeShadow | undefined {
  if (needed <= 0) return undefined;
  const from = shadow && rank(shadow.from) < rank(prev) ? shadow.from : prev;
  if (rank(next) <= rank(from)) return undefined;
  if (rank(next) > rank(prev)) return { from, to: next, since: now, agreed: 0 };
  return shadow ? { ...shadow, to: next } : undefined;
}
