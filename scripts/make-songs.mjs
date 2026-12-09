// Builds src/shared/songs-data.ts: the song titles new features are named
// after, each with its year, for the timeline. From Wikidata (CC0): songs and
// singles that are well known (articles in many languages), plus older songs
// and standards from before 1965 with a lower bar, so every decade has names.
// Also src/main/core/song-trivia-data.ts: who performed and wrote each, its
// genre, a one-line description and its English Wikipedia article, shown
// when hovering a feature's name (kept in the main process: the window only
// needs the titles).
//   node scripts/make-songs.mjs
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const ENDPOINT = "https://query.wikidata.org/sparql";
// Song, single; and for the older ones also musical work and composition.
const query = (types, minLinks, before) => `
SELECT ?item ?label (MIN(YEAR(?date)) AS ?year) (MAX(?links) AS ?l) WHERE {
  VALUES ?type { ${types.map((t) => `wd:${t}`).join(" ")} }
  ?item wdt:P31 ?type ; wdt:P577 ?date ; wikibase:sitelinks ?links .
  FILTER(?links >= ${minLinks})
  ${before ? `FILTER(YEAR(?date) < ${before})` : ""}
  ?item rdfs:label ?label . FILTER(LANG(?label) = "en")
} GROUP BY ?item ?label`;

async function rows(q) {
  const url = `${ENDPOINT}?query=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { Accept: "application/sparql-results+json", "User-Agent": "superconductor-name-pool/1.0 (song titles for feature names)" } });
  if (!res.ok) throw new Error(`Wikidata: HTTP ${res.status}`);
  const body = await res.json();
  return body.results.bindings.map((b) => ({ id: b.item.value, title: b.label.value, year: Number(b.year.value), links: Number(b.l.value) }));
}

/** A folder and branch friendly name: "Fly Me to the Moon" -> "fly-me-to-the-moon". */
export function slugOf(title) {
  return title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Classical catalogue titles, not songs.
const CATALOGUE = /\b(op\.|opus|bwv|kv?\.?\s?\d|no\.\s?\d|hob\.|wwv|rv\s?\d|symphony|concerto|sonata|quartet|quintet|suite|mass in|requiem|prelude|fugue|[eé]tude|nocturne|overture|cantata|oratorio|opera|movement)\b/i;
// Names that would be odd to work under all day.
const UNFIT = /(fuck|shit|bitch|cunt|nigg|dick|pussy|cock|porn|\bsex|rape|whore|slut|\bkill|suicide|nazi|hitler|cocaine|heroin|\bass\b|\bdie\b|\bdead\b|murder|bomb|\bgun|\bwar\b|\bhate)/i;

const all = [
  ...(await rows(query(["Q7366", "Q134556"], 12))),
  ...(await rows(query(["Q7366", "Q134556", "Q105543609", "Q2188189"], 4, 1965))),
];
const now = new Date().getFullYear();
const bySlug = new Map();
for (const s of all) {
  const title = s.title.replace(/\s+\([^)]*\)\s*$/, "").trim();
  const slug = slugOf(title);
  if (!/^[\p{Script=Latin}\p{N}\p{P}\p{Zs}\p{S}]+$/u.test(title)) continue;
  if (s.year < 1890 || s.year > now) continue;
  if (slug.length < 3 || slug.length > 40 || !/[a-z]/.test(slug)) continue;
  if (CATALOGUE.test(title) || UNFIT.test(title) || /^Q\d+$/.test(title)) continue;
  const prev = bySlug.get(slug);
  if (!prev || s.links > prev.links) bySlug.set(slug, { slug, id: s.id.replace(/^.*\//, ""), title, year: prev ? Math.min(prev.year, s.year) : s.year, links: s.links });
}
const songs = [...bySlug.values()].sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
const lines = songs.map((s) => `${s.title.replace(/[|`\\$]/g, "")}|${s.year}`);
const decades = {};
for (const s of songs) decades[Math.floor(s.year / 10) * 10] = (decades[Math.floor(s.year / 10) * 10] ?? 0) + 1;

// Trivia, in batches of songs: performers, composers (and lyricists), a genre, the description, the article.
const clean = (t) => (t ?? "").replace(/[|\n\r`\\$]/g, " ").replace(/\s+/g, " ").trim();
const trivia = new Map();
for (let i = 0; i < songs.length; i += 250) {
  const batch = songs.slice(i, i + 250);
  const q = `
SELECT ?item (GROUP_CONCAT(DISTINCT ?perf; separator="; ") AS ?perfs) (GROUP_CONCAT(DISTINCT ?comp; separator="; ") AS ?comps)
       (SAMPLE(?genre) AS ?g) (SAMPLE(?desc) AS ?d) (SAMPLE(?article) AS ?wiki) WHERE {
  VALUES ?item { ${batch.map((s) => `wd:${s.id}`).join(" ")} }
  OPTIONAL { ?item wdt:P175 ?p . ?p rdfs:label ?perf . FILTER(LANG(?perf) = "en") }
  OPTIONAL { ?item wdt:P86|wdt:P676 ?c . ?c rdfs:label ?comp . FILTER(LANG(?comp) = "en") }
  OPTIONAL { ?item wdt:P136 ?gg . ?gg rdfs:label ?genre . FILTER(LANG(?genre) = "en") }
  OPTIONAL { ?item schema:description ?desc . FILTER(LANG(?desc) = "en") }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> }
} GROUP BY ?item`;
  const res = await fetch(`${ENDPOINT}?query=${encodeURIComponent(q)}`, {
    headers: { Accept: "application/sparql-results+json", "User-Agent": "superconductor-name-pool/1.0 (song titles for feature names)" },
  });
  if (!res.ok) throw new Error(`Wikidata trivia: HTTP ${res.status}`);
  for (const b of (await res.json()).results.bindings) {
    const id = b.item.value.replace(/^.*\//, "");
    const few = (v) => clean(v?.value).split("; ").filter(Boolean).slice(0, 3).join("; ");
    const wiki = b.wiki?.value ? decodeURIComponent(b.wiki.value.replace("https://en.wikipedia.org/wiki/", "")) : "";
    trivia.set(id, [few(b.perfs), few(b.comps), clean(b.g?.value), clean(b.d?.value), clean(wiki)]);
  }
}
writeFileSync(
  join(root, "src", "main", "core", "song-trivia-data.ts"),
  `// Generated by scripts/make-songs.mjs on ${new Date().toISOString().slice(0, 10)} from Wikidata (CC0).\n` +
    `// "slug|performers|composers|genre|description|English Wikipedia article" per line (performers and composers "; "-separated).\n` +
    `export const SONG_TRIVIA = \`${songs
      .map((s) => [s.slug, ...(trivia.get(s.id) ?? ["", "", "", "", ""])].join("|"))
      .filter((line) => line.replace(/\|/g, "") !== line.split("|")[0])
      .join("\n")}\`;\n`,
);

writeFileSync(
  join(root, "src", "shared", "songs-data.ts"),
  `// Generated by scripts/make-songs.mjs on ${new Date().toISOString().slice(0, 10)} from Wikidata (CC0): ${songs.length} song titles, "title|year" per line.\n` +
    `// Per decade: ${Object.entries(decades)
      .map(([d, n]) => `${d}s ${n}`)
      .join(", ")}.\n` +
    `export const SONG_DATA = \`${lines.join("\n")}\`;\n`,
);
console.log(`${songs.length} songs`, decades);
