// One private Spotify playlist holding the songs the live features and chats are named after, kept up to date.
// The user's own Spotify app (its Client ID) signs in with the Authorization Code flow and PKCE, so there is no
// client secret; Spotify sends the browser back to a fixed loopback address (SPOTIFY_REDIRECT_URI), served for
// a few minutes by a Node http server on 127.0.0.1. Node's http and crypto only: the same on every OS.
// The refresh token is sealed in the config by the caller (saveAccount) and never reaches the window.
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { Song } from "../../shared/songs.ts";
import {
  PLAYLIST_DESCRIPTION,
  PLAYLIST_NAME,
  playlistSongs,
  SPOTIFY_REDIRECT_PATH,
  SPOTIFY_REDIRECT_PORT,
  SPOTIFY_REDIRECT_URI,
  SPOTIFY_SCOPES,
} from "../../shared/spotify.ts";
import type { SpotifyCache, SpotifySyncResult } from "../../shared/types.ts";
import { spotifyQuery } from "./trivia.ts";

const API = "https://api.spotify.com/v1";
const ACCOUNTS = "https://accounts.spotify.com";
/** Spotify takes at most 100 items per replace or add. */
const CHUNK = 100;

const base64url = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** PKCE's verifier (86 characters of base64url, within the 43–128 allowed) and its S256 challenge. */
export function pkcePair(random: (n: number) => Buffer = randomBytes): { verifier: string; challenge: string } {
  const verifier = base64url(random(64));
  return { verifier, challenge: pkceChallenge(verifier) };
}
export const pkceChallenge = (verifier: string) => base64url(createHash("sha256").update(verifier).digest());

/** Where the user signs in to Spotify and allows the playlist scopes. */
export function authorizeUrl(clientId: string, challenge: string, state: string): string {
  const q = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: SPOTIFY_REDIRECT_URI,
    code_challenge_method: "S256",
    code_challenge: challenge,
    scope: SPOTIFY_SCOPES,
    state,
  });
  return `${ACCOUNTS}/authorize?${q}`;
}

/** The account part of the config, read (the refresh token unsealed). */
export type SpotifyAccount = { clientId?: string; refreshToken?: string; playlistId?: string };

export type SpotifyDeps = {
  fetch: typeof fetch;
  account(): SpotifyAccount;
  /** Saves a change to the account (the caller seals the token): null removes, absent keeps. */
  /** A new refresh token is sealed with the keychain first, so its save may take a moment (awaited). */
  saveAccount(patch: { refreshToken?: string | null; playlistId?: string | null }): void | Promise<void>;
  cache(): SpotifyCache;
  saveCache(c: SpotifyCache): void;
  now?: () => number;
};

/** An error Spotify answered with: its status, and its message when it gave one. */
export class SpotifyError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Feature = { name: string; archived: boolean; createdAt: string };

export class Spotify {
  private access?: { token: string; expiresAt: number };
  private running?: Promise<SpotifySyncResult | null>;
  private again?: { features: () => Feature[]; force: boolean };
  connecting = false;
  private d: SpotifyDeps;

  constructor(d: SpotifyDeps) {
    this.d = d;
  }

  private now = () => (this.d.now ?? Date.now)();

  /** Whether a Spotify account is connected (a refresh token is saved). */
  connected(): boolean {
    return Boolean(this.d.account().refreshToken);
  }

  get syncing(): boolean {
    return Boolean(this.running);
  }

  /** Forgets the login (the playlist stays in Spotify, and is used again on the next Connect). */
  disconnect(): void {
    this.access = undefined;
    this.d.saveAccount({ refreshToken: null });
    const { lastUris: _u, lastPlaylistId: _p, last: _l, ...rest } = this.d.cache();
    this.d.saveCache(rest);
  }

  private async token(body: Record<string, string>): Promise<void> {
    const res = await this.d.fetch(`${ACCOUNTS}/api/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
    });
    const json = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
    if (!res.ok || !json.access_token) {
      if (json.error === "invalid_grant" && body.grant_type === "refresh_token") {
        // Revoked, expired (six months) or from another app: only a new Connect helps.
        this.d.saveAccount({ refreshToken: null });
        throw new SpotifyError(res.status, "Spotify no longer accepts the saved login: click Connect again.");
      }
      throw new SpotifyError(res.status, `Spotify sign-in failed: ${json.error_description ?? json.error ?? res.status}`);
    }
    this.access = { token: json.access_token, expiresAt: this.now() + (json.expires_in ?? 3600) * 1000 };
    // Spotify may rotate the refresh token: keep the new one (absent: the old one stays good).
    if (json.refresh_token) await this.d.saveAccount({ refreshToken: json.refresh_token });
  }

  /** Trades the code from the redirect for tokens, and saves the refresh token. */
  async exchange(code: string, verifier: string): Promise<void> {
    const clientId = this.d.account().clientId;
    if (!clientId) throw new Error("Paste your Spotify app's Client ID first.");
    await this.token({ grant_type: "authorization_code", code, redirect_uri: SPOTIFY_REDIRECT_URI, client_id: clientId, code_verifier: verifier });
  }

  /** A valid access token: the one held, or a new one from the refresh token (`fresh`: always a new one). */
  async accessToken(fresh = false): Promise<string> {
    if (!fresh && this.access && this.access.expiresAt - 60_000 > this.now()) return this.access.token;
    const { clientId, refreshToken } = this.d.account();
    if (!clientId || !refreshToken) throw new Error("Spotify is not connected.");
    await this.token({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId });
    return this.access!.token;
  }

  /** A Web API call (`what` names it in an error); a 401 gets a new access token and one more try. */
  private async api<T>(what: string, method: string, path: string, body?: unknown, retried = false): Promise<T> {
    const token = await this.accessToken(retried);
    const res = await this.d.fetch(`${API}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (res.status === 401 && !retried) return this.api(what, method, path, body, true);
    const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } | string };
    if (!res.ok) {
      const msg = typeof json.error === "string" ? json.error : json.error?.message;
      throw new SpotifyError(res.status, res.status === 429 ? "Spotify asks to slow down: try again in a minute." : `Spotify (${what}): ${msg ?? `HTTP ${res.status}`}`);
    }
    return json;
  }

  /** The song's track on Spotify (null: none), searched once per song and remembered in `tracks`. */
  async resolveTrack(song: Song, tracks: Record<string, string | null>): Promise<string | null> {
    if (song.slug in tracks) return tracks[song.slug];
    const q = spotifyQuery(song.slug) ?? song.title;
    // No `market`: the user's token already searches their country's catalog, and `market=from_token` asks for the
    // account's country, which the playlist scopes do not allow ("Insufficient client scope").
    const r = await this.api<{ tracks?: { items?: { uri?: string }[] } }>("searching for a song", "GET", `/search?${new URLSearchParams({ q, type: "track", limit: "1" })}`);
    const uri = r.tracks?.items?.[0]?.uri ?? null;
    tracks[song.slug] = uri;
    return uri;
  }

  private async createPlaylist(): Promise<string> {
    const p = await this.api<{ id?: string }>("making the playlist", "POST", "/me/playlists", { name: PLAYLIST_NAME, public: false, description: PLAYLIST_DESCRIPTION });
    if (!p.id) throw new Error("Spotify made no playlist.");
    this.d.saveAccount({ playlistId: p.id });
    return p.id;
  }

  /** The playlist's items replaced with `uris`: one replace of the first 100, then adds of 100 at a time. */
  private async replace(id: string, uris: string[]): Promise<void> {
    await this.api("filling the playlist", "PUT", `/playlists/${encodeURIComponent(id)}/items`, { uris: uris.slice(0, CHUNK) });
    for (let i = CHUNK; i < uris.length; i += CHUNK) await this.api("filling the playlist", "POST", `/playlists/${encodeURIComponent(id)}/items`, { uris: uris.slice(i, i + CHUNK) });
  }

  /**
   * Makes the playlist hold the live features' songs. Nothing is called when no account is connected, or
   * (unless `force`) when the tracks are those sent last time. One sync at a time: a call during one runs
   * once more after it, with the features as they are then.
   */
  sync(features: () => Feature[], force = false): Promise<SpotifySyncResult | null> {
    if (this.running) {
      this.again = { features, force: force || Boolean(this.again?.force) };
      return this.running;
    }
    const run = this.syncOnce(features(), force).finally(() => {
      this.running = undefined;
      const next = this.again;
      this.again = undefined;
      if (next) void this.sync(next.features, next.force);
    });
    this.running = run;
    return run;
  }

  private async syncOnce(features: Feature[], force: boolean): Promise<SpotifySyncResult | null> {
    const at = () => new Date(this.now()).toISOString();
    let connected: boolean;
    try {
      connected = this.connected();
    } catch (e) {
      // A login sealed with another keychain: say so, without calling Spotify.
      const failed: SpotifySyncResult = { at: at(), songs: 0, missing: 0, error: (e as Error).message };
      this.d.saveCache({ ...this.d.cache(), last: failed });
      return failed;
    }
    if (!connected) return null;
    const cache = this.d.cache();
    const tracks = { ...cache.tracks };
    try {
      const songs = playlistSongs(features);
      const uris: string[] = [];
      let missing = 0;
      try {
        for (const song of songs) {
          const uri = await this.resolveTrack(song, tracks);
          if (!uri) missing++;
          else if (!uris.includes(uri)) uris.push(uri);
        }
      } finally {
        // What was found is kept even when a later search fails.
        if (Object.keys(tracks).length !== Object.keys(cache.tracks).length) this.d.saveCache({ ...this.d.cache(), tracks });
      }
      const result: SpotifySyncResult = { at: at(), songs: uris.length, missing };
      let id = this.d.account().playlistId;
      const same = id && cache.lastPlaylistId === id && cache.lastUris?.length === uris.length && cache.lastUris.every((u, i) => u === uris[i]);
      if (same && !force) {
        const l = cache.last;
        if (!l || l.error || l.songs !== result.songs || l.missing !== result.missing) this.d.saveCache({ ...this.d.cache(), last: result });
        return result;
      }
      if (!id) id = await this.createPlaylist();
      try {
        await this.replace(id, uris);
      } catch (e) {
        // Gone (deleted for good) or not ours (another account connected): a new one.
        if (!(e instanceof SpotifyError) || (e.status !== 404 && e.status !== 403)) throw e;
        id = await this.createPlaylist();
        await this.replace(id, uris);
      }
      this.d.saveCache({ ...this.d.cache(), tracks, lastUris: uris, lastPlaylistId: id, last: result });
      return result;
    } catch (e) {
      const failed: SpotifySyncResult = { at: at(), songs: 0, missing: 0, error: (e as Error).message };
      this.d.saveCache({ ...this.d.cache(), last: failed });
      return failed;
    }
  }
}

/**
 * Signs in: opens Spotify's sign-in page in the browser and waits (up to `timeoutMs`) on the loopback address
 * for Spotify to send the browser back with a code, checks `state`, then trades the code for tokens.
 */
export async function connect(spotify: Spotify, clientId: string, open: (url: string) => Promise<void>, timeoutMs = 5 * 60_000): Promise<void> {
  const { verifier, challenge } = pkcePair();
  const state = base64url(randomBytes(16));
  const code = await new Promise<string>((resolve, reject) => {
    const page = (ok: boolean, text: string) =>
      `<!doctype html><meta charset="utf-8"><title>Superconductor</title><body style="font:16px system-ui;margin:3em"><h2>${ok ? "✓" : "✗"} ${text}</h2><p>You can close this tab.</p></body>`;
    // No keep-alive: nothing of the short-lived server is left open once it has answered.
    const HTML = { "content-type": "text/html; charset=utf-8", connection: "close" };
    let timer: NodeJS.Timeout;
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", SPOTIFY_REDIRECT_URI);
      if (url.pathname !== SPOTIFY_REDIRECT_PATH) {
        res.writeHead(404, { connection: "close" }).end();
        return;
      }
      const done = (ok: boolean, text: string) => {
        res.writeHead(ok ? 200 : 400, HTML).end(page(ok, text));
        clearTimeout(timer);
        server.close();
      };
      if (url.searchParams.get("state") !== state) {
        // Not our request: keep waiting for the real one.
        res.writeHead(400, HTML).end(page(false, "This sign-in was not started by Superconductor."));
        return;
      }
      const err = url.searchParams.get("error");
      const got = url.searchParams.get("code");
      if (err || !got) {
        done(false, "Spotify was not connected.");
        reject(new Error(err === "access_denied" ? "Spotify sign-in was cancelled." : `Spotify sign-in failed: ${err ?? "no code"}.`));
        return;
      }
      done(true, "Spotify is connected to Superconductor.");
      resolve(got);
    });
    server.on("error", (e: NodeJS.ErrnoException) =>
      reject(new Error(e.code === "EADDRINUSE" ? `Port ${SPOTIFY_REDIRECT_PORT} is in use, so Spotify cannot send you back: close what holds it and try again.` : e.message)),
    );
    timer = setTimeout(() => {
      server.close();
      reject(new Error("No answer from Spotify within 5 minutes: click Connect again."));
    }, timeoutMs);
    server.listen(SPOTIFY_REDIRECT_PORT, "127.0.0.1", () => {
      open(authorizeUrl(clientId, challenge, state)).catch((e: Error) => {
        clearTimeout(timer);
        server.close();
        reject(e);
      });
    });
  });
  await spotify.exchange(code, verifier);
}
