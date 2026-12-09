// 30-second previews of a feature's song, to listen to: from Apple's iTunes
// Search API (no account, no key), else Deezer's. Both give a plain audio
// file the window can play. The best match: the title (ignoring "Remastered"
// and the like) by the song's performer, else the title by anyone, else the
// first hit. Kept for the session per song.
import type { SongPreview } from "../../shared/types.ts";
import { songTrivia } from "./trivia.ts";

type Hit = { title: string; artist: string; url: string; link?: string; source: SongPreview["source"] };

/** For comparing titles: lower case, no accents, "(Remastered)" and the like dropped, letters and digits only. */
export const plain = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s*[([].*?[)\]]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** The hit that is the song: the title by its performer, else the title, else the first. */
export function bestHit(hits: Hit[], title: string, performer?: string): Hit | undefined {
  const t = plain(title);
  const titled = hits.filter((h) => plain(h.title) === t || plain(h.title).startsWith(`${t} `));
  const by = performer ? titled.find((h) => plain(h.artist).includes(plain(performer))) : undefined;
  return by ?? titled[0] ?? hits[0];
}

async function itunes(term: string, fetchFn: typeof fetch): Promise<Hit[]> {
  const res = await fetchFn(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=10`, {
    headers: { "User-Agent": "Superconductor/1.0 (song previews)" },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return [];
  const body = (await res.json()) as { results?: { trackName?: string; artistName?: string; previewUrl?: string; trackViewUrl?: string }[] };
  return (body.results ?? []).flatMap((r) =>
    r.previewUrl && r.trackName ? [{ title: r.trackName, artist: r.artistName ?? "", url: r.previewUrl, ...(r.trackViewUrl ? { link: r.trackViewUrl } : {}), source: "Apple Music" as const }] : [],
  );
}

async function deezer(term: string, fetchFn: typeof fetch): Promise<Hit[]> {
  const res = await fetchFn(`https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=10`, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) return [];
  const body = (await res.json()) as { data?: { title?: string; artist?: { name?: string }; preview?: string; link?: string }[] };
  return (body.data ?? []).flatMap((r) =>
    r.preview && r.title ? [{ title: r.title, artist: r.artist?.name ?? "", url: r.preview, ...(r.link ? { link: r.link } : {}), source: "Deezer" as const }] : [],
  );
}

const cache = new Map<string, SongPreview>();

/** A 30-second preview of the feature's song (null: none found, or offline). */
export async function songPreview(name: string, fetchFn: typeof fetch = fetch): Promise<SongPreview | null> {
  const hit = cache.get(name);
  if (hit) return hit;
  const t = songTrivia(name);
  if (!t) return null;
  const performer = t.performers?.[0];
  for (const search of [itunes, deezer]) {
    for (const term of performer ? [`${t.title} ${performer}`, t.title] : [t.title]) {
      const hits = await search(term, fetchFn).catch(() => [] as Hit[]);
      const best = bestHit(hits, t.title, performer);
      if (best) {
        const preview: SongPreview = { name, url: best.url, title: best.title, artist: best.artist, source: best.source, ...(best.link ? { link: best.link } : {}) };
        cache.set(name, preview);
        return preview;
      }
    }
  }
  return null;
}
