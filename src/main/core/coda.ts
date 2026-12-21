// Coda: what a repo's features leave behind, on this machine only (never in the repos).
//   <coda>/<repo>/lessons.json   the lessons, told to every new chat in the repo
//   <coda>/<repo>/feedback.jsonl every review comment seen on the repo's PRs (appended, once per thread)
//   <coda>/<repo>/verifier-examples.md  scored example verdicts the user writes by hand: told to every wish
//                                verifier of the repo, to calibrate it (Superconductor only reads it)
//   <coda>/runs/<song>-<time>/   a Coda run's folder: its input, and its transcript once it ends
//   <coda>/runs.json             the runs that failed (until the user dismisses them)
// The feedback is kept by Superconductor itself, as PRs are looked at; the lessons are written by the
// agents (the Lessons tab's chat, or any chat the user asks to remember something). A Coda run only
// proposes lessons: they wait in the Coda view until the user learns or forgets them.
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type CodaRun, type Feedback, isBot, inForce, LAWS_KEY, type Lesson, type LessonSource, onTrial, TRIAL_FEATURES } from "../../shared/coda.ts";
import type { PrThread } from "../../shared/github.ts";

export type LessonInput = {
  rule: string;
  why?: string;
  source: LessonSource;
  evidence?: string[];
  seen?: number;
  feature?: string;
  /** Made by a Coda run: a proposal, not in force until the user learns it. */
  proposed?: { run: string; title?: string; replaces?: string };
};
export type LessonPatch = Partial<Pick<Lesson, "rule" | "why" | "source" | "evidence" | "seen">> & {
  /** Review comments (URLs) that made the lesson's point again after it was made. */
  recurred?: string[];
};

/** A repo name as a folder name (repos are named by the user; keep it to one safe path segment). */
const folderName = (repo: string) => repo.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "_") || "_";

/** At most this much of a repo's verifier-examples.md is told to its verifiers (about 8 KB). */
export const VERIFIER_EXAMPLES_MAX = 8000;

export class Coda {
  /** Thread URLs already in each repo's feedback.jsonl (read once). */
  private seen = new Map<string, Set<string>>();
  private root: () => string;
  private now: () => Date;
  private onChange: (repo: string) => void;

  constructor(root: () => string, now: () => Date = () => new Date(), onChange: (repo: string) => void = () => {}) {
    this.root = root;
    this.now = now;
    this.onChange = onChange;
  }

  folder(repo: string): string {
    return join(this.root(), folderName(repo));
  }

  /**
   * The repo's scored example verdicts (verifier-examples.md, free markdown the user edits by hand), cut at
   * VERIFIER_EXAMPLES_MAX characters with a note saying so. Missing, empty or unreadable: undefined.
   */
  verifierExamples(repo: string): string | undefined {
    let text: string;
    try {
      text = readFileSync(join(this.folder(repo), "verifier-examples.md"), "utf8").trim();
    } catch {
      return undefined;
    }
    if (!text) return undefined;
    if (text.length <= VERIFIER_EXAMPLES_MAX) return text;
    return `${text.slice(0, VERIFIER_EXAMPLES_MAX).trimEnd()}\n\n(verifier-examples.md is longer than ${VERIFIER_EXAMPLES_MAX} characters: the rest is cut.)`;
  }

  lessons(repo: string): Lesson[] {
    const file = join(this.folder(repo), "lessons.json");
    if (!existsSync(file)) return [];
    try {
      const v = JSON.parse(readFileSync(file, "utf8")) as { lessons?: Lesson[] };
      return Array.isArray(v.lessons) ? v.lessons : [];
    } catch {
      return [];
    }
  }

  private save(repo: string, lessons: Lesson[]): void {
    const dir = this.folder(repo);
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "lessons.json");
    // Written aside and moved over, so a crash never leaves half a file.
    writeFileSync(`${file}.tmp`, `${JSON.stringify({ repo, lessons }, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
    this.onChange(repo);
  }

  add(repo: string, input: LessonInput): Lesson {
    const rule = input.rule.trim();
    if (!rule) throw new Error("A lesson needs its rule.");
    const lesson: Lesson = {
      id: randomUUID().slice(0, 8),
      rule,
      ...(input.why?.trim() ? { why: input.why.trim() } : {}),
      source: input.source,
      evidence: input.evidence ?? [],
      seen: Math.max(1, input.seen ?? 1),
      createdAt: this.now().toISOString(),
      ...(input.feature ? { feature: input.feature } : {}),
      ...(input.proposed
        ? {
            proposed: {
              run: input.proposed.run,
              at: this.now().toISOString(),
              ...(input.proposed.title ? { title: input.proposed.title } : {}),
              ...(input.proposed.replaces ? { replaces: input.proposed.replaces } : {}),
            },
          }
        : {}),
    };
    if (lesson.proposed?.replaces && !this.lessons(repo).some((l) => l.id === lesson.proposed!.replaces && inForce(l))) {
      throw new Error(`${repo} has no lesson ${lesson.proposed.replaces} in force to replace.`);
    }
    this.save(repo, [...this.lessons(repo), lesson]);
    return lesson;
  }

  /**
   * The user learns a proposal: it goes on trial (told to the agents from now on, in force once it has held in
   * TRIAL_FEATURES features, see trialRunEnded), and the lesson it replaces is retired.
   */
  learn(repo: string, id: string): Lesson {
    const all = this.lessons(repo);
    const i = all.findIndex((l) => l.id === id);
    if (i < 0) throw new Error(`${repo} has no lesson ${id}.`);
    const { proposed, forgotten: _f, ...rest } = all[i];
    if (!proposed) return all[i];
    const at = this.now().toISOString();
    all[i] = { ...rest, createdAt: at, trial: { since: at, passed: [] } };
    const old = proposed.replaces ? all.findIndex((l) => l.id === proposed.replaces && inForce(l)) : -1;
    if (old >= 0) all[old] = { ...all[old], retired: { at, reason: `replaced by ${id}` } };
    this.save(repo, all);
    return all[i];
  }

  /**
   * The user forgets a lesson: a proposal is kept as forgotten (so later runs do not propose it
   * again) and shown nowhere; a lesson in force is retired.
   */
  forget(repo: string, id: string): Lesson {
    const all = this.lessons(repo);
    const i = all.findIndex((l) => l.id === id);
    if (i < 0) throw new Error(`${repo} has no lesson ${id}.`);
    if (!all[i].proposed) return this.retire(repo, id, "forgotten in Coda");
    all[i] = { ...all[i], forgotten: { at: this.now().toISOString() } };
    this.save(repo, all);
    return all[i];
  }

  /** The proposals a run made, across `repos`. */
  proposalsOf(run: string, repos: string[]): { repo: string; lesson: Lesson }[] {
    return repos.flatMap((repo) => this.lessons(repo).flatMap((lesson) => (lesson.proposed?.run === run && !lesson.forgotten ? [{ repo, lesson }] : [])));
  }

  /** The runs that failed, newest last. */
  failedRuns(): CodaRun[] {
    const file = join(this.root(), "runs.json");
    if (!existsSync(file)) return [];
    try {
      const v = JSON.parse(readFileSync(file, "utf8")) as { runs?: CodaRun[] };
      return Array.isArray(v.runs) ? v.runs : [];
    } catch {
      return [];
    }
  }

  private saveRuns(runs: CodaRun[]): void {
    mkdirSync(this.root(), { recursive: true });
    const file = join(this.root(), "runs.json");
    writeFileSync(`${file}.tmp`, `${JSON.stringify({ runs }, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
    this.onChange("");
  }

  /** Keeps a run that failed, for the Coda view (the last 20). */
  noteFailed(run: CodaRun): void {
    this.saveRuns([...this.failedRuns().filter((r) => r.id !== run.id), run].slice(-20));
  }

  dismissRun(id: string): void {
    this.saveRuns(this.failedRuns().filter((r) => r.id !== id));
  }

  /** Where a run's folder goes: under runs/, named after the song it learns from. */
  runFolder(song: string, at: Date = this.now()): string {
    return join(this.root(), "runs", `${folderName(song)}-${at.toISOString().slice(0, 19).replace(/[:T]/g, "-")}`);
  }

  update(repo: string, id: string, patch: LessonPatch): Lesson {
    const all = this.lessons(repo);
    const i = all.findIndex((l) => l.id === id);
    if (i < 0) throw new Error(`${repo} has no lesson ${id}.`);
    const next: Lesson = {
      ...all[i],
      ...(patch.rule?.trim() ? { rule: patch.rule.trim() } : {}),
      ...(patch.why !== undefined ? { why: patch.why.trim() || undefined } : {}),
      ...(patch.source ? { source: patch.source } : {}),
      ...(patch.evidence ? { evidence: [...new Set([...all[i].evidence, ...patch.evidence])] } : {}),
      ...(patch.seen !== undefined ? { seen: Math.max(1, patch.seen) } : {}),
      ...(patch.recurred?.length ? { since: [...new Set([...(all[i].since ?? []), ...patch.recurred])] } : {}),
      updatedAt: this.now().toISOString(),
    };
    if (!next.why) delete next.why;
    // Its feedback came back while it was on trial: it did not prevent it, so it is retired at once.
    if (onTrial(all[i]) && patch.recurred?.some((u) => !all[i].since?.includes(u))) next.retired = { at: next.updatedAt!, reason: "came back during its trial" };
    all[i] = next;
    this.save(repo, all);
    return next;
  }

  retire(repo: string, id: string, reason?: string): Lesson {
    const all = this.lessons(repo);
    const i = all.findIndex((l) => l.id === id);
    if (i < 0) throw new Error(`${repo} has no lesson ${id}.`);
    all[i] = { ...all[i], retired: { at: this.now().toISOString(), ...(reason?.trim() ? { reason: reason.trim() } : {}) } };
    this.save(repo, all);
    return all[i];
  }

  /** Brings a retired lesson back, in force (the user's call: a lesson that failed its trial is not put on trial again). */
  revive(repo: string, id: string): Lesson {
    const all = this.lessons(repo);
    const i = all.findIndex((l) => l.id === id);
    if (i < 0) throw new Error(`${repo} has no lesson ${id}.`);
    const { retired: _r, trial: _t, ...rest } = all[i];
    all[i] = { ...rest, updatedAt: this.now().toISOString() };
    this.save(repo, all);
    return all[i];
  }

  /**
   * The repo's lessons, for a chat of `feature` about to be told them: the ones in force note the
   * feature (once), so the Lessons tab can say how many features each one has been put to the test in.
   */
  toldTo(repo: string, feature: string): Lesson[] {
    const all = this.lessons(repo);
    if (!all.some((l) => inForce(l) && !l.toldIn?.includes(feature))) return all;
    const next = all.map((l) => (!inForce(l) || l.toldIn?.includes(feature) ? l : { ...l, toldIn: [...(l.toldIn ?? []), feature] }));
    try {
      this.save(repo, next);
    } catch {
      // Telling the lessons matters more than counting it.
    }
    return next;
  }

  /**
   * A Coda run of `feature` ended without error: each lesson on trial that was told in it, and whose feedback did
   * not come back (a recurrence retires it in the run, see update), has passed it. At TRIAL_FEATURES passed it is
   * in force. The lessons promoted.
   */
  trialRunEnded(repo: string, feature: string): Lesson[] {
    const all = this.lessons(repo);
    const at = this.now().toISOString();
    const promoted: Lesson[] = [];
    let changed = false;
    const next = all.map((l): Lesson => {
      if (!onTrial(l) || !l.toldIn?.includes(feature) || l.trial!.passed.includes(feature)) return l;
      changed = true;
      const passed = [...l.trial!.passed, feature];
      if (passed.length < TRIAL_FEATURES || l.since?.length) return { ...l, trial: { ...l.trial!, passed } };
      const { trial: _t, ...rest } = l;
      const p: Lesson = { ...rest, updatedAt: at, promotedAt: at };
      promoted.push(p);
      return p;
    });
    if (changed) this.save(repo, next);
    return promoted;
  }

  feedback(repo: string): Feedback[] {
    const file = join(this.folder(repo), "feedback.jsonl");
    if (!existsSync(file)) return [];
    return readFileSync(file, "utf8")
      .split("\n")
      .flatMap((line) => {
        if (!line.trim()) return [];
        try {
          return [JSON.parse(line) as Feedback];
        } catch {
          return [];
        }
      });
  }

  private seenIn(repo: string): Set<string> {
    let s = this.seen.get(repo);
    if (!s) {
      s = new Set(this.feedback(repo).map((f) => f.url));
      this.seen.set(repo, s);
    }
    return s;
  }

  /** Keeps the review threads of a feature's PR not seen before; the new ones. Only threads an agent may read (the caller leaves the others out). */
  recordThreads(repo: string, feature: string, pr: number, threads: PrThread[]): Feedback[] {
    const seen = this.seenIn(repo);
    const at = this.now().toISOString();
    const fresh = threads
      .filter((t) => t.url && t.body.trim() && !seen.has(t.url))
      .map((t): Feedback => ({ url: t.url, pr, path: t.path, line: t.line, author: t.author, people: !isBot(t.author), body: t.body, at, feature, vetted: true }));
    if (!fresh.length) return [];
    const dir = this.folder(repo);
    mkdirSync(dir, { recursive: true });
    appendFileSync(join(dir, "feedback.jsonl"), fresh.map((f) => `${JSON.stringify(f)}\n`).join(""));
    for (const f of fresh) seen.add(f.url);
    return fresh;
  }
}

/**
 * Makes a lesson of `repo` a law of the land: a copy goes into `laws` (told to every chat in every hall)
 * and the repo's own copy is retired, so no chat is told the rule twice.
 */
export function makeLaw(hall: Coda, laws: Coda, repo: string, id: string): Lesson {
  const l = hall.lessons(repo).find((x) => x.id === id);
  if (!l) throw new Error(`${repo} has no lesson ${id}.`);
  if (!inForce(l)) throw new Error(`Lesson ${id} is not in force: only a lesson in force can be made a law.`);
  if (onTrial(l)) throw new Error(`Lesson ${id} is still on trial (passed ${l.trial!.passed.length} of ${TRIAL_FEATURES}): only a lesson in force can be made a law.`);
  const law = laws.add(LAWS_KEY, { rule: l.rule, why: l.why, source: l.source, evidence: l.evidence, seen: l.seen, feature: l.feature });
  hall.retire(repo, id, "made a law");
  return law;
}

/** Unmakes a law of the land (retired, as lessons are; it is told to no chat any more). */
export function unmakeLaw(laws: Coda, id: string): Lesson {
  return laws.retire(LAWS_KEY, id, "unmade");
}
