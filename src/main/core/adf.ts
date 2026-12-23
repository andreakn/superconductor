// Jira's rich text (the Atlassian Document Format its REST API answers with) as plain markdown, for a feature's brief.
// Unknown nodes give the text inside them, so nothing written is lost; pictures and files are only named.

type Node = { type?: string; text?: string; attrs?: Record<string, unknown>; marks?: { type?: string; attrs?: Record<string, unknown> }[]; content?: Node[] };

/** The document as markdown; "" for none. A plain string (an older field) is returned as it is. */
export function adfText(doc: unknown): string {
  if (typeof doc === "string") return doc.trim();
  if (!doc || typeof doc !== "object") return "";
  return blocks((doc as Node).content).trim();
}

const kids = (n: Node): Node[] => (Array.isArray(n.content) ? n.content : []);
const blocks = (nodes: Node[] | undefined): string =>
  (Array.isArray(nodes) ? nodes : [])
    .map(block)
    .filter((s) => s.trim())
    .join("\n\n");
const inline = (n: Node): string => kids(n).map(span).join("");
const attr = (n: Node, k: string): string => (typeof n.attrs?.[k] === "string" || typeof n.attrs?.[k] === "number" ? String(n.attrs[k]) : "");

function span(n: Node): string {
  switch (n.type) {
    case "text": {
      const text = n.text ?? "";
      const has = (t: string) => n.marks?.some((m) => m.type === t);
      const href = n.marks?.find((m) => m.type === "link")?.attrs?.href;
      const shown = has("code") ? `\`${text}\`` : has("strong") && text.trim() ? `**${text}**` : text;
      return typeof href === "string" && href !== text ? `[${shown}](${href})` : shown;
    }
    case "hardBreak":
      return "\n";
    case "mention":
    case "emoji":
    case "status":
      return attr(n, "text") || attr(n, "shortName");
    case "date":
      return Number(attr(n, "timestamp")) ? new Date(Number(attr(n, "timestamp"))).toISOString().slice(0, 10) : "";
    case "inlineCard":
      return attr(n, "url");
    default:
      return n.text ?? inline(n);
  }
}

const indented = (s: string, by: string) => s.replace(/\n(?=[^\n])/g, `\n${by}`);
/** A list's items, one under the other, what is inside an item indented under it. */
const list = (n: Node, mark: (i: number, item: Node) => string): string =>
  kids(n)
    .map((item, i) => {
      const m = mark(i, item);
      const inner = item.type === "taskItem" || item.type === "decisionItem" ? inline(item) : blocks(item.content).replace(/\n\n(?=\s*([-*]|\d+\.) )/g, "\n");
      return item.type === "taskList" ? `  ${indented(block(item), "  ")}` : `${m} ${indented(inner, " ".repeat(m.length + 1))}`;
    })
    .join("\n");

function block(n: Node): string {
  switch (n.type) {
    case "heading":
      return `${"#".repeat(Math.min(6, Math.max(1, Number(n.attrs?.level) || 1)))} ${inline(n)}`;
    case "paragraph":
      return inline(n);
    case "bulletList":
      return list(n, () => "-");
    case "orderedList":
      return list(n, (i) => `${(Number(n.attrs?.order) || 1) + i}.`);
    case "taskList":
      return list(n, (_i, item) => (item.attrs?.state === "DONE" ? "- [x]" : "- [ ]"));
    case "decisionList":
      return list(n, () => "-");
    case "codeBlock":
      return `\`\`\`${attr(n, "language")}\n${inline(n)}\n\`\`\``;
    case "blockquote":
      return blocks(n.content).replace(/^/gm, "> ");
    case "rule":
      return "---";
    case "table":
      return kids(n)
        .map((row, i) => {
          const cells = kids(row).map((c) => blocks(c.content).replace(/\s*\n\s*/g, " ").replace(/\|/g, "\\|"));
          return `| ${cells.join(" | ")} |${i === 0 ? `\n|${" --- |".repeat(cells.length)}` : ""}`;
        })
        .join("\n");
    case "media":
      return `[attachment${attr(n, "alt") ? `: ${attr(n, "alt")}` : ""}, only in Jira]`;
    case "blockCard":
    case "embedCard":
      return attr(n, "url");
    case "expand":
    case "nestedExpand":
      return [attr(n, "title") && `**${attr(n, "title")}**`, blocks(n.content)].filter(Boolean).join("\n\n");
    default:
      // A container (panel, layout, mediaSingle…) or, with text straight in it, a line.
      return kids(n).some((c) => c.type === "text") ? inline(n) : kids(n).length ? blocks(n.content) : span(n);
  }
}
