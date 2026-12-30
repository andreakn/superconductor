// Where a popover goes: fixed to the window, under the button that opens it. An absolute one hangs from its button
// and is cut off where the view around it ends.
import { type CSSProperties, type RefObject, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";

const MARGIN = 8;
const GAP = 6;

/** Under the button, or above it when there is more room there; as wide as asked for, but always inside the window. */
export function popoverAt(r: Pick<DOMRect, "left" | "top" | "bottom">, wide: number, win: { width: number; height: number }): CSSProperties {
  const width = Math.min(wide, win.width - 2 * MARGIN);
  const left = Math.max(MARGIN, Math.min(r.left, win.width - width - MARGIN));
  const below = win.height - r.bottom - GAP - MARGIN;
  const above = r.top - GAP - MARGIN;
  return below >= 240 || below >= above ? { left, width, top: r.bottom + GAP, maxHeight: below } : { left, width, bottom: win.height - r.top + GAP, maxHeight: above };
}

/** The ref for the button, and the style for its popover (with the class `fixed`). It follows the button when that moves. */
export function usePopover(open: boolean, wide: number): [RefObject<HTMLButtonElement | null>, CSSProperties] {
  const button = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<CSSProperties | null>(null);
  const [, again] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const next = popoverAt(button.current.getBoundingClientRect(), wide, { width: window.innerWidth, height: window.innerHeight });
    if (JSON.stringify(next) !== JSON.stringify(pos)) setPos(next);
  });
  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, [open]);
  return [button, pos ?? { visibility: "hidden" }];
}
