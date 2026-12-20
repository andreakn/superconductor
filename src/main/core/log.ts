// A small rotating app log (pure Node fs). Logging never throws: a failing log must not break its callers.
import { appendFileSync, existsSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

export type LogLevel = "debug" | "info" | "warn" | "error";
const RANK: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

export interface Logger {
  debug(scope: string, msg: string, err?: unknown): void;
  info(scope: string, msg: string, err?: unknown): void;
  warn(scope: string, msg: string, err?: unknown): void;
  error(scope: string, msg: string, err?: unknown): void;
}

export interface LogOptions {
  file: string;
  /** Rotate before a write would take the file past this many bytes. */
  maxBytes?: number;
  /** Files kept in total: the live one and keep-1 rotated ones. */
  keep?: number;
  level?: LogLevel;
}

export const logPath = (dataDir: string): string => join(dataDir, "app.log");

function describe(err: unknown): string {
  if (err === undefined) return "";
  if (err instanceof Error) return ` :: ${err.stack ?? err.message}`;
  try {
    return ` :: ${typeof err === "string" ? err : JSON.stringify(err)}`;
  } catch {
    return ` :: ${String(err)}`;
  }
}

export function createLogger(opts: LogOptions): Logger {
  const { file, maxBytes = 5 * 1024 * 1024, keep = 3 } = opts;
  const threshold = RANK[opts.level ?? "debug"];
  const rotate = (): void => {
    const last = Math.max(1, keep - 1);
    rmSync(`${file}.${last}`, { force: true });
    for (let i = last - 1; i >= 1; i--) if (existsSync(`${file}.${i}`)) renameSync(`${file}.${i}`, `${file}.${i + 1}`);
    if (existsSync(file)) renameSync(file, `${file}.1`);
  };
  const write = (level: LogLevel, scope: string, msg: string, err?: unknown): void => {
    if (RANK[level] < threshold) return;
    try {
      const line = `${new Date().toISOString()} ${level.toUpperCase()} [${scope}] ${msg}${describe(err)}\n`.replace(/\n(?=.)/g, "\n  ");
      let size = 0;
      try {
        size = statSync(file).size;
      } catch {
        size = 0;
      }
      if (size > 0 && size + Buffer.byteLength(line) > maxBytes) rotate();
      appendFileSync(file, line);
    } catch {
      // Never let logging break the caller.
    }
  };
  return {
    debug: (s, m, e) => write("debug", s, m, e),
    info: (s, m, e) => write("info", s, m, e),
    warn: (s, m, e) => write("warn", s, m, e),
    error: (s, m, e) => write("error", s, m, e),
  };
}

const consoleLogger: Logger = {
  debug: () => {},
  info: () => {},
  warn: (s, m, e) => console.warn(`[${s}] ${m}`, e ?? ""),
  error: (s, m, e) => console.error(`[${s}] ${m}`, e ?? ""),
};
let current: Logger = consoleLogger;

/** Sets the module-level default logger, writing to <dataDir>/app.log. */
export function initLog(dataDir: string, opts: Partial<LogOptions> = {}): Logger {
  current = createLogger({ file: logPath(dataDir), ...opts });
  return current;
}

/** The default logger; every call goes to whatever initLog set up (console until then). */
export const log: Logger = {
  debug: (s, m, e) => current.debug(s, m, e),
  info: (s, m, e) => current.info(s, m, e),
  warn: (s, m, e) => current.warn(s, m, e),
  error: (s, m, e) => current.error(s, m, e),
};
