// Configure → System → Remote access: this Superconductor on a phone or another computer.
import { useEffect, useState } from "react";
import type { ConfigInput, RemoteBindChoice, RemoteStatus } from "../../shared/types.ts";
import { askConfirm } from "./Dialog.tsx";

const api = window.superconductor;

export function RemoteAccess({ form, setForm }: { form: ConfigInput; setForm: (f: ConfigInput) => void }) {
  const r = form.remote ?? {};
  const set = (patch: Partial<NonNullable<ConfigInput["remote"]>>) => setForm({ ...form, remote: { ...r, ...patch } });
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  const [now, setNow] = useState(Date.now());
  const load = () => void api.remoteStatus().then(setStatus);
  useEffect(() => {
    load();
    const t = setInterval(() => (setNow(Date.now()), load()), 3000);
    return () => clearInterval(t);
  }, []);
  const bind = r.bind ?? "tailscale";
  return (
    <section>
      <h2>Remote access</h2>
      <p className="muted">
        Use this Superconductor from your phone or another computer: see which chats need you, answer their questions and permission
        requests, send messages, stop a chat. Whoever gets in can drive your agents (which run commands on this machine), so only paired
        devices get in.
      </p>
      <label className="check">
        <input type="checkbox" checked={Boolean(status?.enabled)} onChange={(e) => void api.remoteSetEnabled(e.target.checked).then(setStatus)} />
        On (at once; also the 📡 switch in the sidebar). Where it listens applies when you save.
      </label>
      <div className="row remote-settings">
        <label>
          <span className="muted small">Listen on</span>
          <select value={bind} onChange={(e) => set({ bind: e.target.value as RemoteBindChoice })}>
            <option value="tailscale">Tailscale ({status?.addresses.tailscale ?? "not running here"}): encrypted, reachable away from home</option>
            <option value="lan">Local network ({status?.addresses.lan ?? "none"}): plain HTTP, only at home</option>
            <option value="ether">Ether (Cloudflare relay, works beside work VPNs): outbound HTTPS only</option>
          </select>
        </label>
        {bind === "ether" ? (
          <label>
            <span className="muted small">Relay</span>
            <input style={{ width: "20em" }} value={r.etherUrl ?? ""} placeholder="https://ether.your-subdomain.workers.dev" onChange={(e) => set({ etherUrl: e.target.value || undefined })} />
          </label>
        ) : (
          <label>
            <span className="muted small">Port</span>
            <input type="number" min={1024} max={65535} value={r.port ?? 7744} onChange={(e) => set({ port: Number(e.target.value) || undefined })} />
          </label>
        )}
      </div>
      {bind === "lan" && <p className="del small">On the local network the page is plain HTTP: others on the same Wi-Fi could read what passes. Tailscale avoids that.</p>}
      {bind === "ether" && (
        <p className="muted small">
          This instance keeps one outbound connection to the relay; phones and other instances reach it at its own address there. Only this
          instance's key can serve that address, and the relay answers anything else with a plain 404. The radio stays end-to-end encrypted;
          the page itself is decrypted at Cloudflare's edge, as for any site behind it. There is no shared relay: deploy your own from the
          repo's ether/ folder (its README takes a few minutes on Cloudflare's free plan) and enter its address.
        </p>
      )}
      {status?.error && <p className="del">✗ {status.error}</p>}
      {status?.ether && <EtherState ether={status.ether} />}
      {status?.url && (
        <div className="remote-on">
          <p>
            <span className={status.ether && status.ether.state !== "live" ? "del" : "add"}>●</span> Open <code>{status.url}</code> on your phone (bookmark it, or add it to the home screen).{" "}
            <button className="link" onClick={() => void navigator.clipboard.writeText(status.url!)}>
              copy
            </button>
          </p>
          <RemoteQr url={status.url} />
        </div>
      )}
      {status && status.devices.length > 0 && (
        <ul className="doctor">
          {status.devices.map((d) => (
            <li key={d.id}>
              <b>{d.name}</b> <span className="muted small">paired {d.createdAt.slice(0, 10)}{d.lastSeen ? `, last seen ${d.lastSeen.slice(0, 16).replace("T", " ")}` : ""}</span>{" "}
              <button className="link" onClick={() => void askConfirm(`Revoke ${d.name}? It will have to be paired again.`).then((ok) => void (ok && api.remoteRevoke(d.id).then(load)))}>
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The relay connection, while on ether. */
export function EtherState({ ether }: { ether: NonNullable<RemoteStatus["ether"]> }) {
  if (ether.state === "live") return <p className="small"><span className="add">●</span> Connected to the relay.</p>;
  if (ether.error) return <p className="del small">✗ Relay: {ether.error} Trying again…</p>;
  return <p className="muted small">Connecting to the relay…</p>;
}

/**
 * The sidebar's remote-access switch: off, on (and how many pages are open), or a problem. A click opens a
 * small panel with the switch, the address, pairing, and the way to the settings.
 */
export function RemoteIndicator({ onSettings }: { onSettings: () => void }) {
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const load = () => void api.remoteStatus().then(setStatus);
    load();
    const t = setInterval(() => (setNow(Date.now()), load()), open ? 2000 : 8000);
    return () => clearInterval(t);
  }, [open]);
  if (!status) return null;
  // On ether, a relay that cannot be reached is a problem too (it keeps trying).
  const relayDown = status.ether && status.ether.state !== "live" && status.ether.error;
  const state = !status.enabled ? "off" : status.error || !status.url || relayDown ? "error" : "on";
  const toggle = async (on: boolean) => {
    setBusy(true);
    setStatus(await api.remoteSetEnabled(on));
    setBusy(false);
  };
  return (
    <span className="info-wrap remote-indicator">
      <button
        className={`link remote-${state}`}
        title={state === "on" ? `Remote access is on: ${status.url}${status.open ? ` (${status.open} open)` : ""}` : state === "error" ? `Remote access: ${status.error ?? (relayDown ? `relay: ${status.ether!.error}` : "not running")}` : "Remote access is off"}
        onClick={() => setOpen(!open)}
      >
        <span className="remote-dot" /> 📡{state === "on" && status.open > 0 ? ` ${status.open}` : ""}
      </button>
      {open && (
        <>
          <div className="popover-backdrop" onClick={() => setOpen(false)} />
          <div className="popover remote-popover">
            <label className="check">
              <input type="checkbox" checked={status.enabled} disabled={busy} onChange={(e) => void toggle(e.target.checked)} />
              <b>Remote access</b>
            </label>
            {state === "off" && <span className="muted small">Off: nothing listens. On: your phone (paired) can follow and answer your chats.</span>}
            {state === "error" && <span className="del small">{status.error ?? (relayDown ? `Relay: ${status.ether!.error}` : "Not running.")}</span>}
            {state === "on" && (
              <>
                <span className="small">
                  <code>{status.url}</code>{" "}
                  <button className="link" onClick={() => void navigator.clipboard.writeText(status.url!)}>
                    copy
                  </button>
                </span>
                <span className="muted small">
                  {status.bind === "tailscale" ? "Over Tailscale" : status.bind === "ether" ? (status.ether?.state === "live" ? "Over the ether relay" : "Ether: connecting to the relay…") : "On the local network (plain HTTP)"} · {status.devices.length} paired device{status.devices.length === 1 ? "" : "s"}
                  {status.open ? ` · ${status.open} open now` : ""}
                </span>
                <RemoteQr url={status.url!} />
              </>
            )}
            <button
              className="link small"
              onClick={() => {
                setOpen(false);
                onSettings();
              }}
            >
              Settings…
            </button>
          </div>
        </>
      )}
    </span>
  );
}

/**
 * The QR code to scan with the phone's camera: the page's address, or after "Pair a device" the address
 * with a one-time code that pairs the phone on opening (5 minutes, once).
 */
export function RemoteQr({ url }: { url: string }) {
  const [plain, setPlain] = useState<{ link: string; qr: string } | null>(null);
  const [pairing, setPairing] = useState<{ code: string; expiresAt: string; qr: string } | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => void api.remoteQr().then(setPlain), [url]);
  useEffect(() => {
    if (!pairing) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [pairing]);
  const left = pairing ? Math.max(0, Math.floor((Date.parse(pairing.expiresAt) - now) / 1000)) : 0;
  const live = pairing && left > 0;
  return (
    <div className="remote-qr">
      {(live ? pairing.qr : plain?.qr) && <img src={live ? pairing.qr : plain!.qr} alt="QR code for the phone" />}
      <div className="remote-qr-text">
        {live ? (
          <>
            <b>Scan with the phone's camera</b>
            <span className="muted small">It opens the page and pairs the phone. Works once, for {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} more.</span>
            <span className="muted small">
              Or type the code <b className="pair-code">{pairing.code}</b>
            </span>
          </>
        ) : (
          <>
            <span className="muted small">Scan to open the page (paired phones). A new phone:</span>
            <button onClick={() => void api.remotePairQr().then((p) => p && setPairing(p))}>Pair a device</button>
          </>
        )}
      </div>
    </div>
  );
}
