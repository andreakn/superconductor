// Stacked tab rows (Windows 3.11 style): when the scope tabs do not fit on one line they wrap into rows, and the
// row holding the active tab is shown last, next to the panel. Pure, so it can be tested without a DOM.

/**
 * Split tabs of the given widths into rows of at most `available` px (tabs `gap` px apart), filling each row
 * greedily left to right, then move the row holding `activeIndex` to the end. Rows are lists of indices into
 * `widths`; the order inside a row never changes, and the other rows keep their relative order.
 * A tab wider than `available` gets a row of its own. With no tabs or no room to measure, everything is one row.
 */
export function stackRows(widths: number[], gap: number, available: number, activeIndex: number): number[][] {
  if (widths.length === 0 || !(available > 0)) return [widths.map((_, i) => i)];
  const rows: number[][] = [];
  let used = 0;
  for (let i = 0; i < widths.length; i++) {
    const last = rows[rows.length - 1];
    if (last && used + gap + widths[i]! <= available) {
      last.push(i);
      used += gap + widths[i]!;
    } else {
      rows.push([i]);
      used = widths[i]!;
    }
  }
  const at = rows.findIndex((r) => r.includes(activeIndex));
  if (at >= 0 && at < rows.length - 1) rows.push(rows.splice(at, 1)[0]!);
  return rows;
}
