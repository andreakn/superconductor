// Feature names from song titles, picked nearest the favourite year.
import assert from "node:assert/strict";
import { test } from "node:test";
import { favouriteYear, FIRST_YEAR, LAST_YEAR, nameLabel, pickSong, SONGS, slugOf, songOf } from "../src/shared/songs.ts";

test("the pool: thousands of songs over more than a century, each name usable as a folder and branch", () => {
  assert.ok(SONGS.length > 3000, `${SONGS.length} songs`);
  assert.ok(FIRST_YEAR <= 1910 && LAST_YEAR >= 2020, `${FIRST_YEAR}-${LAST_YEAR}`);
  for (const s of SONGS) assert.match(s.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, s.title);
  assert.equal(new Set(SONGS.map((s) => s.slug)).size, SONGS.length, "no two songs share a name");
  assert.ok(SONGS.every((s, i) => i === 0 || SONGS[i - 1].year <= s.year), "in order of year");
});

test("names and labels", () => {
  assert.equal(slugOf("Don't Stop Me Now"), "dont-stop-me-now");
  assert.equal(slugOf("Für Elise & Co."), "fur-elise-and-co");
  const s = SONGS[100];
  assert.equal(songOf(s.slug), s);
  assert.equal(nameLabel(s.slug), s.title);
  assert.equal(nameLabel(`${s.slug}-2`), `${s.title} (2)`);
  assert.equal(nameLabel("bolstadoyri"), "Bolstadoyri", "a name that is no song still reads");
  assert.equal(favouriteYear(1959.4), 1959);
  assert.equal(favouriteYear(1200), undefined);
  assert.equal(favouriteYear("1959"), undefined);
});

test("new names come from around the favourite year, likelier the nearer, never one in use", () => {
  const year = 1965;
  // A seeded random, so the spread is the same every run.
  let seed = 42;
  const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const taken = new Set<string>();
  const years: number[] = [];
  for (let i = 0; i < 300; i++) {
    const slug = pickSong(taken, year, random);
    assert.ok(!taken.has(slug));
    taken.add(slug);
    years.push(songOf(slug)!.year);
  }
  const off = years.map((y) => Math.abs(y - year));
  const exact = off.filter((d) => d === 0).length / off.length;
  const within = (n: number) => off.filter((d) => d <= n).length / off.length;
  assert.ok(exact < 0.3, `not only the favourite year itself (${Math.round(exact * 100)}% were)`);
  assert.ok(new Set(years).size >= 12, `many years (${new Set(years).size})`);
  assert.ok(within(12) > 0.85, `mostly around it (${Math.round(within(12) * 100)}% within 12 years)`);
  assert.ok(off.filter((d) => d <= 3).length > off.filter((d) => d >= 9 && d <= 12).length, "likelier the nearer");
  const anywhere = pickSong(new Set(), undefined, () => 0);
  assert.equal(anywhere, SONGS[0].slug, "no favourite: any song");
  const all = new Set(SONGS.map((s) => s.slug));
  assert.equal(pickSong(all, year), `${SONGS[0].slug}-2`, "every song used: one again, numbered");
});
