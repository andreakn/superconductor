// The icons of the Add-a-wish "Handled by" row: the Apple and Windows logos (the wish needs that OS), a person
// (by this instance) and a person struck through (preferably not by this instance). Inline SVG in currentColor,
// so no asset files and nothing OS-specific.
import { useId } from "react";
import type { WishTarget } from "../../shared/wishpick.ts";

const APPLE =
  "M16.37 1.43c0 1.14-.46 2.22-1.2 3-.8.86-2.1 1.52-3.16 1.43-.13-1.1.41-2.25 1.16-3 .83-.84 2.2-1.46 3.2-1.43zM20.5 17.2c-.55 1.27-.81 1.84-1.52 2.96-.99 1.57-2.39 3.52-4.12 3.54-1.54.02-1.94-1-4.03-.99-2.09.01-2.53 1.01-4.07.99-1.73-.02-3.05-1.78-4.04-3.35C-.1 15.9-.4 10.8 1.3 8.2c1.2-1.84 3.1-2.92 4.88-2.92 1.81 0 2.95 1 4.45 1 1.45 0 2.33-1 4.43-1 1.58 0 3.26.86 4.46 2.35-3.92 2.15-3.28 7.75.98 9.57z";
const WINDOWS = "M1 3.5l9.5-1.3v9.2H1zM11.7 2l11.3-1.6v11H11.7zM1 12.6h9.5v9.2L1 20.5zM11.7 12.6H23v11l-11.3-1.6z";
/** A head and shoulders. */
const PERSON = "M12 2.5a4.75 4.75 0 1 1 0 9.5 4.75 4.75 0 0 1 0-9.5zM3 21.5c0-4.4 4-7.5 9-7.5s9 3.1 9 7.5V22H3z";

/** A person, or a person struck through (the strike cut out of the figure so it reads at small sizes). */
export function PersonIcon({ slashed, size = 22 }: { slashed?: boolean; size?: number }) {
  const mask = `person-slash-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      {slashed ? (
        <>
          <mask id={mask}>
            <rect width="24" height="24" fill="#fff" />
            <path d="M2 2L22 22" stroke="#000" strokeWidth="5" />
          </mask>
          <path d={PERSON} mask={`url(#${mask})`} />
          <path d="M2.5 2.5L21.5 21.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : (
        <path d={PERSON} />
      )}
    </svg>
  );
}

export function WishTargetButton({ target, active, disabled, title, onPick }: { target: WishTarget; active: boolean; disabled?: boolean; title: string; onPick: () => void }) {
  return (
    <button type="button" className={`os-logo${active ? " active" : ""}`} aria-pressed={active} aria-label={title} title={title} disabled={disabled} onClick={onPick}>
      {target === "me" || target === "not-me" ? (
        <PersonIcon slashed={target === "not-me"} />
      ) : (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
          <path d={target === "mac" ? APPLE : WINDOWS} />
        </svg>
      )}
    </button>
  );
}
