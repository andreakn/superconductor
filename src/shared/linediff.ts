// A plain line diff (longest common subsequence) for small files, such as the
// local files (.env, *.local.*) shown side by side with the main checkout's.

export type DiffLine = { kind: " " | "-" | "+"; text: string };

/** Above this many line pairs the files are not compared line by line (null). */
const MAX_CELLS = 4_000_000;

/** How `b` differs from `a`, line by line ("-": only in a, "+": only in b); null when too big to compare. */
export function lineDiff(a: string, b: string): DiffLine[] | null {
  // A final newline ends the last line; it does not start another.
  const lines = (s: string) => (s === "" ? [] : s.replace(/\r?\n$/, "").split(/\r?\n/));
  const x = lines(a);
  const y = lines(b);
  if (x.length * y.length > MAX_CELLS) return null;
  // lcs[i][j]: the longest common run of x[i..] and y[j..].
  const lcs = Array.from({ length: x.length + 1 }, () => new Uint32Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      out.push({ kind: " ", text: x[i++] });
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) out.push({ kind: "-", text: x[i++] });
    else out.push({ kind: "+", text: y[j++] });
  }
  while (i < x.length) out.push({ kind: "-", text: x[i++] });
  while (j < y.length) out.push({ kind: "+", text: y[j++] });
  return out;
}

/** One row of a side-by-side view: a line on either side (n: its 1-based line number), or both. */
export type SideRow = { kind: "same" | "change" | "del" | "add"; left?: { n: number; text: string }; right?: { n: number; text: string } };

/** The diff as rows side by side: a run of removed lines is paired with the added lines that follow it. */
export function sideBySide(lines: DiffLine[]): SideRow[] {
  const rows: SideRow[] = [];
  let l = 0;
  let r = 0;
  for (let i = 0; i < lines.length; ) {
    if (lines[i].kind === " ") {
      rows.push({ kind: "same", left: { n: ++l, text: lines[i].text }, right: { n: ++r, text: lines[i].text } });
      i++;
      continue;
    }
    const del: string[] = [];
    const add: string[] = [];
    while (i < lines.length && lines[i].kind !== " ") (lines[i].kind === "-" ? del : add).push(lines[i++].text);
    for (let k = 0; k < Math.max(del.length, add.length); k++) {
      const left = k < del.length ? { n: ++l, text: del[k] } : undefined;
      const right = k < add.length ? { n: ++r, text: add[k] } : undefined;
      rows.push({ kind: left && right ? "change" : left ? "del" : "add", ...(left ? { left } : {}), ...(right ? { right } : {}) });
    }
  }
  return rows;
}

/** Runs of more than 2×context unchanged rows folded to their edges: rows, and gaps of `hidden` rows (from row `from`). */
export function foldSame(rows: SideRow[], context = 3): ({ row: SideRow } | { gap: { from: number; hidden: number } })[] {
  const out: ({ row: SideRow } | { gap: { from: number; hidden: number } })[] = [];
  for (let i = 0; i < rows.length; ) {
    if (rows[i].kind !== "same") {
      out.push({ row: rows[i++] });
      continue;
    }
    let j = i;
    while (j < rows.length && rows[j].kind === "same") j++;
    const keepHead = i === 0 ? 0 : context;
    const keepTail = j === rows.length ? 0 : context;
    if (j - i <= keepHead + keepTail + 1) for (let k = i; k < j; k++) out.push({ row: rows[k] });
    else {
      for (let k = i; k < i + keepHead; k++) out.push({ row: rows[k] });
      out.push({ gap: { from: i + keepHead, hidden: j - i - keepHead - keepTail } });
      for (let k = j - keepTail; k < j; k++) out.push({ row: rows[k] });
    }
    i = j;
  }
  return out;
}

/** Where two versions of a line differ: the lengths of their common start and common end. */
export function changedSpan(a: string, b: string): { head: number; tail: number } {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return { head, tail };
}
