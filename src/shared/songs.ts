// Features are named after songs: the folder and branch get the title as a
// slug (fly-me-to-the-moon), the window shows the title, and each name has a
// year, which places it on the timeline. New names are picked nearest the
// user's favourite year and the years around it (likelier the nearer).
import { SONG_DATA } from "./songs-data.ts";

export type Song = { slug: string; title: string; year: number };

/** "Fly Me to the Moon" -> "fly-me-to-the-moon" (as scripts/make-songs.mjs makes them). */
export function slugOf(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const SONGS: Song[] = SONG_DATA.split("\n").map((line) => {
  const i = line.lastIndexOf("|");
  const title = line.slice(0, i);
  return { slug: slugOf(title), title, year: Number(line.slice(i + 1)) };
});
const BY_SLUG = new Map(SONGS.map((s) => [s.slug, s]));

export const FIRST_YEAR = SONGS[0]?.year ?? 1900;
export const LAST_YEAR = SONGS.at(-1)?.year ?? new Date().getFullYear();

/** The song a feature is named after ("autumn-leaves", or "autumn-leaves-2" for a second one). */
export function songOf(name: string): Song | undefined {
  return BY_SLUG.get(name) ?? BY_SLUG.get(name.replace(/-\d+$/, ""));
}

/** How a feature's name is shown: the song's title (a second use numbered), else the name with capitals. */
export function nameLabel(name: string): string {
  const song = songOf(name);
  if (song) {
    const n = song.slug === name ? "" : name.slice(song.slug.length + 1);
    return n ? `${song.title} (${n})` : song.title;
  }
  return name
    .split("-")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

/** A favourite year that makes sense: a whole year within the songs' span, or none. */
export function favouriteYear(y: unknown): number | undefined {
  if (typeof y !== "number" || !Number.isFinite(y)) return undefined;
  const year = Math.round(y);
  return year >= FIRST_YEAR && year <= LAST_YEAR ? year : undefined;
}

/**
 * How far from the favourite year names spread: a song's chance falls off as a bell curve with this
 * many years as its width (about two in three within it, nearly all within twice it).
 */
export const SPREAD_YEARS = 6;

/** How likely a song `d` years from the favourite year is, against one from that very year. */
export const nearness = (d: number) => Math.exp(-((d / SPREAD_YEARS) ** 2) / 2);

/**
 * A free song for a new feature, at random: with a favourite year, songs near it are likelier, falling
 * off over SPREAD_YEARS either side (so names come from around then, not that year alone); without
 * one, any. `taken`: names in use (live and ended features, folders on disk). Every song taken: one
 * again, numbered (autumn-leaves-2).
 */
export function pickSong(taken: Set<string>, favourite?: number, random = Math.random): string {
  const free = SONGS.filter((s) => !taken.has(s.slug));
  if (free.length) {
    if (favourite === undefined) return free[Math.floor(random() * free.length)].slug;
    const weights = free.map((s) => nearness(s.year - favourite));
    const total = weights.reduce((a, b) => a + b, 0);
    // Far from every free song (all near ones used up, weights vanishing): the nearest ones.
    if (total < 1e-9) {
      const far = (s: Song) => Math.abs(s.year - favourite);
      const nearest = Math.min(...free.map(far));
      const pool = free.filter((s) => far(s) === nearest);
      return pool[Math.floor(random() * pool.length)].slug;
    }
    let at = random() * total;
    for (let i = 0; i < free.length; i++) {
      at -= weights[i];
      if (at < 0) return free[i].slug;
    }
    return free[free.length - 1].slug;
  }
  for (let n = 2; ; n++) {
    const again = SONGS.find((s) => !taken.has(`${s.slug}-${n}`));
    if (again) return `${again.slug}-${n}`;
  }
}
