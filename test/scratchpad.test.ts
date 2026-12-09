import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { appendNote, createNote, deleteNote, listNotes, readNote, writeNote } from "../src/main/core/scratchpad.ts";

const root = mkdtempSync(join(tmpdir(), "superconductor-scratch-"));
after(() => rmSync(root, { recursive: true, force: true }));
const data = join(root, "data");
const folder = (name: string) => {
  const f = join(root, name);
  mkdirSync(f, { recursive: true });
  return f;
};

test("feature notes live in the feature folder's scratchpad/ and get unique names", () => {
  const f = folder("alpha");
  assert.deepEqual(listNotes(f, ["web"], data), []);
  const a = createNote(f, data);
  const b = createNote(f, data);
  assert.deepEqual(a, { id: "feature:notes.md", kind: "feature", name: "notes" });
  assert.equal(b.id, "feature:notes-2.md");
  writeNote(f, data, a.id, "# todo\n- ask about the cart\n");
  assert.equal(readFileSync(join(f, "scratchpad", "notes.md"), "utf8"), "# todo\n- ask about the cart\n");
  assert.equal(readNote(f, data, a.id), "# todo\n- ask about the cart\n");
  assert.equal(readNote(f, data, b.id), "");
  // ten and more sort after two
  for (let i = 3; i <= 10; i++) createNote(f, data);
  assert.deepEqual(
    listNotes(f, [], data)
      .slice(-2)
      .map((n) => n.name),
    ["notes-9", "notes-10"],
  );
  deleteNote(f, data, b.id);
  assert.equal(existsSync(join(f, "scratchpad", "notes-2.md")), false);
  assert.equal(
    listNotes(f, [], data).some((n) => n.id === b.id),
    false,
  );
  // a freed name is used again
  assert.equal(createNote(f, data).id, "feature:notes-2.md");
});

test("a repo's note is one file in the data folder, shared by every feature with that repo", () => {
  const one = folder("one");
  const two = folder("two");
  assert.deepEqual(listNotes(one, ["web", "api"], data), []);
  const note = createNote(one, data, "web");
  assert.deepEqual(note, { id: "repo:web", kind: "repo", name: "web/", repo: "web" });
  writeNote(one, data, note.id, "deploy needs the new secret");
  assert.equal(readFileSync(join(data, "scratchpad", "web.md"), "utf8"), "deploy needs the new secret");
  // the other feature sees it as soon as it has the repo, and creating it again keeps the text
  assert.deepEqual(listNotes(two, ["api", "web"], data), [note]);
  assert.deepEqual(createNote(two, data, "web"), note);
  assert.equal(readNote(two, data, note.id), "deploy needs the new secret");
  assert.deepEqual(listNotes(two, ["api"], data), []);
  // feature notes come first
  createNote(two, data);
  assert.deepEqual(
    listNotes(two, ["web"], data).map((n) => n.id),
    ["feature:notes.md", "repo:web"],
  );
  deleteNote(two, data, note.id);
  assert.deepEqual(listNotes(one, ["web"], data), []);
});

test("ids that could reach outside the note folders are refused", () => {
  const f = folder("safe");
  for (const id of [
    "feature:../x.md",
    "feature:a/b.md",
    "feature:a\\b.md",
    "repo:../x",
    "repo:a/b",
    "repo:a\\b",
    "repo:..",
    "feature:..md",
    "nope:x.md",
    "x.md",
    "feature:notes.txt",
  ]) {
    assert.throws(() => readNote(f, data, id), /Not a note/, id);
    assert.throws(() => writeNote(f, data, id, "x"), /Not a note/, id);
    assert.throws(() => deleteNote(f, data, id), /Not a note/, id);
  }
  // odd repo and base names are cleaned rather than refused
  assert.equal(createNote(f, data, "my repo").id, "repo:my-repo");
  assert.equal(createNote(f, data, undefined, "../../etc/passwd").id, "feature:-.-etc-passwd.md");
  // stray files that are not notes are not listed
  writeFileSync(join(f, "scratchpad", ".hidden.md"), "x");
  writeFileSync(join(f, "scratchpad", "image.png"), "x");
  assert.deepEqual(
    listNotes(f, [], data).map((n) => n.name),
    ["-.-etc-passwd"],
  );
});

test("a note to self is appended under a dated heading, the file made on first use", () => {
  const f = folder("self");
  const id = "feature:note-to-self.md";
  const file = join(f, "scratchpad", "note-to-self.md");
  appendNote(f, data, id, "  \n ask about the cart \n\n", new Date(2026, 11, 8, 9, 5));
  assert.equal(readFileSync(file, "utf8"), "### 2026-12-08 09:05\n ask about the cart\n");
  appendNote(f, data, id, "and the\nreturns", new Date(2026, 11, 8, 14, 30));
  assert.equal(readFileSync(file, "utf8"), "### 2026-12-08 09:05\n ask about the cart\n\n### 2026-12-08 14:30\nand the\nreturns\n");
  assert.deepEqual(
    listNotes(f, [], data).map((n) => n.name),
    ["note-to-self"],
  );
  // text typed into the note without a closing newline still gets its blank line
  writeNote(f, data, id, "typed");
  appendNote(f, data, id, "more", new Date(2026, 0, 2, 3, 4));
  assert.equal(readFileSync(file, "utf8"), "typed\n\n### 2026-01-02 03:04\nmore\n");
  // a repo's shared note takes one too, after what other features wrote
  writeNote(f, data, "repo:shop", "old\n");
  appendNote(f, data, "repo:shop", "new", new Date(2026, 0, 2, 3, 4));
  assert.equal(readFileSync(join(data, "scratchpad", "shop.md"), "utf8"), "old\n\n### 2026-01-02 03:04\nnew\n");
  for (const empty of ["", "  ", "\n\t\n"]) assert.throws(() => appendNote(f, data, id, empty), /empty/);
});

test("the hall's note to self lives in the hall's folder and shows only once it exists", () => {
  const f = folder("hallfeature");
  const other = folder("otherhall-feature");
  const hall = join(root, "hall", ".hall");
  const otherHall = join(root, "otherhall", ".hall");
  const id = "hall:note-to-self.md";
  assert.deepEqual(listNotes(f, [], data, hall), []);
  appendNote(f, data, id, "renew the cert", new Date(2026, 11, 8, 9, 5), hall);
  assert.equal(readFileSync(join(hall, "scratchpad", "hall", "note-to-self.md"), "utf8"), "### 2026-12-08 09:05\nrenew the cert\n");
  // the Home hall's folder is the data folder: a repo called note-to-self keeps a note of its own
  appendNote(f, data, id, "home", new Date(2026, 11, 8, 9, 5), data);
  writeNote(f, data, "repo:note-to-self", "the repo's");
  assert.equal(readNote(f, data, "repo:note-to-self"), "the repo's");
  assert.equal(readNote(f, data, id, data), "### 2026-12-08 09:05\nhome\n");
  // listed last, after the feature's and the repos' notes, and only in its own hall
  createNote(f, data);
  writeNote(f, data, "repo:hallrepo", "x");
  assert.deepEqual(listNotes(f, ["hallrepo"], data, hall), [
    { id: "feature:notes.md", kind: "feature", name: "notes" },
    { id: "repo:hallrepo", kind: "repo", name: "hallrepo/", repo: "hallrepo" },
    { id, kind: "hall", name: "note-to-self" },
  ]);
  assert.deepEqual(listNotes(other, [], data, otherHall), []);
  assert.deepEqual(listNotes(other, [], data), []);
  assert.equal(readNote(f, data, id, hall), "### 2026-12-08 09:05\nrenew the cert\n");
  // no other name in the hall's folder, nothing outside it, and no hall folder no hall note
  for (const bad of ["hall:notes.md", "hall:../note-to-self.md", "hall:..", "hall:a/note-to-self.md", "hall:note-to-self"]) {
    assert.throws(() => readNote(f, data, bad, hall), /Not a note/, bad);
    assert.throws(() => writeNote(f, data, bad, "x", hall), /Not a note/, bad);
    assert.throws(() => appendNote(f, data, bad, "x", new Date(), hall), /Not a note/, bad);
  }
  assert.throws(() => readNote(f, data, id), /no hall folder/);
  deleteNote(f, data, id, hall);
  assert.equal(existsSync(join(hall, "scratchpad", "hall", "note-to-self.md")), false);
  assert.deepEqual(
    listNotes(f, [], data, hall).map((n) => n.id),
    ["feature:notes.md"],
  );
});
