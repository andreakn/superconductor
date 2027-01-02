// The orchestra shown: a dropdown above the halls that keeps the left pane's tabs and the Board to one orchestra's
// features, chats and wishes, with those in none. It is the Stream Deck's Orchestra key too: the main process holds
// the one choice (core/deck.ts), so either changes both.
import { useEffect, useState } from "react";
import type { DeckStatus } from "../../shared/deck.ts";
import { tintColor } from "../../shared/instruments.ts";
import { linesOf } from "../../shared/lines.ts";
import type { Feature } from "../../shared/types.ts";
import { Sign } from "./DeckSign.tsx";

const api = window.superconductor;
type Shown = Pick<DeckStatus, "orchestra" | "looks">;

/** The choice, and how to change it. `here`: this instance's own features are shown; a peer's, or a browser's, are never filtered. */
export function useOrchestra(here: boolean) {
  const [s, setS] = useState<Shown>({ looks: [] });
  // Only what is used here: the deck says every change of its own, and App would render at each.
  const take = ({ orchestra, looks }: DeckStatus) =>
    setS((was) => (was.orchestra === orchestra && JSON.stringify(was.looks) === JSON.stringify(looks) ? was : { ...(orchestra ? { orchestra } : {}), looks }));
  useEffect(() => {
    if (api.browser) return;
    const off = api.onDeckChanged(take);
    void api.deckStatus().then(take);
    return off;
  }, []);
  return { name: here ? s.orchestra : undefined, looks: s.looks, pick: (name: string | null) => void api.deckOrchestra(name).then(take) };
}
type Orchestra = ReturnType<typeof useOrchestra>;

/** The dropdown; not there while nothing live would be left out by it. */
export function OrchestraSwitcher({ orchestra, features, wants }: { orchestra: Orchestra; features: Feature[]; wants: (f: Feature) => boolean }) {
  const [open, setOpen] = useState(false);
  const { name, looks } = orchestra;
  // The one shown stays in the list when its last feature ended, or when it only plays in another hall.
  const names = linesOf([...features, ...(name ? [{ line: name }] : [])]);
  if (names.length < 2 && !name) return null;
  const waiting = features.filter((f) => f.line && wants(f));
  const hidden = name ? waiting.filter((f) => f.line !== name).length : 0;
  const sign = (n: string | undefined) => {
    const look = looks.find((l) => l.name === n);
    return <Sign name={look ? `i:${look.instrument}` : "clef-treble"} color={tintColor(look)} />;
  };
  const pick = (n: string | null) => {
    setOpen(false);
    orchestra.pick(n);
  };
  const option = (n: string | undefined, label: string) => {
    const count = n ? waiting.filter((f) => f.line === n).length : 0;
    return (
      <button key={label} className={`radio-option${n === name ? " hall-active" : ""}`} onClick={() => pick(n ?? null)}>
        <span className="hall-check">{n === name ? "✓" : ""}</span>
        {sign(n)}
        <span className="radio-option-text">
          <b>{label}</b>
        </span>
        {count > 0 && (
          <span className="wants-ind" title={`${count} waiting for you`}>
            {count}
          </span>
        )}
      </button>
    );
  };
  return (
    <span className="radio-switch orchestra-switch">
      <button
        className="radio-switch-button"
        onClick={() => setOpen(!open)}
        title={`The orchestra shown: its features, chats and wishes, and those in no orchestra. The Stream Deck shows the same one.${hidden ? `\nWaiting for you in other orchestras: ${hidden}.` : ""}`}
      >
        {sign(name)} <span className="radio-switch-name">{name ?? "All orchestras"}</span> {hidden > 0 && <span className="wants-ind">{hidden}</span>} ▾
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover radio-popover">
            {option(undefined, "All orchestras")}
            {names.map((n) => option(n, n))}
          </div>
        </>
      )}
    </span>
  );
}

/** In a tab the filter left empty: why, and the way out. */
export function OthersHidden({ orchestra, shown, all, what }: { orchestra: Orchestra; shown: number; all: number; what: string }) {
  if (!orchestra.name || shown || !all) return null;
  return (
    <p className="muted small others-hidden">
      No {what} in {orchestra.name}.{" "}
      <button className="link" onClick={() => orchestra.pick(null)}>
        Show all orchestras
      </button>
    </p>
  );
}
