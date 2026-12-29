// Configure → Stream Deck: take over the decks on USB, open one on screen, and how the keys are dealt out. Applied at once.
import { useEffect, useState } from "react";
import type { DeckSettings as Settings, DeckStatus } from "../../shared/deck.ts";
import { dispatch } from "./commands.ts";
import { askConfirm } from "./Dialog.tsx";

const api = window.superconductor;
/** Without it a Linux user may not open the device (the site's page says where it goes). */
const UDEV = 'SUBSYSTEM=="hidraw", ATTRS{idVendor}=="0fd9", MODE="0660", TAG+="uaccess"';

export function DeckSettings() {
  const [s, setS] = useState<DeckStatus | null>(null);
  useEffect(() => {
    const off = api.onDeckChanged(setS);
    void api.deckStatus().then(setS);
    return off;
  }, []);
  if (!s) return <section />;
  const set = (change: Partial<Settings>) => void api.deckSet(change).then(setS);
  return (
    <section className="deck-settings">
      <h2>Stream Deck</h2>
      <p className="muted">
        Every feature and chat on a key of its own, with its picture: the plate says which one it is, the colour around it how it is. A press opens it. Superconductor drives an Elgato Stream Deck itself, over USB; Elgato's own app is not needed, and must be closed
        while this is on.
      </p>
      <label className="check">
        <input type="checkbox" checked={s.usb} onChange={(e) => set({ usb: e.target.checked })} />
        <span>Use the Stream Decks plugged in to this machine</span>
      </label>
      {s.usb && (
        <ul className="deck-list">
          {s.decks.length === 0 && <li className="muted">None found. Plug one in: it is taken over by itself.</li>}
          {s.decks.map((d) => (
            <li key={d.id} className={d.problem ? "del" : ""}>
              {d.label}
              {d.problem ? `: ${d.problem}` : " is in use"}
            </li>
          ))}
          {s.linux && (
            <li className="muted small">
              Linux lets you use the deck only with a udev rule, e.g. in /etc/udev/rules.d/50-elgato.rules: <code>{UDEV}</code>
            </li>
          )}
        </ul>
      )}
      <div className="row">
        <button className="primary" onClick={() => dispatch("deckScreen:deck")}>
          Set up keys and dials…
        </button>
        <span className="muted small">What each key, dial and part of the strip is for.</span>
      </div>
      <div className="row">
        <button onClick={() => void api.deckShow()}>{s.shown ? "Show the deck on screen" : "Open a deck on screen"}</button>
        <span className="muted small">The same keys in a small window, in any deck's size: to try it, or to do without one.</span>
      </div>
      <label className="check">
        <input type="checkbox" checked={s.auto} onChange={(e) => set({ auto: e.target.checked })} />
        <span>
          New features and chats take the first free key <span className="muted">(not wishes worked unsupervised: Next opens those when they need you)</span>
        </span>
      </label>
      <label className="deck-light">
        Brightness
        <input type="range" min={10} max={100} step={5} value={s.brightness} onChange={(e) => setS({ ...s, brightness: Number(e.target.value) })} onPointerUp={(e) => set({ brightness: Number(e.currentTarget.value) })} onKeyUp={(e) => set({ brightness: Number(e.currentTarget.value) })} />
        <span className="muted">{s.brightness} %</span>
      </label>
      <p className="muted small">
        {s.onKeys} on keys. To move one, hold its key until a white frame shows, then press where it goes; on screen, drag it. A feature that ends leaves its key empty, and nothing else moves.{" "}
        <button
          className="link"
          onClick={async () => {
            if (await askConfirm("Deal every key out again? Features come first, then chats, in the order they were made. The places you chose are lost.")) await api.deckDeal();
          }}
        >
          Deal the keys out again…
        </button>
      </p>
    </section>
  );
}
