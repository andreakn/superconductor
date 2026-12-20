import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createLogger, logPath } from "../src/main/core/log.ts";

const tmp = mkdtempSync(join(tmpdir(), "sc-log-"));
test.after(() => rmSync(tmp, { recursive: true, force: true }));

test("rotation keeps at most `keep` files, the newest content in app.log", () => {
  const dir = mkdtempSync(join(tmp, "rot-"));
  const file = logPath(dir);
  const logger = createLogger({ file, maxBytes: 300, keep: 3 });
  for (let i = 0; i < 40; i++) logger.info("t", `message number ${i}`);
  const files = readdirSync(dir).sort();
  assert.deepEqual(files, ["app.log", "app.log.1", "app.log.2"]);
  assert.ok(readFileSync(file, "utf8").includes("message number 39"));
  assert.ok(!readFileSync(join(dir, "app.log.2"), "utf8").includes("message number 39"));
});

test("errors are written with their stack, and the level threshold applies", () => {
  const dir = mkdtempSync(join(tmp, "lvl-"));
  const logger = createLogger({ file: logPath(dir), level: "warn" });
  logger.info("t", "quiet");
  logger.error("t", "loud", new Error("kaboom"));
  const text = readFileSync(logPath(dir), "utf8");
  assert.ok(!text.includes("quiet"));
  assert.match(text, /ERROR \[t\] loud :: Error: kaboom/);
});

test("logging never throws on an unwritable path", () => {
  const dir = mkdtempSync(join(tmp, "bad-"));
  mkdirSync(join(dir, "app.log")); // a folder where the file should be
  writeFileSync(join(dir, "plain"), "x");
  for (const file of [join(dir, "app.log"), join(dir, "plain", "nested", "app.log")]) {
    const logger = createLogger({ file, maxBytes: 10 });
    assert.doesNotThrow(() => {
      logger.debug("t", "a");
      logger.error("t", "b", new Error("c"));
    });
  }
});
