// A feature's blurb: the short title the left pane shows as its heading (the song is
// only its name). "Update blurb" (a row's right-click) reads every prompt the user
// gave in the feature's chats and asks the feature's agent, once, for a fresh one.
import type { ChatEvent } from "../../shared/chat.ts";

/** The longest blurb kept: it is a row's heading in a narrow pane. */
export const BLURB_MAX = 48;
/** Each prompt is cut to this, and all of them together to PROMPTS_BUDGET (the first and the latest kept). */
const PROMPT_MAX = 1500;
const PROMPTS_BUDGET = 12_000;

/** What the user said in a chat, oldest first: their own messages, not Superconductor's cues. */
export function promptsOf(events: ChatEvent[]): string[] {
  return events.flatMap((e) => (e.t === "user" && e.by !== "superconductor" && e.text.trim() ? [e.text.trim()] : []));
}

/**
 * The prompts to show, oldest first, within the budget: each clipped; when they do not all fit,
 * the first three (what the feature set out to do) and then as many of the latest as fit.
 */
export function promptsInBudget(prompts: string[]): string[] {
  const clipped = prompts.map((p) => (p.length > PROMPT_MAX ? `${p.slice(0, PROMPT_MAX)} …` : p));
  const total = clipped.reduce((n, p) => n + p.length, 0);
  if (total <= PROMPTS_BUDGET) return clipped;
  const head = clipped.slice(0, 3);
  let room = PROMPTS_BUDGET - head.reduce((n, p) => n + p.length, 0);
  const tail: string[] = [];
  for (let i = clipped.length - 1; i >= head.length && clipped[i].length <= room; i--) {
    tail.unshift(clipped[i]);
    room -= clipped[i].length;
  }
  const skipped = clipped.length - head.length - tail.length;
  return skipped > 0 ? [...head, `(${skipped} more message${skipped === 1 ? "" : "s"} left out)`, ...tail] : [...head, ...tail];
}

/** The one-shot question to the agent. */
export function blurbPrompt(f: { title?: string; jiraTask?: { key: string; summary?: string } }, prompts: string[]): string {
  return [
    "Below are the messages a developer wrote to coding agents while working on one feature, oldest first.",
    "Write the feature's title: a very short phrase (2-6 words, at most 48 characters) saying what the work is actually about, so the developer can pick it out of a list of features. Name the outcome or the change, concretely; no ticket keys, no quotes, no trailing period, no words like \"feature\" or \"implement\".",
    "Weigh what the work turned out to be over its first wording. Answer with the title on the first line, and on the second \"Picture: \" with the one common, concrete thing (one or two words, e.g. shop, fingerprint, plug) to draw for it. Nothing else.",
    f.title ? `Its title now: ${f.title}` : "",
    f.jiraTask?.summary ? `Its Jira task: ${f.jiraTask.summary}` : "",
    "",
    ...promptsInBudget(prompts).map((p, i) => `--- message ${i + 1}\n${p}`),
  ]
    .filter((l, i) => l || i > 0)
    .join("\n");
}

/** What the answer says to draw for it (its "Picture: …" line), if it does. */
export function blurbPicture(answer: string): string | undefined {
  return /^[\s*_]*picture[*_]*\s*:[*_\s]*([^\n*_]+)/im.exec(answer)?.[1].trim().replace(/[."'`]+/g, "") || undefined;
}

/** The agent's answer as a title: its first real line, without quotes, markdown or a "Title:" label; cut to BLURB_MAX. */
export function cleanBlurb(answer: string): string | undefined {
  const line = answer
    .split("\n")
    .map((l) => l.trim())
    .find(Boolean);
  if (!line) return undefined;
  const t = line
    .replace(/^#+\s*/, "")
    .replace(/^\*\*(.*)\*\*$/, "$1")
    .replace(/^title\s*:\s*/i, "")
    .replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, "")
    .replace(/\.$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!t) return undefined;
  return t.length > BLURB_MAX ? `${t.slice(0, BLURB_MAX - 1).trimEnd()}…` : t;
}
