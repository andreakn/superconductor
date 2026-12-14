// The sidebar's row of view icons: as many as fit, in order, and the rest behind a "…" button that lists
// them by name (with their counts). When the view shown is one of those, the "…" button is lit.
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { iconsShown } from "./iconsFit.ts";
import { MenuPopup, type MenuAt } from "./Menu.tsx";

export type BrandItem = {
  key: string;
  /** Its name in the "…" menu. */
  label: string;
  title: string;
  icon: ReactNode;
  active: boolean;
  onClick: () => void;
  /** Its count on the icon (a .bell-count element). */
  badge?: ReactNode;
  /** The count as text, for the "…" menu ("3"). */
  badgeText?: string;
  /** Extra classes on the icon. */
  className?: string;
  /** Always behind "…", never in the row (a view seldom opened). */
  more?: boolean;
};

export function BrandIcons({ items }: { items: BrandItem[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const [at, setAt] = useState<MenuAt | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const row = items.filter((it) => !it.more);
  const shown = width === null ? row.length : iconsShown(row.length, width, row.length < items.length);
  const inline = row.slice(0, shown);
  const more = [...row.slice(shown), ...items.filter((it) => it.more)];
  const icon = (it: BrandItem) => (
    <button key={it.key} className={`brand-icon${it.badge ? " bell" : ""}${it.className ? ` ${it.className}` : ""}${it.active ? " active" : ""}`} onClick={it.onClick} title={it.title} aria-label={it.label}>
      {it.icon}
      {it.badge}
    </button>
  );
  return (
    <div className="brand-icons" ref={ref}>
      {inline.map(icon)}
      {more.length > 0 && (
        <>
          <button
            className={`brand-icon bell brand-more${more.some((it) => it.active) ? " active" : ""}`}
            title={`More: ${more.map((it) => it.label).join(", ")}`}
            aria-label="More views"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setAt(at ? null : { x: r.left, y: r.bottom + 2 });
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 12h.01 M12 12h.01 M19 12h.01" strokeWidth="3.2" />
            </svg>
            {more.some((it) => it.badgeText) && <span className="bell-count brand-more-dot" />}
          </button>
          {at && (
            <MenuPopup
              at={at}
              onClose={() => setAt(null)}
              items={more.map((it) => ({
                label: (
                  <span className={`brand-menu-item${it.active ? " active" : ""}`}>
                    {it.icon}
                    <span>{it.label}</span>
                    {it.badgeText && <span className="brand-menu-count">{it.badgeText}</span>}
                  </span>
                ),
                title: it.title,
                onClick: it.onClick,
              }))}
            />
          )}
        </>
      )}
    </div>
  );
}
