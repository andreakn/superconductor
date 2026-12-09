import { useEffect, useRef, useState } from "react";

type Entry = { kind: "group"; label: string } | { kind: "option"; value: string; label: string; disabled: boolean; title: string };

function entriesOf(select: HTMLSelectElement): Entry[] {
  const out: Entry[] = [];
  const add = (o: HTMLOptionElement, grouped: boolean) =>
    out.push({ kind: "option", value: o.value, label: (grouped ? "  " : "") + (o.label || o.text), disabled: o.disabled, title: o.title });
  for (const child of Array.from(select.children)) {
    if (child instanceof HTMLOptGroupElement) {
      out.push({ kind: "group", label: child.label });
      for (const o of Array.from(child.children)) if (o instanceof HTMLOptionElement) add(o, true);
    } else if (child instanceof HTMLOptionElement) add(child, false);
  }
  return out;
}

const isWin311 = () => document.documentElement.dataset.scheme === "win311";

/**
 * In the Windows 3.11 scheme the OS draws a <select>'s list, which cannot look like Windows 3.x. So there a click (or
 * Space/Enter/Alt+Down) on any <select> opens this list instead, and picking sets the select's value and fires its
 * own `change` event, so every call site's onChange runs as before. Other schemes keep the native list.
 */
export function WinSelectPopup() {
  const [open, setOpen] = useState<{ select: HTMLSelectElement; entries: Entry[]; rect: DOMRect } | null>(null);
  const [hot, setHot] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    const show = (select: HTMLSelectElement) => {
      const entries = entriesOf(select);
      setHot(entries.findIndex((e) => e.kind === "option" && e.value === select.value));
      setOpen({ select, entries, rect: select.getBoundingClientRect() });
    };
    const onDown = (e: MouseEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      const select = t?.closest("select") ?? null;
      if (select && isWin311() && !select.disabled && !select.multiple) {
        e.preventDefault(); // no native list, and no focus loss
        select.focus();
        if (openRef.current?.select === select) setOpen(null);
        else show(select);
        return;
      }
      if (openRef.current && !ref.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      const cur = openRef.current;
      if (!cur) {
        const t = e.target instanceof HTMLSelectElement ? e.target : null;
        if (t && isWin311() && !t.disabled && (e.key === " " || e.key === "Enter" || (e.altKey && e.key === "ArrowDown"))) {
          e.preventDefault();
          show(t);
        }
        return;
      }
      const options = cur.entries.map((x, i) => (x.kind === "option" && !x.disabled ? i : -1)).filter((i) => i >= 0);
      if (e.key === "Escape") setOpen(null);
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const at = options.indexOf(hotRef.current);
        const next = e.key === "ArrowDown" ? Math.min(options.length - 1, at + 1) : Math.max(0, at - 1);
        setHot(options[next] ?? -1);
      } else if (e.key === "Enter" || e.key === " ") {
        const x = cur.entries[hotRef.current];
        if (x?.kind === "option") choose(cur.select, x.value);
        setOpen(null);
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    const close = () => setOpen(null);
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", close);
    };
  }, []);

  const hotRef = useRef(hot);
  hotRef.current = hot;
  // Braces matter: Chromium's scrollIntoView now returns a Promise, and an effect that returns one makes React call it
  // as a cleanup on the next run, which throws and unmounts the whole window (the grey screen).
  useEffect(() => {
    ref.current?.querySelector(".hot")?.scrollIntoView({ block: "nearest" });
  }, [hot, open]);

  if (!open) return null;
  const { select, entries, rect } = open;
  const below = window.innerHeight - rect.bottom;
  const up = below < 160 && rect.top > below;
  const style = {
    left: rect.left,
    minWidth: rect.width,
    ...(up ? { bottom: window.innerHeight - rect.top, maxHeight: rect.top - 8 } : { top: rect.bottom, maxHeight: below - 8 }),
  };
  return (
    <div ref={ref} className="menu win-select-list" role="listbox" style={style}>
      {entries.map((x, i) =>
        x.kind === "group" ? (
          <div key={i} className="win-select-group">
            {x.label}
          </div>
        ) : (
          <button
            key={i}
            role="option"
            aria-selected={x.value === select.value}
            disabled={x.disabled}
            title={x.title || undefined}
            className={`${i === hot ? "hot" : ""}${x.value === select.value ? " current" : ""}`}
            onMouseMove={() => setHot(i)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              choose(select, x.value);
              setOpen(null);
            }}
          >
            {x.label || " "}
          </button>
        ),
      )}
    </div>
  );
}

function choose(select: HTMLSelectElement, value: string) {
  if (select.value !== value) {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }
  select.focus();
}
