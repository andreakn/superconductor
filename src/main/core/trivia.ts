// Trivia about the song a feature is named after: who performed and wrote
// it, its genre and a line about it (built in, from Wikidata), and the start
// of its English Wikipedia article, fetched the first time it is asked for
// and kept for the session. Offline, the built-in part is still there.
import { type Song, songOf } from "../../shared/songs.ts";
import type { SongTrivia } from "../../shared/types.ts";
import { SONG_TRIVIA } from "./song-trivia-data.ts";

let table: Map<string, string[]> | null = null;
const facts = (slug: string) => {
  table ??= new Map(SONG_TRIVIA.split("\n").map((line) => {
    const [s, ...rest] = line.split("|");
    return [s, rest];
  }));
  return table.get(slug);
};

const list = (v?: string) => (v ? v.split("; ").filter(Boolean) : []);

/** What is known without asking anyone: the built-in trivia. */
export function builtInTrivia(song: Song): SongTrivia {
  const [performers, composers, genre, description, article] = facts(song.slug) ?? [];
  return {
    title: song.title,
    year: song.year,
    ...(list(performers).length ? { performers: list(performers) } : {}),
    ...(list(composers).length ? { composers: list(composers) } : {}),
    ...(genre ? { genre } : {}),
    ...(description ? { description } : {}),
    ...(article ? { wikipedia: `https://en.wikipedia.org/wiki/${encodeURIComponent(article).replace(/%2F/g, "/")}` } : {}),
  };
}

const extracts = new Map<string, Promise<string | undefined>>();

/** The first lines of a Wikipedia article (its summary), or nothing when it cannot be had. */
function wikipediaExtract(article: string, fetchFn: typeof fetch): Promise<string | undefined> {
  const hit = extracts.get(article);
  if (hit) return hit;
  const value = (async () => {
    try {
      const res = await fetchFn(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(article)}`, {
        headers: { Accept: "application/json", "User-Agent": "Superconductor/1.0 (song trivia for feature names)" },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return undefined;
      const body = (await res.json()) as { extract?: string; type?: string };
      return body.type === "disambiguation" ? undefined : body.extract?.trim() || undefined;
    } catch {
      return undefined;
    }
  })();
  extracts.set(article, value);
  // A failure (offline, say) is asked again next time.
  void value.then((v) => v === undefined && extracts.delete(article));
  return value;
}

/** The built-in trivia about a feature's song, at once (null: its name is no song). */
export function songTrivia(name: string): SongTrivia | null {
  const song = songOf(name);
  return song ? builtInTrivia(song) : null;
}

/** The start of the song's Wikipedia article, fetched (null: none, or it could not be had). */
export async function songExtract(name: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  const song = songOf(name);
  const [, , , , article] = (song && facts(song.slug)) || [];
  return (article && (await wikipediaExtract(article, fetchFn))) || null;
}

/** What to search Spotify for: the title and its first performer (else its writer), to find the right recording. */
export function spotifyQuery(name: string): string | null {
  const t = songTrivia(name);
  if (!t) return null;
  const by = t.performers?.[0] ?? t.composers?.[0];
  return by ? `${t.title} ${by}` : t.title;
}

/** Where to look for the song: the Spotify app's search when it is installed, else the web player's. */
export function spotifySearchUrl(query: string, hasApp: boolean): string {
  return hasApp ? `spotify:search:${encodeURIComponent(query)}` : `https://open.spotify.com/search/${encodeURIComponent(query)}`;
}
