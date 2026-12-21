// The verifier's rubric and risk (decision 337): what each criterion got, whether the work may be called
// approved, and whether its risk lets it be merged without a person. Pure: the supervisor decides with it, the
// issue comments, the wish card and the phone page show it.
import { RISKS, RUBRIC_CRITERIA, type Risk, type Rubric, type RubricCriterion, type RubricEntry, type RubricGrade, type WishVerdict } from "./types.ts";

type Verification = Extract<WishVerdict, { kind: "verification" }>;

/** What each criterion is called, and what the verifier is asked about it. */
export const RUBRIC_TEXT: Record<RubricCriterion, { label: string; ask: string }> = {
  requirements: { label: "Meets requirements", ask: "does it do what was asked (the wish or the brief, and the plan), all of it, and nothing contrary" },
  builds: { label: "Builds", ask: "the build (and type check, lint) you ran yourself passes" },
  tests: { label: "Tests pass", ask: "the tests you ran yourself pass" },
  coverage: { label: "Test coverage of the change", ask: "the changed behaviour is covered by tests (n/a if nothing testable changed)" },
  testQuality: { label: "Test quality", ask: "the tests check behaviour and would fail without the change; no empty or tautological asserts" },
  codeQuality: { label: "Code quality", ask: "readable, fits the codebase's conventions, no needless complexity or duplication" },
  scope: { label: "Scope", ask: "only what the wish needs: nothing unrelated changed, no leftovers or debug code" },
  recorded: { label: "Recorded", ask: "where the repo keeps a record of its changes (a decisions log, a changelog, docs or a site that describe the changed behaviour; its CLAUDE.md or AGENTS.md says which), this change is written into it in the same PR; n/a when the repo keeps none, or nothing it describes changed" },
};

/** A failed one of these makes the work not approved, whatever the verifier ticked. `recorded` is here so a missing decisions entry is written in a fix round, not after the merge. */
export const BLOCKING: RubricCriterion[] = ["requirements", "builds", "tests", "recorded"];

const GRADES: RubricGrade[] = ["pass", "fail", "n/a"];
export const isRisk = (x: unknown): x is Risk => typeof x === "string" && (RISKS as readonly string[]).includes(x);

/** The higher of two risks (an unknown or missing one is high): a delta's verdict never lowers what the whole was graded. */
export const maxRisk = (a: Risk | undefined, b: Risk | undefined): Risk => RISKS[Math.max(RISKS.indexOf(isRisk(a) ? a : "high"), RISKS.indexOf(isRisk(b) ? b : "high"))];

/** Whether `risk` is no higher than `max`. An unknown risk (none given) is never within. */
export const riskWithin = (risk: Risk | undefined, max: Risk | undefined): boolean => isRisk(risk) && RISKS.indexOf(risk) <= RISKS.indexOf(isRisk(max) ? max : "low");

/** The highest risk a wish is merged at without the user: the orchestra's `max` (default low), or the risk the user marked it OK at, if higher. */
export const allowedRisk = (max: Risk | undefined, accepted: Risk | undefined): Risk => {
  const base = isRisk(max) ? max : "low";
  return isRisk(accepted) && RISKS.indexOf(accepted) > RISKS.indexOf(base) ? accepted : base;
};

/**
 * Whether a verifier's fix cites what it rests on: it starts with a rubric criterion's label in brackets
 * ("[Tests pass] …", any case) or a done-means item of the wish or plan ("[Done: <the item>] …"), and says what to fix after it.
 */
export function fixCites(fix: string): boolean {
  const m = /^\s*\[([^\]]+)\]\s*\S/.exec(fix);
  if (!m) return false;
  const cited = m[1].trim().toLowerCase();
  if (/^done\s*:\s*\S/.test(cited)) return true;
  return RUBRIC_CRITERIA.some((c) => RUBRIC_TEXT[c].label.toLowerCase() === cited);
}

/** The criteria that failed, as "Builds: note" lines. */
export function failedCriteria(rubric: Rubric | undefined): string[] {
  if (!rubric) return [];
  return RUBRIC_CRITERIA.filter((c) => rubric[c]?.grade === "fail").map((c) => `${RUBRIC_TEXT[c].label}: ${rubric[c].note || "failed"}`);
}

/**
 * The verdict as it counts: a failed requirements, builds or tests criterion overrides `approved`, and the
 * failures join the fixes; a risk that is missing or unknown is **high** (fail closed). `changed` says what
 * was overridden, for the answer to the verifier.
 */
export function enforceRubric(v: Verification): { verdict: Verification; changed?: string } {
  const rubric = v.rubric && RUBRIC_CRITERIA.every((c) => v.rubric![c] && GRADES.includes(v.rubric![c].grade)) ? v.rubric : undefined;
  const failed = rubric ? BLOCKING.filter((c) => rubric[c].grade === "fail") : [];
  const blocked = failed.map((c) => `${RUBRIC_TEXT[c].label}: ${rubric![c].note || "failed"}`);
  const risk: Risk = isRisk(v.risk) ? v.risk : "high";
  const notes: string[] = [];
  if (!isRisk(v.risk)) notes.push("no risk was given: counted as high");
  if (!rubric) notes.push("no complete rubric was given");
  let verdict: Verification = { ...v, risk, ...(rubric ? { rubric } : { rubric: undefined }) };
  if (v.approved && blocked.length) {
    verdict = { ...verdict, approved: false, fixes: [...(v.fixes ?? []), ...failed.map((c) => `[${RUBRIC_TEXT[c].label}] Failed in your own rubric: ${rubric![c].note || "failed"}`)] };
    notes.push(`approved overridden: ${blocked.join("; ")}`);
  }
  return { verdict, ...(notes.length ? { changed: notes.join("; ") } : {}) };
}

/** One criterion's entry. A rubric saved before the criterion existed has none: it counts as n/a. */
export const rubricEntry = (rubric: Rubric, c: RubricCriterion): RubricEntry => rubric[c] ?? { grade: "n/a", note: "" };

const GRADE_MARK: Record<RubricGrade, string> = { pass: "✅", fail: "❌", "n/a": "➖" };
export const RISK_MARK: Record<Risk, string> = { low: "🟢 Low", medium: "🟠 Medium", high: "🔴 High" };

/** The rubric as a markdown table (for the issue), and the risk under it. Empty when there is neither. */
export function rubricMarkdown(rubric: Rubric | undefined, risk: Risk | undefined, riskReason?: string): string {
  const lines: string[] = [];
  if (rubric) {
    lines.push("| Criterion | | Note |", "|---|---|---|");
    for (const c of RUBRIC_CRITERIA) {
      const e = rubricEntry(rubric, c);
      lines.push(`| ${RUBRIC_TEXT[c].label} | ${GRADE_MARK[e.grade]} | ${e.note.replace(/\|/g, "\\|").replace(/\n+/g, " ")} |`);
    }
  }
  if (risk) lines.push(...(lines.length ? [""] : []), `**Merge risk: ${RISK_MARK[risk]}**${riskReason ? `: ${riskReason}` : ""}`);
  return lines.join("\n");
}

/** One line for a wish card: "🟠 Medium risk · 6 pass, 1 n/a" (or just the risk). */
export function rubricLine(rubric: Rubric | undefined, risk: Risk | undefined): string {
  const parts: string[] = [];
  if (risk) parts.push(`${RISK_MARK[risk]} risk`);
  if (rubric) {
    const count = (g: RubricGrade) => RUBRIC_CRITERIA.filter((c) => rubric[c]?.grade === g).length;
    parts.push([`${count("pass")} pass`, ...(count("fail") ? [`${count("fail")} fail`] : []), ...(count("n/a") ? [`${count("n/a")} n/a`] : [])].join(", "));
  }
  return parts.join(" · ");
}

/**
 * What every verifier is told about grading, after what to check (a wish's, an autopilot PR's): the repo's own QA
 * skill if it has one, the rubric, when the work is approved, and what the merge risk means.
 */
export function verifierRubricLines(skill?: string): string[] {
  return [
    ...(skill ? ["", `This repo has its own QA review skill: read ${skill} first and apply its rules in your review, besides the rubric below.`] : []),
    "",
    "Then call VerificationVerdict. Grade each criterion of the rubric pass, fail or n/a with a one-line note:",
    ...RUBRIC_CRITERIA.map((c) => `- ${RUBRIC_TEXT[c].label}: ${RUBRIC_TEXT[c].ask}`),
    "approved only if it builds, the tests pass, it does what was asked and it is recorded (a failed requirements, builds, tests or recorded criterion makes it not approved whatever you tick); else not, with the concrete fixes. Each fix starts with what it cites in brackets: the rubric criterion it fails ([Builds], [Tests pass], [Meets requirements], …) or the done-means item of the wish or plan it leaves undone ([Done: <the item, short>]); a verdict with a fix that cites nothing is refused. For Recorded, find what the repo's CLAUDE.md or AGENTS.md says it keeps (a decisions log, changelog, docs, site) and read the diff of those files yourself: pass when this change is written there, n/a when the repo keeps no such record or nothing it describes changed.",
    "Also give the merge risk, low, medium or high, with its reason: only low is merged without a person reading it. Low: small, well tested, easy to undo. Medium: shared or important code, or thinly tested. High: data, auth, money, migrations, deletes, wide changes, or tests that prove little. Be honest: a cautious medium costs the user one click, an overconfident low a bad merge.",
  ];
}
