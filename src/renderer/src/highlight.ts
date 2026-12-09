// Syntax highlighting for the code views (Files, Changes' Original/Changed and
// the diff table), with highlight.js's common languages: pure JS, so it works
// the same on every OS. Colours come from styles.css (.hljs-*), not a theme.
import hljs from "highlight.js/lib/common";

/** Past this the file is shown plain, as before: highlighting would cost more than it gives. */
const MAX_CHARS = 200_000;
const MAX_LINES = 5000;

const BY_EXT: Record<string, string> = {
  ts: "typescript", tsx: "typescript", mts: "typescript", cts: "typescript",
  js: "javascript", jsx: "javascript", mjs: "javascript", cjs: "javascript",
  json: "json", jsonc: "json", json5: "json",
  css: "css", scss: "scss", less: "less",
  html: "xml", htm: "xml", xml: "xml", svg: "xml", vue: "xml", csproj: "xml", props: "xml", targets: "xml", xaml: "xml", plist: "xml",
  md: "markdown", markdown: "markdown",
  py: "python", rb: "ruby", go: "go", rs: "rust", java: "java", kt: "kotlin", kts: "kotlin", swift: "swift",
  cs: "csharp", vb: "vbnet", c: "c", h: "c", cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp", m: "objectivec", mm: "objectivec",
  php: "php", pl: "perl", pm: "perl", lua: "lua", r: "r",
  sh: "bash", bash: "bash", zsh: "bash",
  yml: "yaml", yaml: "yaml", toml: "ini", ini: "ini", cfg: "ini", conf: "ini", properties: "ini",
  sql: "sql", graphql: "graphql", gql: "graphql", diff: "diff", patch: "diff", mk: "makefile",
};
const BY_NAME: Record<string, string> = { makefile: "makefile", gnumakefile: "makefile", ".bashrc": "bash", ".zshrc": "bash", ".profile": "bash", ".editorconfig": "ini", ".gitconfig": "ini" };

/** The highlight.js language for a file, by its name or extension; null when it is not one we know. */
export function languageFor(path: string): string | null {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  const lang = BY_NAME[name] ?? (name.lastIndexOf(".") > 0 ? BY_EXT[name.slice(name.lastIndexOf(".") + 1)] : undefined);
  return lang && hljs.getLanguage(lang) ? lang : null;
}

/**
 * The text highlighted as a whole (so a block comment or a template string
 * carries on across lines), cut into one HTML string per line: the spans open
 * at each line break are closed there and opened again on the next line.
 * Null for an unknown language or a very large text; then show it plain.
 */
export function highlightLines(text: string, lang: string | null): string[] | null {
  if (!lang || text.length > MAX_CHARS) return null;
  const lineCount = text.split("\n").length;
  if (lineCount > MAX_LINES) return null;
  let html: string;
  try {
    html = hljs.highlight(text, { language: lang, ignoreIllegals: true }).value;
  } catch {
    return null;
  }
  const lines: string[] = [];
  const open: string[] = []; // the opening tags of the spans open here
  let line = "";
  // highlight.js's output is escaped text plus <span class="…"> and </span>.
  for (const m of html.matchAll(/<span[^>]*>|<\/span>|\n|[^<\n]+/g)) {
    const t = m[0];
    if (t === "\n") {
      lines.push(line + "</span>".repeat(open.length));
      line = open.join("");
    } else {
      if (t === "</span>") open.pop();
      else if (t.startsWith("<span")) open.push(t);
      line += t;
    }
  }
  lines.push(line);
  return lines.length === lineCount ? lines : null;
}
