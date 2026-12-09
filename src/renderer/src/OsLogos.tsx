// The Apple and Windows logos of the Add-a-wish "Runs on" picker: inline SVG in currentColor, so no asset
// files and nothing OS-specific.
import type { WishOs } from "../../shared/wishpick.ts";

const APPLE =
  "M16.37 1.43c0 1.14-.46 2.22-1.2 3-.8.86-2.1 1.52-3.16 1.43-.13-1.1.41-2.25 1.16-3 .83-.84 2.2-1.46 3.2-1.43zM20.5 17.2c-.55 1.27-.81 1.84-1.52 2.96-.99 1.57-2.39 3.52-4.12 3.54-1.54.02-1.94-1-4.03-.99-2.09.01-2.53 1.01-4.07.99-1.73-.02-3.05-1.78-4.04-3.35C-.1 15.9-.4 10.8 1.3 8.2c1.2-1.84 3.1-2.92 4.88-2.92 1.81 0 2.95 1 4.45 1 1.45 0 2.33-1 4.43-1 1.58 0 3.26.86 4.46 2.35-3.92 2.15-3.28 7.75.98 9.57z";

export function OsLogo({ os, active, disabled, onPick }: { os: WishOs; active: boolean; disabled?: boolean; onPick: () => void }) {
  const title = os === "mac" ? "Needs a Mac" : "Needs Windows";
  return (
    <button type="button" className={`os-logo${active ? " active" : ""}`} aria-pressed={active} aria-label={title} title={title} disabled={disabled} onClick={onPick}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
        {os === "mac" ? <path d={APPLE} /> : <path d="M1 3.5l9.5-1.3v9.2H1zM11.7 2l11.3-1.6v11H11.7zM1 12.6h9.5v9.2L1 20.5zM11.7 12.6H23v11l-11.3-1.6z" />}
      </svg>
    </button>
  );
}
