// The Changes view's tree mode: changed files under their folders.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type ChangesDir, changesTree } from "../src/shared/changestree.ts";

/** The tree as indented lines: folders end in "/". */
function lines(d: ChangesDir, depth = 0): string[] {
  const pad = "  ".repeat(depth);
  return [
    ...d.dirs.flatMap((sub) => [`${pad}${sub.name}/`, ...lines(sub, depth + 1)]),
    ...d.files.map((f) => `${pad}${f.name}`),
  ];
}

test("files nest under their folders, folders first, then files, alphabetically", () => {
  const t = changesTree(["src/b.ts", "README.md", "test/x.test.ts", "src/a/one.ts", "src/a/two.ts", "a.txt", "src/z.ts"]);
  assert.deepEqual(lines(t), ["src/", "  a/", "    one.ts", "    two.ts", "  b.ts", "  z.ts", "test/", "  x.test.ts", "a.txt", "README.md"]);
  assert.equal(t.dirs[0].dirs[0].path, "src/a");
  assert.equal(t.dirs[0].dirs[0].files[1].path, "src/a/two.ts", "files keep their full path");
});

test("a chain of single folders reads as one row", () => {
  const t = changesTree(["src/renderer/src/Changes.tsx", "src/renderer/src/styles.css", "src/shared/changestree.ts"]);
  assert.deepEqual(lines(t), ["src/", "  renderer/src/", "    Changes.tsx", "    styles.css", "  shared/", "    changestree.ts"]);
  assert.equal(t.dirs[0].dirs[0].path, "src/renderer/src", "the row stands for the deepest folder");
  assert.deepEqual(lines(changesTree(["a/b/c/d.ts"])), ["a/b/c/", "  d.ts"]);
  // A folder with a file of its own is not folded into its child.
  assert.deepEqual(lines(changesTree(["a/x.ts", "a/b/c/d.ts"])), ["a/", "  b/c/", "    d.ts", "  x.ts"]);
});

test("files at the root sit at the top level; nothing changed is an empty tree", () => {
  assert.deepEqual(lines(changesTree(["package.json", "CLAUDE.md"])), ["CLAUDE.md", "package.json"]);
  assert.deepEqual(changesTree([]), { name: "", path: "", dirs: [], files: [] });
});

test("renamed and deleted files are just paths", () => {
  // A rename shows at its new path (FileChange.path); a deleted file where it was.
  const t = changesTree(["docs/new-name.md", "old/gone.ts"]);
  assert.deepEqual(lines(t), ["docs/", "  new-name.md", "old/", "  gone.ts"]);
});
