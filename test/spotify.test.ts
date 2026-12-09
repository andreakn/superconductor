// The Spotify playlist: which songs go in it, PKCE, the login kept sealed, and Spotify's API as called (fetch mocked).
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { applyConfigInput, configView, type SecretCodec, setSpotify, spotifyRefreshToken } from "../src/main/core/config.ts";
import { authorizeUrl, connect, pkceChallenge, pkcePair, Spotify, type SpotifyAccount } from "../src/main/core/spotify.ts";
import { SONGS } from "../src/shared/songs.ts";
import { playlistSongs, playlistUrl, SPOTIFY_REDIRECT_URI, syncSummary } from "../src/shared/spotify.ts";
import type { LocalConfig, SpotifyCache } from "../src/shared/types.ts";

const ours: SecretCodec = { canEncrypt: true, encrypt: (s) => `ours:${s}`, decrypt: (s) => s.replace(/^ours:/, "") };

const f = (name: string, createdAt: string, extra: { archived?: boolean; kind?: "chat" } = {}) => ({ name, createdAt, archived: false, ...extra });

test("the playlist holds the live features' and chats' songs, oldest first, each once", () => {
  const songs = playlistSongs([
    f("take-five", "2026-03-01"),
    f("autumn-leaves", "2026-01-01"),
    f("so-what", "2026-02-01", { archived: true }),
    f("fly-me-to-the-moon", "2026-04-01", { kind: "chat" }),
    f("autumn-leaves-2", "2026-05-01"),
    f("not-a-song-at-all-xyz", "2026-06-01"),
  ]);
  assert.deepEqual(
    songs.map((s) => s.slug),
    ["autumn-leaves", "take-five", "fly-me-to-the-moon"],
  );
  assert.equal(playlistUrl("abc", true), "spotify:playlist:abc");
  assert.equal(playlistUrl("abc", false), "https://open.spotify.com/playlist/abc");
  assert.equal(syncSummary({ songs: 12, missing: 2 }), "12 songs, 2 not found");
  assert.equal(syncSummary({ songs: 1, missing: 0 }), "1 song");
});

test("PKCE: the challenge is the base64url SHA-256 of the verifier", () => {
  const { verifier, challenge } = pkcePair();
  assert.match(verifier, /^[A-Za-z0-9_-]{43,128}$/);
  const expected = createHash("sha256").update(verifier).digest("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  assert.equal(challenge, expected);
  // RFC 7636's example.
  assert.equal(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  const url = new URL(authorizeUrl("cid", challenge, "st"));
  assert.equal(url.origin + url.pathname, "https://accounts.spotify.com/authorize");
  assert.equal(url.searchParams.get("redirect_uri"), SPOTIFY_REDIRECT_URI);
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("scope"), "playlist-modify-private playlist-read-private");
  assert.match(SPOTIFY_REDIRECT_URI, /^http:\/\/127\.0\.0\.1:\d+\//);
});

test("the refresh token is sealed and never reaches the window; the form never saves Spotify", () => {
  let c: LocalConfig = setSpotify({}, { clientId: " cid ", refreshToken: "R-SECRET" }, ours);
  assert.deepEqual(c.spotify, { clientId: "cid", refreshToken: { enc: "ours:R-SECRET" } });
  assert.equal(spotifyRefreshToken(c.spotify, ours), "R-SECRET");
  c = setSpotify(c, { playlistId: "P1" }, ours);
  const view = configView(c, ours);
  assert.deepEqual(view.spotify, { clientId: "cid", playlistId: "P1", connected: true });
  assert.ok(!JSON.stringify(view).includes("R-SECRET"));
  assert.ok(!JSON.stringify(view).includes("ours:"));
  // Disconnecting clears the token and keeps the rest.
  assert.deepEqual(setSpotify(c, { refreshToken: null }, ours).spotify, { clientId: "cid", playlistId: "P1" });
  // A Save from the form (which holds the view) does not write it.
  const saved = applyConfigInput(c, { ...view } as Parameters<typeof applyConfigInput>[1], ours);
  assert.equal(saved.spotify, undefined);
});

/** A fake Spotify: searches answer from `catalog`, playlists live in `playlists`; every call is logged. */
function fake(opts: { catalog?: Record<string, string>; expireFirstToken?: boolean } = {}) {
  const calls: { method: string; path: string; body?: unknown }[] = [];
  const playlists = new Map<string, string[]>();
  let tokens = 0;
  let next = 1;
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" && init.body.startsWith("{") ? JSON.parse(init.body) : init?.body ? String(init.body) : undefined;
    calls.push({ method, path: url.pathname + url.search, body });
    if (url.host === "accounts.spotify.com") {
      tokens++;
      return json(200, { access_token: `A${tokens}`, expires_in: 3600, ...(tokens === 2 ? { refresh_token: "R2" } : {}) });
    }
    const auth = new Headers(init?.headers).get("authorization");
    if (opts.expireFirstToken && auth === "Bearer A1") return json(401, { error: { status: 401, message: "The access token expired" } });
    if (url.pathname === "/v1/search") {
      // As the real one: the account's country needs a scope the playlist app does not ask for.
      if (url.searchParams.get("market") === "from_token") return json(403, { error: { status: 403, message: "Insufficient client scope" } });
      const q = url.searchParams.get("q") ?? "";
      const hit = Object.entries(opts.catalog ?? {}).find(([k]) => q.toLowerCase().startsWith(k));
      return json(200, { tracks: { items: hit ? [{ uri: hit[1] }] : [] } });
    }
    if (method === "POST" && url.pathname === "/v1/me/playlists") {
      const id = `P${next++}`;
      playlists.set(id, []);
      return json(201, { id });
    }
    const m = url.pathname.match(/^\/v1\/playlists\/([^/]+)\/items$/);
    if (m) {
      const list = playlists.get(m[1]);
      if (!list) return json(404, { error: { status: 404, message: "Not found." } });
      const uris = (body as { uris: string[] }).uris;
      if (method === "PUT") playlists.set(m[1], [...uris]);
      else list.push(...uris);
      return json(method === "PUT" ? 200 : 201, { snapshot_id: "s" });
    }
    return json(404, { error: { status: 404, message: `No route ${method} ${url.pathname}` } });
  }) as typeof fetch;
  return { calls, playlists, fetchFn };
}

function client(fetchFn: typeof fetch, account: SpotifyAccount = { clientId: "cid", refreshToken: "R1" }) {
  const state = { account: { ...account }, cache: { tracks: {} } as SpotifyCache };
  const spotify = new Spotify({
    fetch: fetchFn,
    account: () => state.account,
    saveAccount: (p) => {
      if (p.refreshToken !== undefined) state.account.refreshToken = p.refreshToken ?? undefined;
      if (p.playlistId !== undefined) state.account.playlistId = p.playlistId ?? undefined;
    },
    cache: () => state.cache,
    saveCache: (c) => {
      state.cache = c;
    },
  });
  return { spotify, state };
}

const catalog = { "autumn leaves": "spotify:track:autumn", "take five": "spotify:track:five", "so what": "spotify:track:sowhat" };

test("sync makes the playlist, fills it, does nothing when nothing changed, and follows an archive", async () => {
  const sp = fake({ catalog });
  const { spotify, state } = client(sp.fetchFn);
  const features = [f("autumn-leaves", "2026-01-01"), f("take-five", "2026-02-01"), f("so-what", "2026-03-01")];
  const r1 = await spotify.sync(() => features);
  assert.deepEqual(r1 && { songs: r1.songs, missing: r1.missing, error: r1.error }, { songs: 3, missing: 0, error: undefined });
  assert.equal(state.account.playlistId, "P1");
  assert.deepEqual(sp.playlists.get("P1"), ["spotify:track:autumn", "spotify:track:five", "spotify:track:sowhat"]);
  const create = sp.calls.find((c) => c.path === "/v1/me/playlists");
  assert.deepEqual(create?.body, { name: "Superconductor — Now Playing", public: false, description: (create?.body as { description: string }).description });
  // A rotated refresh token is kept.
  assert.equal(state.account.refreshToken, "R1");

  const before = sp.calls.length;
  await spotify.sync(() => features);
  assert.equal(sp.calls.length, before, "nothing changed: no calls at all");

  features[1].archived = true;
  await spotify.sync(() => features);
  const after = sp.calls.slice(before);
  assert.deepEqual(
    after.map((c) => `${c.method} ${c.path}`),
    ["PUT /v1/playlists/P1/items"],
  );
  assert.deepEqual(sp.playlists.get("P1"), ["spotify:track:autumn", "spotify:track:sowhat"]);
});

test("a song Spotify has no track for is skipped and not searched again", async () => {
  const sp = fake({ catalog });
  const { spotify, state } = client(sp.fetchFn);
  const features = [f("autumn-leaves", "2026-01-01"), f("fly-me-to-the-moon", "2026-02-01")];
  const r = await spotify.sync(() => features);
  assert.equal(r?.songs, 1);
  assert.equal(r?.missing, 1);
  assert.equal(state.cache.tracks["fly-me-to-the-moon"], null);
  await spotify.sync(() => features, true);
  const searches = sp.calls.filter((c) => c.path.startsWith("/v1/search"));
  assert.equal(searches.length, 2, "each song searched once");
  assert.ok(searches.every((c) => new URL(`https://x${c.path}`).searchParams.get("limit") === "1"));
});

test("a 401 refreshes the token once and retries; a gone playlist is made again", async () => {
  const sp = fake({ catalog, expireFirstToken: true });
  const { spotify, state } = client(sp.fetchFn, { clientId: "cid", refreshToken: "R1", playlistId: "GONE" });
  const r = await spotify.sync(() => [f("autumn-leaves", "2026-01-01")]);
  assert.equal(r?.error, undefined);
  const tokenCalls = sp.calls.filter((c) => c.path === "/api/token");
  assert.equal(tokenCalls.length, 2, "one refresh at the start, one after the 401");
  assert.match(String(tokenCalls[0].body), /grant_type=refresh_token/);
  assert.match(String(tokenCalls[0].body), /client_id=cid/);
  assert.doesNotMatch(String(tokenCalls[0].body), /client_secret/);
  // The second token response rotated the refresh token.
  assert.equal(state.account.refreshToken, "R2");
  // GONE answered 404: a new playlist was made and filled.
  assert.equal(state.account.playlistId, "P1");
  assert.deepEqual(sp.playlists.get("P1"), ["spotify:track:autumn"]);
});

test("more than 100 tracks: one replace, then adds of 100", async () => {
  const sp = fake();
  const { spotify, state } = client(sp.fetchFn);
  // Bypass the search: every song resolved already.
  const many = playlistSongsOfMany(230);
  state.cache.tracks = Object.fromEntries(many.map((x, i) => [x.name, `spotify:track:t${i}`]));
  await spotify.sync(() => many);
  const writes = sp.calls.filter((c) => c.path.startsWith("/v1/playlists/"));
  assert.deepEqual(
    writes.map((c) => `${c.method} ${(c.body as { uris: string[] }).uris.length}`),
    ["PUT 100", "POST 100", "POST 30"],
  );
  assert.equal(sp.playlists.get("P1")?.length, 230);
});

test("nothing is called when no account is connected", async () => {
  const sp = fake({ catalog });
  const { spotify } = client(sp.fetchFn, { clientId: "cid" });
  assert.equal(await spotify.sync(() => [f("autumn-leaves", "2026-01-01")], true), null);
  assert.equal(sp.calls.length, 0);
});

test("a refused login is forgotten, and the sync says so", async () => {
  const fetchFn = (async () => new Response(JSON.stringify({ error: "invalid_grant", error_description: "Refresh token revoked" }), { status: 400 })) as typeof fetch;
  const { spotify, state } = client(fetchFn);
  const r = await spotify.sync(() => [f("autumn-leaves", "2026-01-01")]);
  assert.match(r?.error ?? "", /Connect again/);
  assert.equal(state.account.refreshToken, undefined);
  assert.equal(spotify.connected(), false);
});

test("Connect: the loopback address takes Spotify's code (only with our state) and trades it with the verifier", async () => {
  const sp = fake();
  const { spotify, state } = client(sp.fetchFn, { clientId: "cid" });
  let wrong = 0;
  await connect(spotify, "cid", async (url) => {
    const u = new URL(url);
    const back = new URL(u.searchParams.get("redirect_uri")!);
    // Someone else's request is refused, and the real one still works.
    wrong = (await fetch(`${back}?code=EVIL&state=nope`)).status;
    back.searchParams.set("code", "CODE");
    back.searchParams.set("state", u.searchParams.get("state")!);
    const res = await fetch(back);
    assert.equal(res.status, 200);
  });
  assert.equal(wrong, 400);
  const exchange = new URLSearchParams(String(sp.calls[0].body));
  assert.equal(exchange.get("grant_type"), "authorization_code");
  assert.equal(exchange.get("code"), "CODE");
  assert.equal(exchange.get("redirect_uri"), SPOTIFY_REDIRECT_URI);
  assert.match(exchange.get("code_verifier") ?? "", /^[A-Za-z0-9_-]{43,128}$/);
  assert.equal(state.account.refreshToken, undefined, "the fake's first token answer has no refresh token");
});

test("Connect: cancelled in the browser", async () => {
  const sp = fake();
  const { spotify } = client(sp.fetchFn, { clientId: "cid" });
  await assert.rejects(
    connect(spotify, "cid", async (url) => {
      const u = new URL(url);
      const back = new URL(u.searchParams.get("redirect_uri")!);
      back.searchParams.set("error", "access_denied");
      back.searchParams.set("state", u.searchParams.get("state")!);
      await fetch(back);
    }),
    /cancelled/,
  );
  assert.equal(sp.calls.length, 0);
});

/** `n` live features named after distinct songs. */
function playlistSongsOfMany(n: number) {
  return SONGS.slice(0, n).map((s, i) => f(s.slug, new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString()));
}

test("a failed sync names the call Spotify refused", async () => {
  const sp = fake({ catalog });
  const refuse = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === "/v1/me/playlists") return new Response(JSON.stringify({ error: { status: 403, message: "Insufficient client scope" } }), { status: 403 });
    return sp.fetchFn(input, init);
  }) as typeof fetch;
  const { spotify } = client(refuse);
  const r = await spotify.sync(() => [f("autumn-leaves", "2026-01-01")]);
  assert.equal(r?.error, "Spotify (making the playlist): Insufficient client scope");
  // The search asked for no market (market=from_token needs a scope the playlist app does not ask for).
  assert.ok(sp.calls.some((c) => c.path.startsWith("/v1/search?") && !c.path.includes("market")));
});
