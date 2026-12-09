// Configure → Music & Jira → Spotify: one private playlist of the songs the live features and chats are named
// after, kept up to date by the main process (core/spotify.ts). Saved by its own buttons, not by Save.
import { useEffect, useState } from "react";
import { syncSummary } from "../../shared/spotify.ts";
import type { SpotifyStatus } from "../../shared/types.ts";

const api = window.superconductor;

export function SpotifyPlaylist() {
  const [status, setStatus] = useState<SpotifyStatus | null>(null);
  const [clientId, setClientId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const refresh = () =>
    api.spotifyStatus().then((s) => {
      setStatus(s);
      setClientId((c) => c || s.clientId || "");
      return s;
    });
  useEffect(() => void refresh(), []);
  // While a sync runs (one started by a change elsewhere, say), follow it.
  useEffect(() => {
    if (!status?.syncing) return;
    const t = setTimeout(() => void refresh(), 1000);
    return () => clearTimeout(t);
  }, [status]);
  if (!status) return null;

  async function run(label: string, fn: () => Promise<{ ok: true; value: unknown } | { ok: false; error: string }>) {
    setBusy(label);
    setError(null);
    const r = await fn();
    setBusy(null);
    if (!r.ok) setError(r.error);
    await refresh();
  }

  const last = status.last;
  return (
    <section>
      <h2>Spotify</h2>
      <p className="muted">
        One private playlist in your Spotify, “Superconductor — Now Playing”, with the songs your live features and chats are named after. It
        follows new and archived ones within a few seconds.
      </p>
      <p className="muted">
        It signs in through a Spotify app of your own: make one at{" "}
        <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noreferrer">
          developer.spotify.com/dashboard
        </a>{" "}
        (Web API), add the redirect URI below to it, and paste its Client ID here. No client secret is needed.
      </p>
      <div className="form">
        <label>
          <span>Client ID</span>
          <input value={clientId} placeholder="from your Spotify app's settings" spellCheck={false} onChange={(e) => setClientId(e.target.value)} />
        </label>
        <label>
          <span>Redirect URI</span>
          <div className="row">
            <code>{status.redirectUri}</code>
            <button
              className="link"
              onClick={() => {
                void navigator.clipboard.writeText(status.redirectUri);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? "copied" : "copy"}
            </button>
          </div>
        </label>
      </div>
      <div className="row">
        {status.connected ? (
          <>
            <span className="add">✓ Connected</span>
            <button disabled={Boolean(busy) || status.syncing} onClick={() => void run("sync", api.spotifySync)}>
              {busy === "sync" || status.syncing ? "Syncing…" : "Sync now"}
            </button>
            <button disabled={!status.playlistId} onClick={() => void run("open", api.spotifyOpen)}>
              Open playlist
            </button>
            <button className="link" disabled={Boolean(busy)} onClick={() => void run("disconnect", api.spotifyDisconnect)}>
              Disconnect
            </button>
          </>
        ) : (
          <>
            <span className="muted">Not connected</span>
            <button disabled={!clientId.trim() || Boolean(busy) || status.connecting} onClick={() => void run("connect", () => api.spotifyConnect(clientId.trim()))}>
              {busy === "connect" || status.connecting ? "Waiting for Spotify in the browser…" : "Connect"}
            </button>
          </>
        )}
      </div>
      {status.connected && clientId.trim() && status.clientId && clientId.trim() !== status.clientId && (
        <p className="muted">A new Client ID is used after Disconnect and Connect.</p>
      )}
      {error && <p className="del">✗ {error}</p>}
      {last && !error && (
        <p className={last.error ? "del" : "muted"}>
          {last.error ? `✗ Last sync failed: ${last.error}` : `Last sync: ${syncSummary(last)}`} · {new Date(last.at).toLocaleString()}
        </p>
      )}
    </section>
  );
}
