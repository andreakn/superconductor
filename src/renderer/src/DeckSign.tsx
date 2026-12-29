// A sign as on the Stream Deck's control keys, in the window (its setup and its settings).
import { createElement } from "react";
import type { DeckSign } from "../../shared/deck.ts";
import { signNodes } from "../../shared/instruments.ts";

export function Sign({ name, color }: { name: DeckSign; color?: string }) {
  return (
    <svg viewBox="0 0 24 24" className="deck-sign" aria-hidden="true" style={color ? { color } : undefined}>
      {signNodes(name).map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
    </svg>
  );
}
