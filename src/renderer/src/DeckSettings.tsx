// Configure → Stream Deck: take over the decks on USB, open one on screen, and how the keys are dealt out. Applied at once.
import { useEffect, useState } from "react";
import type { DeckSettings as Settings, DeckStatus } from "../../shared/deck.ts";
import { infoEvery, type InfoStatus } from "../../shared/deckinfo.ts";
import { changeLook, INSTRUMENTS, type OrchestraLook, type TintId, TINTS, tintColor } from "../../shared/instruments.ts";
import { dispatch } from "./commands.ts";
import { Sign } from "./DeckSign.tsx";
import { askConfirm, tell } from "./Dialog.tsx";

const api = window.superconductor;
/** Without it a Linux user may not open the device (the site's page says where it goes). */
const UDEV = 'SUBSYSTEM=="hidraw", ATTRS{idVendor}=="0fd9", MODE="0660", TAG+="uaccess"';

/** The user's scripts for the touch-screen: what is there, what each said last, and what went wrong. */
function InfoSettings() {
  const [i, setI] = useState<InfoStatus | null>(null);
  useEffect(() => {
    const ask = () => void api.deckInfo().then(setI);
    const off = api.onDeckChanged(ask);
    // Files come and go without a word.
    const t = setInterval(ask, 5_000);
    ask();
    return () => {
      off();
      clearInterval(t);
    };
  }, []);
  if (!i) return null;
  const open = () => void api.deckInfoOpen().then(setI, (e: Error) => tell(e.message));
  return (
    <>
      <h3>Info scripts</h3>
      <p className="muted">
        Scripts of yours that find something out every so often (errors in the logs, the length of a queue) and show it on the deck's touch-screen, or on a key. A file's name says how often it runs: <code>prod-errors.30s.sh</code>. It prints a value, or JSON with a label,
        a state, a page to open when it is touched, and how wide it is; the README in the folder says it all, for you or an agent.
      </p>
      <div className="row">
        <button onClick={open}>{i.made ? "Open the folder" : "Make the folder, with an example"}</button>
        <code className="muted small">{i.dir}</code>
      </div>
      {i.made && (
        <ul className="deck-list deck-scripts">
          {i.scripts.length === 0 && <li className="muted">No scripts in it yet.</li>}
          {i.scripts.map((s) => (
            <li key={s.file}>
              <span>
                <b>{s.file}</b> <span className="muted">every {infoEvery(s.everyMs)}</span>{" "}
                <button className="link" disabled={s.running} onClick={() => void api.deckInfoRun(s.file).then(setI)}>
                  {s.running ? "Running…" : "Run now"}
                </button>
              </span>
              {s.error ? (
                <span className="del small">{s.error}</span>
              ) : (
                <span className="muted small">{s.at === undefined ? "Not run yet: scripts run while a deck is in use." : s.blocks.length ? s.blocks.map((b) => `${b.label}: ${b.value}`).join(" · ") : "It printed nothing."}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Each orchestra's instrument on its key, and the tint the keys get while the deck is on it. */
function Looks({ looks, set }: { looks: OrchestraLook[]; set: (looks: OrchestraLook[]) => void }) {
  if (!looks.length) return null;
  return (
    <>
      <h3>Orchestras</h3>
      <p className="muted">The instrument on the Orchestra key, and the faint tint of the keys while the deck is on that orchestra. An instrument another one has changes places with it.</p>
      <ul className="deck-looks">
        {[...looks].sort((a, b) => a.name.localeCompare(b.name)).map((l) => (
          <li key={l.name}>
            <Sign name={`i:${l.instrument}`} />
            <span className="deck-look-name">{l.name}</span>
            <select aria-label={`Instrument of ${l.name}`} value={l.instrument} onChange={(e) => set(changeLook(looks, l.name, { instrument: e.target.value }))}>
              {INSTRUMENTS.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.label}
                </option>
              ))}
            </select>
            <span className="deck-tint" style={{ background: tintColor(l) ?? "transparent" }} />
            <select aria-label={`Tint of ${l.name}`} value={l.tint} onChange={(e) => set(changeLook(looks, l.name, { tint: e.target.value as TintId }))}>
              {TINTS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </>
  );
}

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
      <Looks looks={s.looks} set={(looks) => set({ looks })} />
      <InfoSettings />
    </section>
  );
}
