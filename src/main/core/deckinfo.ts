// Runs the user's info scripts (shared/deckinfo.ts) for the Stream Deck: the files in <data folder>/info, each as often
// as its name says, while a deck is there to show them. Nothing runs before the user made that folder (Configure →
// Stream Deck does), and never two of the same at once.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { failedInfo, type InfoBlock, infoFile, type InfoScript, type InfoStatus, parseInfo } from "../../shared/deckinfo.ts";

const TICK_MS = 1_000;
/** How often the folder is looked at for new and changed files. */
const LOOK_MS = 4_000;
const TIMEOUT_MS = 30_000;
const OUT_MAX = 256_000;
const AT_ONCE = 4;

type Script = InfoScript & { path: string; mtime: number; kind?: string; good: InfoBlock[]; due: number; kill?: () => void };
export type InfoDeps = {
  /** The bash to run .sh with. */
  bash(): Promise<string>;
  /** What the blocks say changed, or only how a script did. */
  changed(blocks: boolean): void;
  timeoutMs?: number;
};

/** What runs a file: the program and its arguments. Undefined when nothing here does. */
export function infoCommand(path: string, kind: string | undefined, bash: string, platform: NodeJS.Platform = process.platform): { file: string; args: string[]; node?: true } | undefined {
  const win = platform === "win32";
  if (kind === "sh") return { file: bash, args: ["-l", path] };
  if (kind === "cmd" || kind === "bat") return win ? { file: "cmd.exe", args: ["/d", "/c", path] } : undefined;
  if (kind === "exe") return win ? { file: path, args: [] } : undefined;
  if (kind === "ps1" && win) return { file: "powershell.exe", args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path] };
  if (kind === "js" || kind === "mjs" || kind === "cjs") return { file: process.execPath, args: [path], node: true };
  const run = kind === "py" ? [win ? "python" : "python3", path] : kind === "ps1" ? ["pwsh", "-NoProfile", "-File", path] : win ? undefined : [path];
  if (!run) return undefined;
  // Through a login shell, for the PATH the user has in a terminal: an app started from the desktop has a short one.
  return win ? { file: run[0], args: run.slice(1) } : { file: bash, args: ["-lc", 'exec "$0" "$@"', ...run] };
}

export class InfoScripts {
  readonly dir: string;
  private deps: InfoDeps;
  private scripts = new Map<string, Script>();
  private timer?: ReturnType<typeof setInterval>;
  private looked = 0;

  constructor(dir: string, deps: InfoDeps) {
    this.dir = dir;
    this.deps = deps;
  }

  private get list(): Script[] {
    return [...this.scripts.values()].sort((a, b) => a.file.localeCompare(b.file));
  }
  get blocks(): InfoBlock[] {
    return this.list.flatMap((s) => s.blocks);
  }
  status(): InfoStatus {
    this.look();
    return {
      dir: this.dir,
      made: existsSync(this.dir),
      scripts: this.list.map(({ file, name, everyMs, blocks, at, ms, error, running }) => ({ file, name, everyMs, blocks, ...(at === undefined ? {} : { at }), ...(ms === undefined ? {} : { ms }), ...(error ? { error } : {}), ...(running ? { running } : {}) })),
    };
  }

  /** The scripts run while somebody can see what they say. */
  setActive(on: boolean): void {
    if (on === Boolean(this.timer)) return;
    if (!on) {
      clearInterval(this.timer);
      this.timer = undefined;
      return;
    }
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.timer.unref?.();
    this.tick();
  }
  stop(): void {
    this.setActive(false);
    for (const s of this.scripts.values()) s.kill?.();
  }

  private tick(): void {
    const now = Date.now();
    if (now - this.looked >= LOOK_MS) this.look();
    const free = AT_ONCE - this.list.filter((s) => s.running).length;
    // The one waiting longest first.
    for (const s of this.list.filter((x) => !x.running && now >= x.due).sort((a, b) => a.due - b.due).slice(0, Math.max(0, free))) void this.run(s.file);
  }

  /** What is in the folder now: a new or changed script runs at once, one that went takes its blocks with it. */
  look(): void {
    this.looked = Date.now();
    const there = new Set<string>();
    let gone = false;
    let files: string[] = [];
    try {
      files = readdirSync(this.dir);
    } catch {
      // Not made yet.
    }
    for (const file of files.slice(0, 200)) {
      const path = join(this.dir, file);
      try {
        const st = statSync(path);
        const f = st.isFile() ? infoFile(file, process.platform !== "win32" && (st.mode & 0o111) !== 0) : undefined;
        if (!f || !infoCommand(path, f.kind, "bash")) continue;
        there.add(file);
        const had = this.scripts.get(file);
        if (had?.mtime === st.mtimeMs) continue;
        if (had) Object.assign(had, { mtime: st.mtimeMs, due: 0 });
        else this.scripts.set(file, { ...f, path, mtime: st.mtimeMs, blocks: [], good: [], due: 0 });
      } catch {
        // Gone between the two.
      }
    }
    for (const [file, s] of this.scripts)
      if (!there.has(file)) {
        s.kill?.();
        this.scripts.delete(file);
        gone = true;
      }
    if (gone) this.deps.changed(true);
  }

  /** Runs one now, unless it runs already. */
  async run(file: string): Promise<void> {
    const s = this.scripts.get(file);
    if (!s || s.running) return;
    s.running = true;
    const from = Date.now();
    s.due = from + s.everyMs;
    this.deps.changed(false);
    const was = JSON.stringify(s.blocks);
    try {
      s.good = parseInfo(await this.output(s), s);
      s.blocks = s.good;
      s.error = undefined;
    } catch (e) {
      s.error = e instanceof Error ? e.message : String(e);
      s.blocks = failedInfo(s, s.good);
    }
    s.running = undefined;
    s.at = Date.now();
    s.ms = s.at - from;
    // Removed meanwhile: nobody asks what it said.
    if (this.scripts.get(file) === s) this.deps.changed(JSON.stringify(s.blocks) !== was);
  }

  private async output(s: Script): Promise<string> {
    const cmd = infoCommand(s.path, s.kind, s.kind === "sh" || process.platform !== "win32" ? await this.deps.bash() : "bash");
    if (!cmd) throw new Error("Nothing here can run it.");
    const { ELECTRON_RUN_AS_NODE: _e, ...env } = process.env;
    const posix = process.platform !== "win32";
    return new Promise<string>((resolve, reject) => {
      const p = spawn(cmd.file, cmd.args, {
        cwd: this.dir,
        // A group of its own, so that what it started ends with it.
        detached: posix,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...env, SUPERCONDUCTOR_INFO: "1", GIT_TERMINAL_PROMPT: "0", ...(cmd.node ? { ELECTRON_RUN_AS_NODE: "1" } : {}) },
      });
      let [out, err, over] = ["", "", ""];
      s.kill = () => {
        if (p.pid === undefined) return;
        try {
          if (posix) process.kill(-p.pid, "SIGKILL");
          else spawn("taskkill", ["/pid", String(p.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" }).on("error", () => p.kill());
        } catch {
          // Ended already.
        }
      };
      const end = (why: string) => {
        over ||= why;
        s.kill?.();
      };
      const ms = this.deps.timeoutMs ?? TIMEOUT_MS;
      const timer = setTimeout(() => end(`It took more than ${Math.round(ms / 1000)} s, and was stopped.`), ms);
      const done = (fn: () => void) => {
        clearTimeout(timer);
        s.kill = undefined;
        fn();
      };
      p.stdout.setEncoding("utf8").on("data", (d: string) => {
        out += d;
        if (out.length > OUT_MAX) end("It printed too much, and was stopped.");
      });
      p.stderr.setEncoding("utf8").on("data", (d: string) => (err = (err + d).slice(-2_000)));
      p.on("error", (e) => done(() => reject(new Error((e as NodeJS.ErrnoException).code === "ENOENT" ? `${cmd.file} was not found.` : e.message))));
      p.on("close", (code) =>
        done(() => {
          const last = err.trim().split(/\r?\n/).slice(-3).join(" ").trim();
          if (over) reject(new Error(over));
          else if (code === 0) resolve(out);
          else reject(new Error(`It ended with ${code ?? "a signal"}${last ? `: ${last.slice(0, 400)}` : ""}`));
        }),
      );
    });
  }

  /** Makes the folder, with a word about how to write a script and one to begin from. */
  make(): void {
    if (existsSync(this.dir)) return;
    mkdirSync(this.dir, { recursive: true });
    writeFileSync(join(this.dir, "README.md"), README);
    writeFileSync(join(this.dir, "this-machine.1m.mjs"), EXAMPLE);
    this.look();
  }
}

const README = `# Info scripts for the Stream Deck

Each script in this folder runs every so often while a Stream Deck is in use, and what it prints is shown on the
deck's touch-screen (press the key for it until it shows Scripts), or on a key of its own. New and changed files are
noticed within a few seconds; how each did is under Configure → Stream Deck.

## The name says how often

    prod-errors.30s.sh      every 30 seconds (s, m, h or d; every minute when nothing is said)
    _prod-errors.30s.sh     put aside: it does not run (a leading _ or .)

.sh is run by bash (Git's on Windows), .js, .mjs and .cjs by Superconductor's own Node, .py by python3, .ps1 by
PowerShell; .cmd, .bat and .exe on Windows, and any executable file on macOS and Linux. A script has 30 seconds.

## What it prints

A value, and a line about it below if you like:

    12
    errors in the last hour

Or JSON, for one block or a list of them. Everything but \`value\` may be left out:

    [
      {
        "id": "checkout",             a name that stays the same, to lay the blocks out by
        "label": "Checkout errors",
        "value": 12,
        "sub": "3 in the last 5 min",
        "state": "bad",               ok, warn, bad or off: its colour; bad ones are counted on the deck's key
        "url": "https://…",           opened when it is touched (without one, the script runs again)
        "progress": 0.4,              0 to 1: a line under it
        "width": 1.5,                 how many dials wide, in halves (1 when nothing is said)
        "orchestra": "Shop"           only while the deck is on that orchestra, or on all of them
      }
    ]

A script that ends with an error keeps its last blocks, dimmed. The deck's setup screen can give each block another
place and width, and views of its own.

The scripts run as you, with your logins: treat this folder like your shell's own start-up files.
`;
const EXAMPLE = `// An example to begin from: change it, or delete it. How it works is in README.md.
import { statfsSync } from "node:fs";
import { homedir, uptime } from "node:os";

const disk = statfsSync(homedir());
const free = disk.bavail / disk.blocks;
const days = uptime() / 86_400;

console.log(
  JSON.stringify([
    { id: "disk", label: "Disk", value: \`\${Math.round((disk.bavail * disk.bsize) / 1e9)} GB\`, sub: "free", progress: 1 - free, state: free < 0.05 ? "bad" : free < 0.15 ? "warn" : "ok" },
    { id: "uptime", label: "Since restart", value: days >= 1 ? \`\${Math.floor(days)} d\` : \`\${Math.floor(days * 24)} h\` },
  ]),
);
`;
