// A promise given up on after a while: for work that may hang on a call that never answers
// (a git or gh process, a network request), so whoever awaits it can go on.

export class TimeoutError extends Error {}

/** `p`, or a rejection ("<what> took more than N minutes") once `ms` have passed; the timer is cleared when `p` settles first. */
export function withTimeout<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(`${what} took more than ${spell(ms)}`)), ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/** "2 minutes", "1 minute", "30 seconds", "200 ms". */
function spell(ms: number): string {
  if (ms >= 60_000 && ms % 60_000 === 0) return `${ms / 60_000} minute${ms === 60_000 ? "" : "s"}`;
  if (ms >= 1000 && ms % 1000 === 0) return `${ms / 1000} second${ms === 1000 ? "" : "s"}`;
  return `${ms} ms`;
}
