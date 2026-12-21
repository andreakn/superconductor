// A repo's own tuning of the unsupervised wish pipeline: `.devtools/wish.md`, read from the base branch (never the
// wish's own branch, so a wish cannot change the rules it is judged by). Pure: the Supervisor adds what it says to
// each step's prompt; the app's built-in prompts stay the default, and a missing file or section changes nothing.
import { doneItem } from "./verdict.ts";

/** What `.devtools/wish.md` says, section by section. A missing or empty section is absent (or an empty list). */
export type WishFile = {
  /** `## Triage`: added to the triage prompt. */
  triage?: string;
  /** `## Plan`: added to the triage prompt, as guidance for the plan it writes. */
  plan?: string;
  /** `## Implement`: added to every implementer message. */
  implement?: string;
  /** `## Verify`: added to every verifier message (the normal, re-verify and merge-check ones). */
  verify?: string;
  /** `## Rubric`: list items, each an extra criterion the verifier grades pass or fail. */
  rubric: string[];
  /** `## Done means`: list items, a template triage starts its "Done means" list from. */
  done: string[];
};

export const WISH_FILE = ".devtools/wish.md";

const SECTIONS = { triage: "triage", plan: "plan", implement: "implement", verify: "verify", rubric: "rubric", "done means": "done" } as const;
type Key = (typeof SECTIONS)[keyof typeof SECTIONS];

/** A section's list items, each in one line (continuation lines, indented, join the item before). Other text is ignored. */
function listItems(body: string): string[] {
  const items: string[] = [];
  let open = false;
  for (const line of body.split("\n")) {
    if (/^\s*(?:[-*+]|\d+[.)])\s+\S/.test(line)) {
      items.push(line);
      open = true;
    } else if (open && /^\s+\S/.test(line)) items[items.length - 1] += ` ${line.trim()}`;
    else open = false;
  }
  return items.map(doneItem).filter(Boolean);
}

/**
 * The file's sections: level-2 headings (`## Triage`, any case) start them; text before the first one and
 * sections with other names are ignored. Headings inside fenced code blocks do not count.
 */
export function parseWishFile(text: string | undefined): WishFile {
  const bodies: Partial<Record<Key, string[]>> = {};
  let current: Key | undefined;
  let ignored = true;
  let fence: string | undefined;
  for (const line of String(text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    const f = /^\s*(`{3,}|~{3,})/.exec(line);
    if (f) fence = fence ? (f[1][0] === fence[0] && f[1].length >= fence.length ? undefined : fence) : f[1];
    const h = fence || f ? undefined : /^##\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      const name = h[1].replace(/\s+/g, " ").trim().toLowerCase() as keyof typeof SECTIONS;
      current = Object.hasOwn(SECTIONS, name) ? SECTIONS[name] : undefined;
      ignored = !current;
      if (current) bodies[current] ??= [];
      continue;
    }
    if (!ignored && current) bodies[current]!.push(line);
  }
  const prose = (k: Key) => {
    const t = (bodies[k] ?? []).join("\n").trim();
    return t ? t : undefined;
  };
  const out: WishFile = { rubric: listItems((bodies.rubric ?? []).join("\n")), done: listItems((bodies.done ?? []).join("\n")) };
  for (const k of ["triage", "plan", "implement", "verify"] as const) {
    const t = prose(k);
    if (t) out[k] = t;
  }
  return out;
}

const FROM = `This repo's ${WISH_FILE}`;

/** What triage is told besides the built-in prompt: the file's Triage and Plan sections and its Done-means template. None: nothing. */
export function wishTriageLines(w: WishFile | undefined): string[] {
  if (!w) return [];
  return [
    ...(w.triage ? ["", `${FROM} adds to triage:`, "", w.triage] : []),
    ...(w.plan ? ["", `${FROM} says about the plan you write:`, "", w.plan] : []),
    ...(w.done.length
      ? ["", `${FROM} gives a template for "Done means": start your done list from these items, adapted to this wish (make each concrete for it; leave out one that cannot apply):`, ...w.done.map((x) => `- ${x}`)]
      : []),
  ];
}

/** What the implementer is told besides its task: the file's Implement section. None: nothing. */
export const wishImplementLines = (w: WishFile | undefined): string[] => (w?.implement ? ["", `${FROM} adds to implementing:`, "", w.implement] : []);

/** What the verifier is told besides what to check: the file's Verify section. None: nothing. */
export const wishVerifyLines = (w: WishFile | undefined): string[] => (w?.verify ? ["", `${FROM} adds to verifying:`, "", w.verify] : []);
