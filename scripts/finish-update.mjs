// The last step of an update on Windows, where nothing can replace the files a running program holds. The app
// (src/main/core/updater.ts, swapAfterQuit) has the new version ready in .superconductor-update/next, starts this
// script and quits. This waits for it to end, swaps node_modules and out, and starts the app again. The app may be
// on a machine nobody sits at, so it always ends with the app started: what fails is undone, and the old version
// starts and says why (result.json). It uses Node's own modules only: node_modules is what it replaces.
// The app that starts it is the version before the update: keep reading the job.json older versions write.
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const { pid, root, command, running, waits = {} } = JSON.parse(readFileSync(process.argv[2], "utf8"));
/**
 * ms: until the old app is ended, until what still holds its files is ended, until a move is given up, how long the
 * new version is watched, and how long it may take to say it started.
 */
const { quit = 30_000, holders = 10_000, move: giveUp = 90_000, watch = 60_000, ready = 180_000 } = waits;
const stage = join(root, ".superconductor-update");
/** The app writes it once it is up (startedAfterUpdate): one that fails while loading shows a dialog and runs on. */
const startedFile = join(stage, "started");
const next = join(stage, "next");
const previous = join(stage, "previous");
const PARTS = ["node_modules", "out"];
/** Holds this script's pid while it runs: another update waits for it (helperDone), as they share the folder. */
const helperFile = join(stage, "helper");

const lines = [];
const log = (line) => {
  lines.push(line);
  try {
    appendFileSync(join(stage, "update.log"), `${new Date().toISOString()} ${line}\n`);
  } catch {
    // The log must never stop the update.
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = () => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
};

/** Windows: ends the programs started from the app's node_modules (an agent, a helper of Electron's) that outlived it. */
function endHolders() {
  if (process.platform !== "win32") return;
  const script =
    "Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($env:SC_HELD, 'OrdinalIgnoreCase') } | ForEach-Object { $_.Name; Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }";
  try {
    const ended = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      encoding: "utf8",
      env: { ...process.env, SC_HELD: join(root, "node_modules") + "\\" },
      timeout: 60_000,
      windowsHide: true,
    });
    log(`Ended what still ran from node_modules: ${ended.trim().split(/\s+/).join(", ") || "nothing"}.`);
  } catch (e) {
    log(`Could not look for programs that still run from node_modules: ${e.message}`);
  }
}

/** Renames, trying again while a file inside is in use (the app's last helpers, a virus scanner). */
async function move(from, to) {
  const start = Date.now();
  let asked = false;
  for (;;) {
    try {
      renameSync(from, to);
      return;
    } catch (e) {
      if (!["EBUSY", "EPERM", "EACCES", "ENOTEMPTY"].includes(e.code) || Date.now() - start > giveUp) throw e;
      if (!asked && Date.now() - start > holders) {
        asked = true;
        endHolders();
      }
    }
    await sleep(500);
  }
}

/** Puts the old version back: what was swapped in goes away, what was swapped out returns. */
async function undo() {
  for (const part of PARTS) {
    if (!existsSync(join(previous, part))) continue;
    if (existsSync(join(root, part))) await move(join(root, part), join(next, part));
    await move(join(previous, part), join(root, part));
  }
}

/** Starts the app; `ended` is its exit code once it has ended (-1: it never started, or was killed). */
function start() {
  const child = spawn(command[0], command.slice(1), { cwd: root, detached: true, stdio: "ignore" });
  const app = { child, ended: undefined };
  child.once("error", (e) => {
    log(`Could not start ${command[0]}: ${e.message}`);
    app.ended = -1;
  });
  child.once("exit", (code) => (app.ended = code ?? -1));
  child.unref();
  return app;
}

/** Starts the new version and watches it: why it is no good, or undefined. */
async function tryNew() {
  rmSync(startedFile, { force: true });
  const app = start();
  const since = Date.now();
  for (;;) {
    await sleep(200);
    if (app.ended) return `stopped as soon as it started (exit ${app.ended})`;
    if (app.ended === 0) return undefined; // the user quit it
    const ms = Date.now() - since;
    if (ms > watch && existsSync(startedFile)) return undefined;
    if (ms > ready) {
      app.child.kill("SIGKILL");
      return "did not finish starting";
    }
  }
}

async function failed(error) {
  log(error);
  try {
    await undo();
  } catch (e) {
    log(`Could not put the old version back: ${e.message}`);
  }
  // Written last: a build made after this moment is a newer version, and the failure history (afterUpdate).
  writeFileSync(join(stage, "result.json"), JSON.stringify({ error, at: new Date().toISOString(), running, log: lines }));
  start();
  await sleep(1000); // a start that fails is logged
}

async function main() {
  writeFileSync(helperFile, String(process.pid));
  log(`Waiting for Superconductor (${pid}) to quit.`);
  const asked = Date.now();
  while (alive()) {
    if (Date.now() - asked > quit) {
      log("It did not quit: ending it.");
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // It ended just now.
      }
      await sleep(1000);
      break;
    }
    await sleep(200);
  }
  try {
    mkdirSync(previous, { recursive: true });
    for (const part of PARTS) {
      if (existsSync(join(root, part))) await move(join(root, part), join(previous, part));
      await move(join(next, part), join(root, part));
    }
  } catch (e) {
    return failed(`The new version could not be put in place (the old one runs on): ${e.message}`);
  }
  log("The new version is in place: starting it.");
  const bad = await tryNew();
  if (bad) return failed(`The new version ${bad}, so the old one is back.`);
  log("Updated.");
  for (const old of ["result.json", "job.json", "started", "next", "previous", "helper"]) {
    try {
      rmSync(join(stage, old), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    } catch {
      // The next update clears it.
    }
  }
}

await main();
