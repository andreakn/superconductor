// The radio station: Configure → System (the name, on or off, peers, failed attempts), the top-left switcher
// (this instance or a peer on the station), and a peer's read-only overview. Names are never shown back.
import { useEffect, useState } from "react";
import { useInstanceEpoch } from "./instance.ts";
import { normalizeStation, stationHint } from "../../shared/radio.ts";
import type { RadioStatus } from "../../shared/types.ts";

const api = window.superconductor;
type Peer = RadioStatus["peers"][number];

const STATE_TEXT: Record<Peer["state"], string> = {
  live: "live",
  "other-station": "not on your station",
  offline: "offline",
  blocked: "waiting after failed tries",
  "update-needed": "update needed (another version)",
};
const dotClass = (state: Peer["state"]) => (state === "live" ? "live" : state === "offline" ? "off" : "wait");
const ago = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "");

/** Configure → System: the radio station. The switch and the name save at once (the name stays encrypted here). */
export function RadioStation() {
  const [status, setStatus] = useState<RadioStatus | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [pagerUrl, setPagerUrl] = useState<string>();
  const [note, setNote] = useState<string>();
  const load = () => void api.radioStatus().then(setStatus);
  useEffect(() => {
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, []);
  if (!status) return null;
  const hint = name.trim() ? stationHint(name) : undefined;
  const saveName = () => {
    const n = normalizeStation(name);
    if (!n) return;
    void api.radioSetStation(status.enabled, n).then((s) => {
      setStatus(s);
      setName("");
      setNote("Name saved. Peers on the same station find this instance; the name itself is never shown or sent.");
    });
  };
  const pagerText = pagerUrl ?? status.pager?.url ?? "";
  const savePager = () =>
    void api.radioSetPager(pagerText).then((r) => {
      if (r.ok) {
        setStatus(r.value);
        setPagerUrl(undefined);
        setNote(pagerText.trim() ? "Pager address saved." : "Pager off.");
      } else setNote(r.error);
    });
  const toggle = (on: boolean) => void api.radioSetStation(on, null).then(setStatus);
  const addPeer = () => {
    if (!address.trim()) return;
    void api.radioAddPeer(address).then((r) => {
      if (r.ok) {
        setStatus(r.value);
        setAddress("");
        setNote(undefined);
      } else setNote(r.error);
    });
  };
  return (
    <section>
      <h2>Radio station</h2>
      <p className="muted">
        Superconductors on the same Tailscale network (or added by hand, also by their ether address) that know the same radio station find each other, and nothing else. The name is typed
        by hand, never published or sent: only a proof that both sides know it crosses the network. Off by default. Remote access must be on
        for others to reach this instance.
      </p>
      <label className="check">
        <input type="checkbox" checked={status.enabled} onChange={(e) => toggle(e.target.checked)} />
        On (at once{status.hasStation ? "" : ": set a name first"})
      </label>
      <div className="row remote-settings">
        <label>
          <span className="muted small">Station name {status.hasStation ? "(set: type to change it)" : "(not set)"}</span>
          <input
            type="text"
            data-no-speech
            autoComplete="off"
            spellCheck={false}
            placeholder={status.hasStation ? "••••••••" : "a short phrase"}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && saveName()}
          />
        </label>
        <button onClick={saveName} disabled={!normalizeStation(name)}>
          Save name
        </button>
      </div>
      {hint && <p className="del small">{hint}</p>}
      {note && <p className="muted small">{note}</p>}
      {status.enabled && !status.hasStation && <p className="del small">Radio is on but has no name: it finds no one until a name is saved.</p>}
      {status.unreadable && <p className="del small">The saved name cannot be read here (it was sealed with another keychain): type it again.</p>}
      {!status.listening && status.on && <p className="del small">Remote access is off: others cannot reach this instance. Turn it on above.</p>}
      {status.tailnetError && <p className="muted small">{status.tailnetError}</p>}

      {status.ether && (
        <p className="small">
          This instance on the ether: <code>{status.ether}</code>{" "}
          <button className="link" onClick={() => void navigator.clipboard.writeText(status.ether!)}>
            copy
          </button>
          <br />
          <span className="muted">Add it as a peer on the other instance (and its address here), with the same station name.</span>
        </p>
      )}
      <h3>Peers</h3>
      {status.peers.length === 0 && <p className="muted small">None found yet. Tailscale machines show up here; or add one by its address.</p>}
      {status.peers.length > 0 && (
        <ul className="doctor">
          {status.peers.map((p) => (
            <li key={p.id}>
              <span className={`radio-dot ${dotClass(p.state)}`} /> <b>{p.label ?? p.name}</b>{" "}
              <span className="muted small">
                {p.url ? `${p.address} · ether` : `${p.address}:${p.port}`} · {p.source === "tailnet" ? "Tailscale" : "added by hand"} · {STATE_TEXT[p.state]}
                {p.state === "live" && p.lastSeen ? ` · ${ago(p.lastSeen)}` : ""}
                {p.state === "blocked" && p.retryInMs ? ` · ${Math.ceil(p.retryInMs / 1000)} s` : ""}
              </span>{" "}
              {p.source === "manual" && (
                <button className="link" onClick={() => void api.radioRemovePeer(p.id).then(setStatus)}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="row remote-settings">
        <label>
          <span className="muted small">Add a peer by address (name or IP, optional :port), or another instance's ether address (https://…/c/…/)</span>
          <input type="text" style={{ width: "28em", maxWidth: "100%" }} autoComplete="off" spellCheck={false} placeholder="laptop, 100.100.1.5 or https://ether.example.com/c/…/" value={address} onChange={(e) => setAddress(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addPeer()} />
        </label>
        <button onClick={addPeer} disabled={!address.trim()}>
          Add
        </button>
      </div>

      <h3>Connected to this instance</h3>
      {status.connections.length === 0 && <p className="muted small">No one.</p>}
      {status.connections.length > 0 && (
        <ul className="doctor">
          {status.connections.map((c) => (
            <li key={c.peer}>
              <span className={`radio-dot ${c.viewing ? "live" : "off"}`} /> <b>{c.label ?? c.peer}</b>{" "}
              <span className="muted small">
                {c.label ? `${c.peer} · ` : ""}
                {c.viewing ? "viewing this instance now: what it does runs here" : "on the station, not viewing"} · since {ago(c.since)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h3>Pager</h3>
      <p className="muted small">
        When a chat here waits for you (a question or a permission request), say so at this address, so a phone can tell you. Sent: this
        instance&apos;s name and remote page address, and per waiting chat its feature, title and question, with a token derived from the station
        name (never the name itself). Every instance on the station that has the same address set reports there. Empty: off.
      </p>
      <div className="row remote-settings">
        <label>
          <span className="muted small">Pager address</span>
          <input type="text" data-no-speech style={{ width: "32em", maxWidth: "100%" }} autoComplete="off" spellCheck={false} placeholder="https://…" value={pagerText} onChange={(e) => setPagerUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && savePager()} />
        </label>
        <button onClick={savePager} disabled={pagerUrl === undefined}>
          Save
        </button>
      </div>
      {status.pager && !status.on && <p className="del small">The pager sends only while the radio is on with a name.</p>}
      {status.pager?.error && <p className="del small">{status.pager.error}</p>}
      {status.pager?.lastAt && !status.pager.error && <p className="muted small">Last report got through at {ago(status.pager.lastAt)}.</p>}

      {status.failures.length > 0 && (
        <>
          <h3>Failed attempts</h3>
          <p className="muted small">
            Attempts to reach this instance with a wrong or missing name, one line per caller. Instances on another station retry now and then; a
            caller you do not know is worth a look. After three, each caller waits longer before the next try.
          </p>
          <ul className="doctor">
            {status.failures.slice(0, 10).map((f) => (
              <li key={f.peer}>
                <b>{f.peer}</b>{" "}
                <span className="muted small">
                  {f.count} time{f.count === 1 ? "" : "s"}, last {ago(f.last)}
                  {f.count > 1 ? `, first ${ago(f.first)}` : ""} · {f.reason}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** An instance's name in the switcher: its host alone ("Superconductor on studio" → "studio"); peers still send the long form. */
const short = (label: string) => label.replace(/^Superconductor on /, "");

/** The top-left switcher: this instance, or a peer on the station (with a status dot each). */
export function RadioSwitcher({ selected, switchingTo, onSelect }: { selected: string | null; switchingTo?: string | null; onSelect: (id: string | null) => void }) {
  const [status, setStatus] = useState<RadioStatus | null>(null);
  const [open, setOpen] = useState(false);
  // Loaded again at once when the window shows another instance (`selected`, and `epoch` once the switch is done),
  // so the button never shows the instance left behind; then every few seconds.
  const epoch = useInstanceEpoch();
  useEffect(() => {
    let alive = true;
    const load = () => void api.radioStatus().then((s) => alive && setStatus(s), () => {});
    load();
    const t = setInterval(load, open ? 2000 : 6000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [open, selected, epoch]);
  if (!status) return null;
  // In a browser (Offstage's desktop layout) the page is the instance it shows, and the switcher is there only for peers.
  if (api.browser && !status.peers.length) return null;
  const shown = api.browser ? status.selected : selected;
  const current = status.peers.find((p) => p.id === shown);
  const label = short(current ? (current.label ?? current.name) : status.label);
  const dot = current ? dotClass(current.state) : status.on ? "live" : "off";
  // The instance being switched to, named while the switch is under way.
  const target = switchingTo === undefined ? undefined : switchingTo === null ? status.label : (status.peers.find((p) => p.id === switchingTo)?.label ?? status.peers.find((p) => p.id === switchingTo)?.name ?? switchingTo);
  // Who views this instance (status.connections are this instance's): shown on its button only while it is the one shown.
  const viewers = status.connections.filter((c) => c.viewing);
  const pick = (id: string | null) => {
    onSelect(id);
    setOpen(false);
  };
  return (
    <span className="radio-switch">
      <button className="radio-switch-button" onClick={() => setOpen(!open)} title="Choose the instance this window shows: this one, or a peer on your radio station">
        <span className={`radio-dot ${target === undefined ? dot : "wait"}`} />{" "}
        <span className="radio-switch-name">{target === undefined ? label : `${label} → ${short(target)}…`}</span>
        {!current && viewers.length > 0 && (
          <span className="radio-viewers" title={`Viewing this instance now (what they do runs here): ${viewers.map((v) => short(v.label ?? v.peer)).join(", ")}`}>
            👁 {viewers.length}
          </span>
        )}{" "}
        ▾
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover radio-popover">
            <button className="radio-option" onClick={() => pick(null)}>
              <span className={`radio-dot ${status.on ? "live" : "off"}`} />
              <span className="radio-option-text">
                <b>{short(status.label)}</b>
                <span className="muted small">{api.browser ? "paired with this device" : "this instance"}{status.on ? "" : " · radio off"}</span>
              </span>
              {viewers.length > 0 && <span className="radio-viewers">👁 {viewers.length}</span>}
            </button>
            {status.peers.map((p) => (
              // Only a live peer can be shown; the others are listed with why not.
              <button key={p.id} className="radio-option" disabled={p.state !== "live"} onClick={() => pick(p.id)} title={`${p.address}:${p.port}`}>
                <span className={`radio-dot ${dotClass(p.state)}`} />
                <span className="radio-option-text">
                  <b>{short(p.label ?? p.name)}</b>
                  <span className="muted small">
                    {STATE_TEXT[p.state]}{p.port ? ` · ${p.address}:${p.port}` : ""}
                  </span>
                </span>
              </button>
            ))}
            {status.peers.length === 0 && <span className="muted small">No peers yet: they appear here when they are on your radio station.</span>}
            {!status.on && <span className="muted small">Radio is off: set a station name in Configure → System.</span>}
            {viewers.length > 0 && (
              <span className="small">
                👁 Viewing this instance now: <b>{viewers.map((v) => short(v.label ?? v.peer)).join(", ")}</b>. What they do runs here.
              </span>
            )}
          </div>
        </>
      )}
    </span>
  );
}

