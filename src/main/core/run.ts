// Running external programs. Always execFile with an argument array, never a
// shell string, so quoting behaves the same on macOS, Linux and Windows.
import { execFile } from "node:child_process";
import { basename } from "node:path";

export class CommandError extends Error {
  readonly stderr: string;
  constructor(message: string, stderr: string) {
    super(message);
    this.stderr = stderr;
  }
}

/** How long a program may run when the caller does not say: a hung git or gh call must not stall whoever awaits it. */
export const DEFAULT_RUN_TIMEOUT_MS = 60_000;
/** For calls that talk to the network at length (fetch, push, pull, rebase, worktree add, pr checkout). */
export const LONG_RUN_TIMEOUT_MS = 5 * 60_000;
/** The default in force (tests lower it so they need not wait a minute). */
export const runDefaults = { timeoutMs: DEFAULT_RUN_TIMEOUT_MS };

/** Nobody can answer a prompt from git or gh here: they fail instead of waiting forever for a password. */
export const NO_PROMPT_ENV: Readonly<Record<string, string>> = { GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1" };
const isGitOrGh = (file: string) => /^(git|gh)$/i.test(basename(file).replace(/\.exe$/i, ""));
/** The environment for a direct execFile/spawn of git or gh: the process's, with prompts off. */
export const noPromptEnv = (): NodeJS.ProcessEnv => ({ ...process.env, ...NO_PROMPT_ENV });

/** timeout (ms): the program is killed after it (DEFAULT_RUN_TIMEOUT_MS when not given; 0 for none), and the promise rejects. */
export function run(file: string, args: string[], cwd?: string, env?: Record<string, string>, timeout?: number): Promise<string> {
  const ms = timeout ?? runDefaults.timeoutMs;
  const extra = isGitOrGh(file) ? { ...env, ...NO_PROMPT_ENV } : env;
  return new Promise((resolve, reject) => {
    const options = { cwd, maxBuffer: 64 * 1024 * 1024, windowsHide: true, ...(extra ? { env: { ...process.env, ...extra } } : {}), ...(ms > 0 ? { timeout: ms } : {}) };
    execFile(file, args, options, (err, stdout, stderr) => {
      if (err) {
        const killed = (err as { killed?: boolean }).killed && ms > 0;
        const detail = killed ? `timed out after ${Math.round(ms / 1000)} s` : String(stderr).trim() || err.message;
        reject(new CommandError(`${file} ${args.join(" ")}: ${detail}`, String(stderr)));
      } else {
        resolve(String(stdout));
      }
    });
  });
}

export const git = (cwd: string, ...args: string[]) => run("git", args, cwd).then((s) => s.trim());
/** git with its own timeout, for the long operations (LONG_RUN_TIMEOUT_MS). */
export const gitLong = (cwd: string, ...args: string[]) => run("git", args, cwd, undefined, LONG_RUN_TIMEOUT_MS).then((s) => s.trim());
