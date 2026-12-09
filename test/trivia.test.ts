// Song trivia: built in from Wikidata, plus the start of the Wikipedia article (fetched once).
import assert from "node:assert/strict";
import { test } from "node:test";
import { songExtract, songTrivia } from "../src/main/core/trivia.ts";

test("the built-in trivia: performer, writer, genre, a line about it, the article", () => {
  const t = songTrivia("all-blues");
  assert.equal(t?.title, "All Blues");
  assert.equal(t?.year, 1959);
  assert.deepEqual(t?.performers, ["Miles Davis"]);
  assert.equal(t?.wikipedia, "https://en.wikipedia.org/wiki/All_Blues");
  assert.equal(songTrivia("all-blues-2")?.title, "All Blues", "a second use of a song has its trivia too");
  assert.equal(songTrivia("bolstadoyri"), null, "a name that is no song");
});

test("the Wikipedia extract is fetched once and kept; a failure is asked again", async () => {
  const asked: string[] = [];
  let up = false;
  const fake = (async (url: string) => {
    asked.push(url);
    if (!up) throw new Error("offline");
    return new Response(JSON.stringify({ type: "standard", extract: "All Blues is a jazz composition by Miles Davis." }), { status: 200 });
  }) as typeof fetch;
  assert.equal(await songExtract("all-blues", fake), null, "offline: none");
  up = true;
  assert.equal(await songExtract("all-blues", fake), "All Blues is a jazz composition by Miles Davis.");
  assert.equal(await songExtract("all-blues", fake), "All Blues is a jazz composition by Miles Davis.");
  assert.deepEqual(asked, ["https://en.wikipedia.org/api/rest_v1/page/summary/All_Blues", "https://en.wikipedia.org/api/rest_v1/page/summary/All_Blues"], "asked again after failing, then kept");
  assert.equal(await songExtract("bolstadoyri", fake), null);
});

test("Spotify: the song looked up by title and performer, in its app or the web player", async () => {
  const { spotifyQuery, spotifySearchUrl } = await import("../src/main/core/trivia.ts");
  assert.equal(spotifyQuery("all-blues"), "All Blues Miles Davis");
  assert.equal(spotifyQuery("bolstadoyri"), null);
  assert.equal(spotifySearchUrl("All Blues Miles Davis", true), "spotify:search:All%20Blues%20Miles%20Davis");
  assert.equal(spotifySearchUrl("All Blues Miles Davis", false), "https://open.spotify.com/search/All%20Blues%20Miles%20Davis");
});
