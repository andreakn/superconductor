// Song previews: the right recording from the search hits, Apple first, Deezer if Apple has none.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bestHit, plain, songPreview } from "../src/main/core/preview.ts";

const hit = (title: string, artist: string) => ({ title, artist, url: `https://audio-ssl.itunes.apple.com/${title}`, source: "Apple Music" as const });

test("the best hit: the title by its performer, else the title, else the first", () => {
  assert.equal(plain("Teen Angel (Remastered)"), "teen angel");
  assert.equal(plain("A Big Hunk O' Love"), "a big hunk o love");
  const hits = [hit("Teen Angel (Rerecorded)", "Someone Else"), hit("Teen Angel (Remastered)", "Mark Dinning"), hit("Other", "Mark Dinning")];
  assert.equal(bestHit(hits, "Teen Angel", "Mark Dinning")?.artist, "Mark Dinning");
  assert.equal(bestHit(hits, "Teen Angel", "Nobody")?.artist, "Someone Else", "another artist's recording of the song");
  assert.equal(bestHit([hit("Something", "X")], "Teen Angel")?.title, "Something", "nothing titled so: the first hit");
  assert.equal(bestHit([], "Teen Angel"), undefined);
});

test("a preview from Apple, else Deezer; kept once found", async () => {
  const asked: string[] = [];
  const fake = (async (url: string) => {
    asked.push(new URL(url).host);
    if (url.includes("itunes")) return new Response(JSON.stringify({ results: [] }), { status: 200 });
    return new Response(JSON.stringify({ data: [{ title: "All Blues", artist: { name: "Miles Davis" }, preview: "https://cdnt-preview.dzcdn.net/x.mp3", link: "https://www.deezer.com/track/1" }] }), { status: 200 });
  }) as typeof fetch;
  const p = await songPreview("all-blues", fake);
  assert.deepEqual(p, { name: "all-blues", url: "https://cdnt-preview.dzcdn.net/x.mp3", title: "All Blues", artist: "Miles Davis", source: "Deezer", link: "https://www.deezer.com/track/1" });
  assert.deepEqual(asked, ["itunes.apple.com", "itunes.apple.com", "api.deezer.com"], "Apple by title and performer, then by title, then Deezer");
  await songPreview("all-blues", fake);
  assert.equal(asked.length, 3, "kept");
  assert.equal(await songPreview("bolstadoyri", fake), null);
});
