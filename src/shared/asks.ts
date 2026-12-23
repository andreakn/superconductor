// What a chat waits for you on (its open question or permission request), in words: a one-liner for the
// pager and autopilot, and in full (markdown: the tool, what it would do, why) for a paused wish's issue
// comment and the 🔁 indicator, so the request can be understood without opening the chat.
import type { ChatItem } from "./chat.ts";

/** At most this many characters of a tool's input are shown. */
export const ASK_INPUT_MAX = 500;

export type Ask = {
  /** One line: "may it use Bash?", or the questions joined. */
  short: string;
  /** Markdown, following "<who> " (e.g. "asks to run Bash:" and the command in a code block). */
  detail: string;
  /** The questions it asks, when it asks some (answered one by one). */
  questions?: string[];
};

type OpenAsk = Extract<ChatItem, { kind: "permission" } | { kind: "question" }>;

/** Cut to `max` characters (lines kept as they are), marked when cut. */
export function capText(s: string, max = ASK_INPUT_MAX): string {
  return s.length <= max ? s : `${s.slice(0, max).trimEnd()}\n… (${s.length - max} more characters)`;
}

/** A fenced code block that the text cannot close early (the fence is longer than any run of backticks in it). */
export function codeBlock(text: string, lang = ""): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((m) => m.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${lang}\n${text}\n${fence}`;
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);
const FILE_TOOLS = new Set(["Read", "Write", "Edit", "MultiEdit", "NotebookEdit"]);

/** What Superconductor's own Push or CreatePr would do, in full; undefined for every other tool (whose input is shown as it is). */
export const pushDetails = (tool: string, input: unknown): string | undefined =>
  tool === "Push" || tool === "CreatePr" ? str((input as Record<string, unknown> | null | undefined)?.details) : undefined;

/** What a tool would do with this input, in markdown (after "asks to "). */
function toolDetail(tool: string, input: unknown): string {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const command = str(o.command);
  if ((tool === "Bash" || tool === "PowerShell") && command) {
    const description = str(o.description);
    return `run ${tool}:\n\n${codeBlock(capText(command), tool === "Bash" ? "sh" : "powershell")}${description ? `\n\nIts description: ${description}` : ""}`;
  }
  const file = str(o.file_path) ?? str(o.notebook_path);
  if (FILE_TOOLS.has(tool) && file) return `use ${tool} on \`${capText(file, 300)}\``;
  const details = pushDetails(tool, input);
  if (details) return `use ${tool}:\n\n${codeBlock(capText(details))}`;
  let json: string;
  try {
    json = JSON.stringify(input) ?? "";
  } catch {
    json = String(input);
  }
  return json && json !== "{}" && json !== "null" ? `use ${tool}:\n\n${codeBlock(capText(json), "json")}` : `use ${tool}`;
}

/** The open question or permission request, in words (short and in full). */
export function describeAsk(item: OpenAsk): Ask {
  if (item.kind === "question") {
    const questions = item.questions.map((q) => q.question);
    const lines = item.questions.map((q) => {
      const options = q.options.map((o) => o.label).filter(Boolean);
      return `- ${q.question}${options.length ? ` (${options.join(" / ")})` : ""}`;
    });
    return { short: questions.join(" / "), detail: `asks:\n\n${lines.join("\n")}`, questions };
  }
  const reason = item.reason?.trim();
  return { short: `may it use ${item.tool}?`, detail: `asks to ${toolDetail(item.tool, item.input)}${reason ? `\n\nWhy it asks: ${capText(reason, 300)}` : ""}` };
}

/** A chat's newest open question or permission request, or undefined. */
export function openAsk(items: ChatItem[]): OpenAsk | undefined {
  return [...items].reverse().find((i): i is OpenAsk => (i.kind === "question" && !i.answered) || (i.kind === "permission" && i.answer === undefined));
}
