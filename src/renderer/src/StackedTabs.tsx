import { Children, cloneElement, isValidElement, useLayoutEffect, useRef, useState, type ReactElement } from "react";
import { stackRows } from "../../shared/tabrows.ts";

const GAP = 4; // px between tabs in a row; keep in step with .scope-tabs-row in styles.css

/**
 * Tabs that stack into rows instead of scrolling (Windows 3.11 style). The tabs are laid out in natural order,
 * filling a row until the next one does not fit, and the row holding the active tab is shown last, next to the
 * panel. Each child must be a keyed element with one DOM box (a button): its width is measured, and it stays
 * mounted when rows reorder because the key is the same.
 */
export function StackedTabs({ children, activeIndex }: { children: React.ReactNode; activeIndex: number }) {
  const tabs = Children.toArray(children).filter(isValidElement) as ReactElement<Record<string, unknown>>[];
  const box = useRef<HTMLDivElement>(null);
  const [m, setM] = useState<{ widths: number[]; available: number }>({ widths: [], available: 0 });

  const measure = () => {
    const el = box.current;
    if (!el) return;
    const widths: number[] = [];
    el.querySelectorAll<HTMLElement>("[data-tab]").forEach((b) => {
      widths[Number(b.dataset.tab)] = Math.ceil(b.getBoundingClientRect().width);
    });
    const available = el.clientWidth;
    setM((old) => (old.available === available && old.widths.length === widths.length && old.widths.every((w, i) => w === widths[i]) ? old : { widths, available }));
  };
  const measureRef = useRef(measure);
  measureRef.current = measure;

  // After every render (a PR chip, badge or dot can change a tab's width) and whenever the box or a tab resizes.
  useLayoutEffect(() => {
    measureRef.current();
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measureRef.current());
    ro.observe(el);
    el.querySelectorAll("[data-tab]").forEach((b) => ro.observe(b));
    return () => ro.disconnect();
  });

  // Until every tab is measured, show them in one row (the layout effect measures before the first paint).
  const ready = m.widths.length === tabs.length && m.widths.every((w) => w >= 0);
  const rows = ready ? stackRows(m.widths, GAP, m.available, activeIndex) : [tabs.map((_, i) => i)];
  return (
    <div className="scope-tabs" ref={box}>
      {rows.map((row) => (
        // Keyed by its first tab, so a row that moves is moved, not rebuilt.
        <div className="scope-tabs-row" key={row[0] ?? "empty"}>
          {row.map((i) => cloneElement(tabs[i]!, { "data-tab": i }))}
        </div>
      ))}
    </div>
  );
}
