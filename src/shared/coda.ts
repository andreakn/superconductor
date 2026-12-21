// Coda: lessons a repo's features leave behind (see core/coda.ts). Kept on this machine only,
// never in the repos; every new chat in the repo is told the ones in force. A Coda run only proposes
// lessons: the user learns or forgets each one in the Coda view.

/** Where a lesson comes from. People's review comments weigh more than Copilot's. */
export type LessonSource = "people" | "copilot" | "ci" | "you";
export const LESSON_SOURCES: { value: LessonSource; label: string }[] = [
  { value: "people", label: "reviewers" },
  { value: "copilot", label: "Copilot" },
  { value: "ci", label: "CI" },
  { value: "you", label: "you" },
];

export type Lesson = {
  id: string;
  /** The rule itself: one imperative sentence, specific to the repo. */
  rule: string;
  /** Why it matters, in a line (what went wrong without it). */
  why?: string;
  source: LessonSource;
  /** What it rests on: review thread URLs, PRs, the feature it came from. */
  evidence: string[];
  /** How many times the feedback behind it came up when it was made (or last updated). */
  seen: number;
  createdAt: string;
  updatedAt?: string;
  /** The feature it was learnt in (its song name). */
  feature?: string;
  /** The features whose chats were told it (song names): how much it has been put to the test. */
  toldIn?: string[];
  /** Review comments (URLs) making the same point after it was made: it did not prevent them. */
  since?: string[];
  /** Retired lessons are kept (for the record) but no longer told to the agents. */
  retired?: { at: string; reason?: string };
  /**
   * Proposed by a Coda run, not in force until the user learns it in the Coda view. `run`: the run's
   * id; `title`: the feature's title then; `replaces`: a lesson in force it would replace (retired on learning).
   */
  proposed?: { run: string; at: string; title?: string; replaces?: string };
  /** A proposal the user forgot: kept so later Coda runs do not propose it again, shown nowhere. */
  forgotten?: { at: string };
  /**
   * On trial: learnt from a Coda proposal, told to the agents, but not yet in force. `passed`: the features (songs)
   * it was told in whose Coda run ended without its feedback coming back; at TRIAL_FEATURES it is promoted.
   */
  trial?: { since: string; passed: string[] };
  /** When it passed its trial and was put in force. */
  promotedAt?: string;
};

/** How many features a learnt lesson must be told in, with its feedback not coming back, before it is in force. */
export const TRIAL_FEATURES = 3;

/** Where a lesson stands: a proposal waiting for the user, on trial, in force, or retired (a forgotten proposal is retired). */
export type LessonStage = "proposed" | "on trial" | "in force" | "retired";

/** A Coda run: running in the background, or ended with an error (runs that end well leave only their proposals). */
export type CodaRun = {
  id: string;
  /** The feature it learns from (its song) and that feature's title. */
  name: string;
  title?: string;
  repos: string[];
  startedAt: string;
  /** Why it did not finish. */
  error?: string;
  endedAt?: string;
};

/** What the Coda view shows: runs under way or failed, the proposals waiting for the user, and each repo's lessons in force. */
export type CodaOverview = {
  /** The laws of the land in force (told in every hall). */
  laws: Lesson[];
  runs: CodaRun[];
  proposals: { repo: string; lesson: Lesson }[];
  learnt: { repo: string; lessons: Lesson[] }[];
};

/** One review comment seen on a feature's PR (the first comment of a thread). */
export type Feedback = {
  url: string;
  pr: number;
  path: string;
  line: number | null;
  author: string;
  /** A person (not Copilot, not a bot). */
  people: boolean;
  body: string;
  /** When Superconductor first saw it. */
  at: string;
  /** The feature it was seen in (its song name). */
  feature: string;
  /**
   * Set on what is kept from the blessing change on (docs/DECISIONS.md 334): only the user's own, Copilot's and blessed
   * threads are kept. Entries without it were kept before the repo went public and are trusted as they are.
   */
  vetted?: boolean;
};

/** Copilot or another bot, by login. */
export const isBot = (login: string) => /copilot|\[bot\]$|-bot$|^github-actions/i.test(login);

/** A lesson the agents are told: learnt (not a proposal), not retired. Includes the lessons on trial (see `stage`). */
export const inForce = (l: Lesson) => !l.retired && !l.proposed && !l.forgotten;
/** A Coda run's proposal still waiting for the user. */
export const isProposal = (l: Lesson) => Boolean(l.proposed) && !l.forgotten;
/** A learnt lesson still on trial: told to the agents, not yet in force for good. */
export const onTrial = (l: Lesson) => inForce(l) && Boolean(l.trial);

export function stage(l: Lesson): LessonStage {
  if (l.retired || l.forgotten) return "retired";
  if (l.proposed) return "proposed";
  return l.trial ? "on trial" : "in force";
}

/** The stage as the user reads it: "on trial · passed 1 of 3", "in force". */
export function stageLabel(l: Lesson): string {
  const s = stage(l);
  return s === "on trial" ? `on trial · passed ${l.trial!.passed.length} of ${TRIAL_FEATURES}` : s;
}

export const activeLessons = (ls: Lesson[]) => ls.filter(inForce);

/** At most this many characters of lessons go into a chat's instructions per repo. */
export const LESSONS_MAX_CHARS = 4000;

/** People first, then the most seen, then the newest. */
export function rankLessons(ls: Lesson[]): Lesson[] {
  const weight = (l: Lesson) => (l.source === "people" || l.source === "you" ? 1 : 0);
  return [...ls].sort((a, b) => weight(b) - weight(a) || b.seen - a.seen || (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt));
}

/** A lesson as one line for the agents' instructions. */
export const lessonLine = (l: Lesson) => `- ${l.rule}${l.why ? ` (${l.why})` : ""}${l.trial ? " (on trial)" : ""}`;

/** The lessons in force as lines, best first, cut to `max` characters; `left` is how many did not fit. */
function fitLessons(ls: Lesson[], max: number, line_: (l: Lesson) => string = lessonLine): { lines: string[]; left: number } {
  const lines: string[] = [];
  let used = 0;
  let left = 0;
  for (const l of rankLessons(activeLessons(ls))) {
    const line = line_(l);
    if (used + line.length > max) {
      left++;
      continue;
    }
    lines.push(line);
    used += line.length + 1;
  }
  return { lines, left };
}

/** The lessons of a repo as the agents are told them, best first, cut to `max` characters ("" with none). */
export function lessonsText(repo: string, ls: Lesson[], max = LESSONS_MAX_CHARS): string {
  const { lines, left } = fitLessons(ls, max);
  if (!lines.length) return "";
  return [
    `Lessons from earlier work in ${repo} (from review comments, CI failures and the user's corrections; follow them unless the user says otherwise):`,
    ...lines,
    ...(left ? [`(${left} more not shown.)`] : []),
  ].join("\n");
}

/**
 * The lessons of a PR's repo as an audition is told them: each with its id, to pass to AuditionComment when a comment
 * applies it (its reactions and replies are then counted for the lesson). Never the laws of the land ("" with none).
 */
export function auditionLessonsText(repo: string, ls: Lesson[], max = LESSONS_MAX_CHARS): string {
  const { lines, left } = fitLessons(ls, max, (l) => `- [${l.id}] ${l.rule}${l.why ? ` (${l.why})` : ""}`);
  if (!lines.length) return "";
  return [
    `Lessons from earlier work in ${repo}: these are lessons from the repo's own earlier work (review comments, CI failures, the user's corrections). When a comment of yours applies one, pass its id as \`lesson\` to AuditionComment; leave it out otherwise. Do not comment only to apply a lesson.`,
    ...lines,
    ...(left ? [`(${left} more not shown.)`] : []),
  ].join("\n");
}

/** The key of the laws of the land in Coda's folder: lessons kept apart from every repo and every hall. */
export const LAWS_KEY = "laws";

/** The laws of the land as the agents are told them: every chat in every hall, whatever the repo ("" with none). */
export function lawsText(ls: Lesson[], max = LESSONS_MAX_CHARS): string {
  const { lines, left } = fitLessons(ls, max);
  if (!lines.length) return "";
  return [
    "Laws of the land: lessons the user made law for all their work, in every repo (follow them unless the user says otherwise):",
    ...lines,
    ...(left ? [`(${left} more not shown.)`] : []),
  ].join("\n");
}

/** How a lesson is doing: told in how many features, and whether its feedback came back since. */
export function lessonVerdict(l: Lesson): { told: number; since: number; label: string; kind: "new" | "holding" | "leaking"; stage: LessonStage } {
  const told = l.toldIn?.length ?? 0;
  const since = l.since?.length ?? 0;
  const s = stage(l);
  if (since > 0) return { told, since, stage: s, kind: "leaking", label: `came back ${since}× since` };
  if (told === 0) return { told, since, stage: s, kind: "new", label: "not put to the test yet" };
  return { told, since, stage: s, kind: "holding", label: `holding: not seen again in ${told} feature${told === 1 ? "" : "s"}` };
}

/** A repo's lessons with their numbers, as markdown to share (e.g. with colleagues, to show what they are worth). */
export function lessonsReport(repo: string, ls: Lesson[], feedback: { total: number; people: number }): string {
  const active = rankLessons(activeLessons(ls));
  const holding = active.filter((l) => lessonVerdict(l).kind === "holding").length;
  const leaking = active.filter((l) => lessonVerdict(l).kind === "leaking").length;
  const trial = active.filter(onTrial).length;
  return [
    `# Lessons learnt in ${repo}`,
    "",
    `${active.length} lesson${active.length === 1 ? "" : "s"} ${trial ? `told (${active.length - trial} in force, ${trial} on trial)` : "in force"}, from ${feedback.total} review comment${feedback.total === 1 ? "" : "s"} (${feedback.people} by people). ${holding} holding (their feedback not seen again since), ${leaking} came back.`,
    "",
    "| Lesson | Stage | From | Seen before | Told in | Came back since |",
    "| --- | --- | --- | --- | --- | --- |",
    ...active.map((l) => `| ${l.rule.replace(/\|/g, "\\|")}${l.why ? ` — ${l.why.replace(/\|/g, "\\|")}` : ""} | ${stageLabel(l)} | ${LESSON_SOURCES.find((s) => s.value === l.source)?.label ?? l.source} | ${l.seen}× | ${l.toldIn?.length ?? 0} feature${(l.toldIn?.length ?? 0) === 1 ? "" : "s"} | ${l.since?.length ?? 0}× |`),
    "",
  ].join("\n");
}
