// The Spotify playlist of the songs features and chats are named after (see core/spotify.ts): what goes in it,
// and where it is. Pure, so the main process, the window and the tests share it.
import { type Song, songOf } from "./songs.ts";

/** The fixed loopback port Spotify sends the user back to after Connect (register the URI below in the Spotify app). */
export const SPOTIFY_REDIRECT_PORT = 43017;
export const SPOTIFY_REDIRECT_PATH = "/spotify/callback";
/** Spotify allows loopback redirects only as an IP literal (127.0.0.1), never as "localhost". */
export const SPOTIFY_REDIRECT_URI = `http://127.0.0.1:${SPOTIFY_REDIRECT_PORT}${SPOTIFY_REDIRECT_PATH}`;
export const SPOTIFY_SCOPES = "playlist-modify-private playlist-read-private";
export const PLAYLIST_NAME = "Superconductor — Now Playing";
export const PLAYLIST_DESCRIPTION = "The songs your live Superconductor features and chats are named after. Kept up to date by Superconductor.";

/**
 * The songs of the live (not archived) features and standalone chats, oldest first, each once
 * ("autumn-leaves-2" is Autumn Leaves again); names that are no song are left out.
 */
export function playlistSongs(features: { name: string; archived: boolean; createdAt: string }[]): Song[] {
  const seen = new Set<string>();
  const out: Song[] = [];
  for (const f of [...features].filter((x) => !x.archived).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const song = songOf(f.name);
    if (!song || seen.has(song.slug)) continue;
    seen.add(song.slug);
    out.push(song);
  }
  return out;
}

/** The playlist in the Spotify app when it is installed (it handles spotify: links), else in the web player. */
export function playlistUrl(id: string, hasApp: boolean): string {
  return hasApp ? `spotify:playlist:${id}` : `https://open.spotify.com/playlist/${encodeURIComponent(id)}`;
}

/** "12 songs, 2 not found" */
export function syncSummary(r: { songs: number; missing: number }): string {
  const songs = `${r.songs} song${r.songs === 1 ? "" : "s"}`;
  return r.missing ? `${songs}, ${r.missing} not found` : songs;
}
