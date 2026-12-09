// Artifacts (the agents' non-code output) and chat attachments, in a feature's folder.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { artifactPath, listArtifacts, listAttachments, saveAttachments } from "../src/main/core/artifacts.ts";
import { splitAttachments, withAttachments } from "../src/shared/chat.ts";

const tmp = mkdtempSync(join(tmpdir(), "sc-artifacts-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

test("artifacts: listed newest first, from subfolders too, nothing outside artifacts/", () => {
  const folder = join(tmp, "f1");
  assert.deepEqual(listArtifacts(folder), [], "none yet");
  const put = (rel: string, minutesAgo: number) => {
    const p = join(folder, "artifacts", rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, rel);
    const t = new Date(Date.now() - minutesAgo * 60_000);
    utimesSync(p, t, t);
  };
  put("report.md", 10);
  put("diagrams/flow.png", 1);
  put(".hidden", 0);
  assert.deepEqual(listArtifacts(folder).map((a) => a.path), ["diagrams/flow.png", "report.md"]);
  assert.equal(artifactPath(folder, "report.md"), join(folder, "artifacts", "report.md"));
  assert.throws(() => artifactPath(folder, "../brief.md"), /Not an artifact/);
  assert.throws(() => artifactPath(folder, "/etc/passwd"), /Not an artifact/);
});

test("attachments: copied in (or written, when pasted) under .context/attachments/, names made safe and unique", () => {
  const folder = join(tmp, "f2");
  const src = join(tmp, "spec.pdf");
  writeFileSync(src, "pdf");
  const paths = saveAttachments(folder, [
    { name: "spec.pdf", path: src },
    { name: "spec.pdf", path: src },
    { name: "shot:1.png", data: new Uint8Array([1, 2, 3]) },
    { name: "gone.txt", path: join(tmp, "not-there.txt") },
  ]);
  assert.equal(paths.length, 3, "a file that is not there is left out");
  assert.match(paths[0], /\.context[\\/]attachments[\\/][\d-]+-[0-9a-f]{6}[\\/]spec\.pdf$/);
  assert.match(paths[1], /spec-2\.pdf$/);
  assert.match(paths[2], /shot_1\.png$/);
  assert.equal(readFileSync(paths[0], "utf8"), "pdf");
  assert.deepEqual([...readFileSync(paths[2])], [1, 2, 3]);
});

test("attachments: listed by upload, newest first, nested files too; none when nothing was attached", () => {
  const folder = join(tmp, "f3");
  assert.deepEqual(listAttachments(folder), [], "no .context/attachments/ yet");
  const src = join(tmp, "notes.txt");
  writeFileSync(src, "notes");
  const older = saveAttachments(folder, [{ name: "b.txt", path: src }, { name: "a.png", data: new Uint8Array([1]) }], new Date("2026-11-01T09:00:00Z"));
  const newer = saveAttachments(folder, [{ name: "notes.txt", path: src }], new Date("2026-11-02T10:30:00Z"));
  // A file in a subfolder of an upload (not made by saveAttachments, but there all the same).
  const nested = join(dirname(older[0]), "sub", "deep.md");
  mkdirSync(dirname(nested), { recursive: true });
  writeFileSync(nested, "# deep");

  const list = listAttachments(folder);
  assert.deepEqual(list.map((a) => a.path), [newer[0], older[1], older[0], nested], "newest upload first, then by name");
  assert.deepEqual(list.map((a) => a.name), ["notes.txt", "a.png", "b.txt", "sub/deep.md"]);
  assert.equal(list[0].attached, "2026-11-02T10:30:00.000Z", "when it was attached, from its upload's folder");
  assert.equal(list[1].attached, "2026-11-01T09:00:00.000Z");
  assert.equal(list[1].batch, list[3].batch, "the nested file belongs to its upload");
  assert.notEqual(list[0].batch, list[1].batch);
  assert.equal(list[0].size, 5);
});

test("a message carries its attachments' paths for the agent, and is shown without them", () => {
  const text = withAttachments("Look at this", ["/f/.context/attachments/x/a.png", "/f/.context/attachments/x/b.pdf"]);
  assert.match(text, /^Look at this\n\n\[Attached files: read them\]\n- \/f\/.context\/attachments\/x\/a\.png\n- /);
  assert.deepEqual(splitAttachments(text), { text: "Look at this", files: ["/f/.context/attachments/x/a.png", "/f/.context/attachments/x/b.pdf"] });
  assert.deepEqual(splitAttachments("Just text"), { text: "Just text", files: [] });
  assert.equal(withAttachments("No files", []), "No files");
});
