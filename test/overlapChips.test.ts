import assert from "node:assert/strict";
import { test } from "node:test";
import { overlapChipText, overlapLabel, overlapSummary, overlapsWith } from "../src/renderer/src/overlapsText.ts";
import { nameLabel } from "../src/shared/songs.ts";
import type { FileOverlap } from "../src/shared/types.ts";

const o = (featureId: string, repo: string, files: string[], title?: string): FileOverlap => ({ repo, other: { featureId, song: `song-${featureId}`, ...(title ? { title } : {}) }, files });

test("files are counted once per repo and path, over every other feature", () => {
  const ws = overlapsWith([
    o("f1", "app", ["a.ts", "b.ts"]),
    o("f2", "app", ["b.ts", "c.ts"]), // b.ts in app is shared with both: one file
    o("f2", "lib", ["a.ts"]), // the same path in another repo is another file
  ]);
  assert.deepEqual(overlapSummary(ws), { files: 4, features: 2 });
  assert.equal(overlapChipText(ws), "4 files shared with 2 features");
  // Most shared files first.
  assert.deepEqual(
    ws.map((w) => [w.featureId, w.count]),
    [
      ["f2", 3],
      ["f1", 2],
    ],
  );
});

test("the chip's words are singular for one", () => {
  assert.equal(overlapChipText(overlapsWith([o("f1", "app", ["a.ts"])])), "1 file shared with 1 feature");
  assert.equal(overlapChipText(overlapsWith([o("f1", "app", ["a.ts"]), o("f2", "app", ["a.ts"])])), "1 file shared with 2 features");
  assert.equal(overlapChipText(overlapsWith([o("f1", "app", ["a.ts", "b.ts"])])), "2 files shared with 1 feature");
  assert.deepEqual(overlapSummary([]), { files: 0, features: 0 });
});

test("another feature goes by its title, else by its song", () => {
  const [titled] = overlapsWith([o("f1", "app", ["a.ts"], "Shared files dialog")]);
  assert.equal(overlapLabel(titled), "Shared files dialog");
  const [untitled] = overlapsWith([o("f2", "app", ["a.ts"])]);
  assert.equal(overlapLabel(untitled), nameLabel("song-f2"));
  assert.equal(overlapLabel({ song: "song-f3", title: "  " }), nameLabel("song-f3"));
});
