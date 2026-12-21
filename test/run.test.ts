// run(): a default timeout so a hung program never stalls its caller, and git/gh never prompt.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { CommandError, DEFAULT_RUN_TIMEOUT_MS, run, runDefaults } from "../src/main/core/run.ts";

const hang = ["-e", "setTimeout(() => {}, 10000)"];

before(() => {
  runDefaults.timeoutMs = 200;
});
after(() => {
  runDefaults.timeoutMs = DEFAULT_RUN_TIMEOUT_MS;
});

test("the default is a minute", () => {
  assert.equal(DEFAULT_RUN_TIMEOUT_MS, 60_000);
});

test("a program given no timeout is killed after the default", async () => {
  const start = Date.now();
  await assert.rejects(run(process.execPath, hang), (e) => e instanceof CommandError && /timed out after/.test(e.message));
  assert.ok(Date.now() - start < 5000);
});

test("a longer timeout from the caller wins over the default", async () => {
  const out = await run(process.execPath, ["-e", "setTimeout(() => process.stdout.write('done'), 500)"], undefined, undefined, 5000);
  assert.equal(out, "done");
});

// git runs the alias in its own sh (Git for Windows ships one), which prints what it was given.
const prompts = ["-c", 'alias.prompts=!echo "$GIT_TERMINAL_PROMPT $GH_PROMPT_DISABLED"', "prompts"];

test("git is never allowed to prompt", async () => {
  assert.equal((await run("git", prompts, undefined, undefined, 10_000)).trim(), "0 1");
});

test("the caller's env cannot turn prompts back on, and its other keys still reach git", async () => {
  const out = await run("git", ["-c", 'alias.prompts=!echo "$GIT_TERMINAL_PROMPT $GH_PROMPT_DISABLED $SC_RUN_TEST"', "prompts"], undefined, { GIT_TERMINAL_PROMPT: "1", SC_RUN_TEST: "x" }, 10_000);
  assert.equal(out.trim(), "0 1 x");
});
