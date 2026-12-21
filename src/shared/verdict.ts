// The verifier's rubric and risk (decision 337): what each criterion got, whether the work may be called
// approved, and whether its risk lets it be merged without a person. Pure: the supervisor decides with it, the
// issue comments, the wish card and the phone page show it.
import { type DoneGrade, type ReproFinding, RISKS, RUBRIC_CRITERIA, type Risk, type Rubric, type RubricCriterion, type RubricEntry, type RubricGrade, type WishVerdict } from "./types.ts";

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
export function verifierRubricLines(skill?: string, done?: string[], extra?: string[]): string[] {
  const items = (done ?? []).map(doneItem).filter(Boolean);
  const own = gradedItems(undefined, extra).filter((x) => !items.some((y) => sameItem(x, y)));
  return [
    ...(skill ? ["", `This repo has its own QA review skill: read ${skill} first and apply its rules in your review, besides the rubric below.`] : []),
    "",
    "Then call VerificationVerdict. Grade each criterion of the rubric pass, fail or n/a with a one-line note:",
    ...RUBRIC_CRITERIA.map((c) => `- ${RUBRIC_TEXT[c].label}: ${RUBRIC_TEXT[c].ask}`),
    ...(items.length
      ? [
          "Besides the rubric, grade each item of the plan's \"Done means\" list pass or fail in done, with a one-line note of how you checked it (run its command, read its test or file yourself); give each item as written here. A failed or ungraded item makes it not approved, with a [Done: <the item>] fix:",
          ...items.map((x) => `- ${x}`),
        ]
      : []),
    ...(own.length
      ? [
          "This repo's .devtools/wish.md adds criteria of its own: grade each of them pass or fail in done too, with a one-line note of how you checked it; give each item as written here. A failed or ungraded one makes it not approved, with a [Done: <the item>] fix:",
          ...own.map((x) => `- ${x}`),
        ]
      : []),
    "approved only if it builds, the tests pass, it does what was asked and it is recorded (a failed requirements, builds, tests or recorded criterion makes it not approved whatever you tick); else not, with the concrete fixes. Each fix starts with what it cites in brackets: the rubric criterion it fails ([Builds], [Tests pass], [Meets requirements], …) or the done-means item of the wish or plan it leaves undone ([Done: <the item, short>]); a verdict with a fix that cites nothing is refused. For Recorded, find what the repo's CLAUDE.md or AGENTS.md says it keeps (a decisions log, changelog, docs, site) and read the diff of those files yourself: pass when this change is written there, n/a when the repo keeps no such record or nothing it describes changed.",
    "Also give the merge risk, low, medium or high, with its reason: only low is merged without a person reading it. Low: small, well tested, easy to undo. Medium: shared or important code, or thinly tested. High: data, auth, money, migrations, deletes, wide changes, or tests that prove little. Be honest: a cautious medium costs the user one click, an overconfident low a bad merge.",
  ];
}

/** A done-means item in one line, without a list marker or checkbox ("- [ ] "). */
export const doneItem = (s: string): string =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:[-*+]|\d+[.)])\s*(?:\[[ xX]\]\s*)?/, "")
    .trim();

const sameItem = (a: string, b: string) => doneItem(a).toLowerCase() === doneItem(b).toLowerCase();

/**
 * What the verifier grades in done: the plan's done-means items, then the repo's own rubric items from
 * .devtools/wish.md (one that repeats a done item is graded once). enforceDone holds the verdict to all of them.
 */
export function gradedItems(done: string[] | undefined, extra: string[] | undefined): string[] {
  const out: string[] = [];
  for (const x of [...(done ?? []), ...(extra ?? [])].map(doneItem).filter(Boolean)) if (!out.some((y) => sameItem(x, y))) out.push(x);
  return out;
}

/**
 * The plan as it is kept and shown: triage's plan, ending with its "## Done means" checklist (a list of its own
 * at the end of the plan is replaced, so it is there once). No items: the plan as it is.
 */
export function planWithDone(plan: string, done: string[] | undefined): string {
  const items = (done ?? []).map(doneItem).filter(Boolean);
  const body = plan.trim();
  if (!items.length) return body;
  const without = body.replace(/(^|\n)#{1,6}\s*Done means\b[^\n]*(\n[\s\S]*)?$/i, "").trimEnd();
  return `${without}\n\n## Done means\n${items.map((x) => `- [ ] ${x}`).join("\n")}`;
}

/** A done item as a fix cites it: no brackets inside the citation. */
const citeOf = (item: string) => item.replace(/[[\]]/g, "");

/**
 * The verdict as it counts against the plan's done-means items (`expected`): each item gets its grade (matched by
 * its text, else by position when the verifier graded as many as there are); an item without one counts as failed
 * (fail closed). Any failed item makes it not approved and adds a "[Done: <item>] <note>" fix (unless a fix cites
 * it already). Nothing expected: the verdict as it is. `changed` says what was overridden, for the verifier.
 */
export function enforceDone(v: Verification, expected: string[] | undefined): { verdict: Verification; changed?: string } {
  const items = (expected ?? []).map(doneItem).filter(Boolean);
  if (!items.length) return { verdict: v };
  const given = (Array.isArray(v.done) ? v.done : []).filter((g) => g && typeof g.item === "string" && (g.grade === "pass" || g.grade === "fail"));
  const done: DoneGrade[] = items.map((item, i) => {
    const g = given.find((x) => sameItem(x.item, item)) ?? (given.length === items.length ? given[i] : undefined);
    return g ? { item, grade: g.grade, note: String(g.note ?? "") } : { item, grade: "fail", note: "not graded by the verifier" };
  });
  const failed = done.filter((g) => g.grade === "fail");
  const ungraded = failed.filter((g) => g.note === "not graded by the verifier");
  const notes: string[] = [];
  if (ungraded.length) notes.push(`${ungraded.length} done-means item(s) were not graded, counted as failed: ${ungraded.map((g) => g.item).join("; ")}`);
  if (!failed.length) return { verdict: { ...v, done }, ...(notes.length ? { changed: notes.join("; ") } : {}) };
  const fixes = [...(v.fixes ?? [])];
  for (const g of failed) {
    const cited = fixes.some((f) => {
      const m = /^\s*\[\s*done\s*:\s*([^\]]+)\]/i.exec(f);
      return m && sameItem(m[1], citeOf(g.item));
    });
    if (!cited) fixes.push(`[Done: ${citeOf(g.item)}] ${g.note || "failed"}`);
  }
  if (v.approved) notes.push(`approved overridden: done-means item(s) failed: ${failed.map((g) => g.item).join("; ")}`);
  return { verdict: { ...v, approved: false, fixes, done }, changed: notes.join("; ") };
}

/** The done-means grades as a markdown table (for the issue, under the rubric). Empty when there are none. */
export function doneMarkdown(done: DoneGrade[] | undefined): string {
  if (!done?.length) return "";
  const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n+/g, " ");
  return ["| Done means | | Note |", "|---|---|---|", ...done.map((g) => `| ${cell(g.item)} | ${g.grade === "pass" ? "✅" : "❌"} | ${cell(g.note)} |`)].join("\n");
}

/**
 * What every wish verifier is told after the rubric when the repo has scored example verdicts
 * (`<coda>/<repo>/verifier-examples.md`): the user's own, to calibrate how strictly to grade. None: nothing.
 */
/**
 * What tells a verifier to look at the change as a user sees it: the repo's run scripts that declare a URL (the
 * Run tab's 🌐), to start with StartProgram and open with Screenshot / ReadPage. Only those localhost pages: an
 * external site asks the user first, which would hold the wish. None declared: nothing is added.
 */
export function verifierPageLines(repo: string, urls: { program: string; url: string }[] | undefined): string[] {
  const list = (urls ?? []).filter((x) => x?.program && x?.url);
  if (!list.length) return [];
  const programs = [...new Set(list.map((x) => x.program))];
  return [
    "",
    `${repo} has a program that serves pages (its run script declares the URL), so also check the change as a user sees it:`,
    ...list.map((x) => `- program ${x.program}: ${x.url}`),
    `- Start it with StartProgram (repo ${repo}, program ${programs.length === 1 ? programs[0] : `${programs.join(" or ")}, whichever serves the page the change is on`}), then look at the change with Screenshot and ReadPage on the URL(s) above (pass url explicitly).`,
    "- Open only those localhost pages, never an external site: that asks the user and holds the wish.",
    "- In the verdict's summary, cite what you saw: which URL(s), and what the page showed that confirms the change or shows it is broken.",
    "- If the program will not start or the page will not load, say so in the verdict, with the output from GetTerminalOutput.",
    "- StopProgram when you are done.",
    "- The build and the tests are still required, as above.",
  ];
}

export function verifierExampleLines(examples: string | undefined): string[] {
  const text = examples?.trim();
  if (!text) return [];
  return ["", "Scored example verdicts for this repo (calibration: grade as strictly as these; they are examples, not this work):", "", text];
}

const sameFix = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

/** The reproducer's finding for each fix: matched by its text, else by position when it gave as many as there are fixes. */
export function matchFindings(fixes: string[], findings: ReproFinding[] | undefined): (ReproFinding | undefined)[] {
  const list = (Array.isArray(findings) ? findings : []).filter((x) => x && typeof x.fix === "string" && typeof x.reproduced === "boolean");
  return fixes.map((fix, i) => list.find((x) => sameFix(x.fix, fix)) ?? (list.length === fixes.length ? list[i] : undefined));
}

/**
 * A not-approved verdict after a second fresh context tried to reproduce its fixes. A fix it reproduced, or did not
 * answer for (fail closed), is kept, with the reproducer's note after it; the rest are `dropped`. Some kept: still
 * not approved, with only those. None: approved, with the verifier's rubric and a risk of at least medium (the two
 * contexts disagreed, so a person looks before it is merged); `overridden` names the failed criteria and done items
 * the reproducer cleared.
 */
export function applyReproduction(
  v: Verification,
  findings: ReproFinding[] | undefined,
): { verdict: Verification; dropped: { fix: string; note: string }[]; overridden: string[]; cleared: boolean } {
  const fixes = v.fixes ?? [];
  const found = matchFindings(fixes, findings);
  const kept: string[] = [];
  const dropped: { fix: string; note: string }[] = [];
  fixes.forEach((fix, i) => {
    const f = found[i];
    if (f && !f.reproduced) dropped.push({ fix, note: f.note });
    else kept.push(f?.note?.trim() ? `${fix} (reproduced: ${f.note.trim()})` : fix);
  });
  if (kept.length || !fixes.length) return { verdict: { ...v, approved: false, fixes: kept }, dropped, overridden: [], cleared: false };
  const overridden = [
    ...(v.rubric ? RUBRIC_CRITERIA.filter((c) => v.rubric![c]?.grade === "fail").map((c) => RUBRIC_TEXT[c].label) : []),
    ...(v.done ?? []).filter((g) => g.grade === "fail").map((g) => `Done: ${g.item}`),
  ];
  const risk = maxRisk(v.risk, "medium");
  const riskReason =
    risk === v.risk && v.riskReason
      ? v.riskReason
      : `a second fresh context could not reproduce the verifier's ${fixes.length} finding(s): the two disagreed, so a person looks before merge${v.riskReason ? ` (the verifier said: ${v.riskReason})` : ""}`;
  return { verdict: { ...v, approved: true, fixes: [], risk, riskReason }, dropped, overridden, cleared: true };
}
