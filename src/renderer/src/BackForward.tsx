// The ‹ › buttons at the start of the sidebar's icon row: back and forward through the places the window has shown.
import { places, useCanGo } from "./viewHistory.ts";

const mac = window.navigator.platform.toLowerCase().includes("mac");
const KEYS = mac ? { back: "Cmd+[", forward: "Cmd+]" } : { back: "Alt+←", forward: "Alt+→" };

export function BackForward() {
  const can = useCanGo();
  return (
    <span className="back-forward">
      <button className="brand-icon" disabled={!can.back} title={`Back to where you were (${KEYS.back})`} aria-label="Back" onClick={() => places.go(-1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </button>
      <button className="brand-icon" disabled={!can.forward} title={`Forward again (${KEYS.forward})`} aria-label="Forward" onClick={() => places.go(1)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M9 5l7 7-7 7" />
        </svg>
      </button>
    </span>
  );
}
