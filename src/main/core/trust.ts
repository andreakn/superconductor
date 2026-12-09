// Who Superconductor trusts on GitHub: the login gh is logged in as on this machine (`gh api user`), and
// no one else. Superconductor and its agents post as that login too, so "me" and "my agents" are the same
// author. Whole groups (authorAssociation OWNER/COLLABORATOR) are not trusted: a collaborator must not be
// able to send work to this machine's agents. Text by anyone else reaches an agent only when the user
// blesses it (core/blessings.ts); Copilot's reviews are the one other source (shared/github.ts isCopilotLogin).
import { run as runCommand } from "./run.ts";

export type TrustRunner = (file: string, args: string[]) => Promise<string>;

/** How long a failed lookup is remembered (no gh, not logged in): nothing is trusted meanwhile, and gh is not asked on every call. */
const RETRY_MS = 30_000;

/**
 * The trusted login, looked up once per run of the app (a successful answer is kept; a failed one is tried
 * again after 30 s). `undefined`: unknown, and then nobody is trusted but Copilot: every check fails closed.
 */
export class TrustedLogin {
  private run: TrustRunner;
  private now: () => number;
  private found: string | undefined;
  private failedAt: number | undefined;
  private inflight: Promise<string | undefined> | undefined;

  constructor(run: TrustRunner = (f, a) => runCommand(f, a), now: () => number = Date.now) {
    this.run = run;
    this.now = now;
  }

  /** The login gh is logged in as (lower-case compare with `same`), or undefined when gh cannot say. */
  login(): Promise<string | undefined> {
    if (this.found) return Promise.resolve(this.found);
    if (this.failedAt !== undefined && this.now() - this.failedAt < RETRY_MS) return Promise.resolve(undefined);
    this.inflight ??= this.run("gh", ["api", "user", "--jq", ".login"]).then(
      (out) => {
        const login = out.trim().split("\n")[0]?.trim();
        if (login && /^[A-Za-z0-9][A-Za-z0-9-]*(\[bot\])?$/.test(login)) this.found = login;
        else this.failedAt = this.now();
        this.inflight = undefined;
        return this.found;
      },
      () => {
        this.failedAt = this.now();
        this.inflight = undefined;
        return undefined;
      },
    );
    return this.inflight;
  }

  /** Forgets what was found (the user logged in as another account with `gh auth`). */
  forget(): void {
    this.found = undefined;
    this.failedAt = undefined;
  }
}

/** GitHub logins are case-insensitive. */
export const sameLogin = (a: string | undefined, b: string | undefined): boolean => Boolean(a && b && a.toLowerCase() === b.toLowerCase());

/**
 * Whether text written by `author` (last edited by `editor`, when someone did) is the trusted login's own.
 * Anyone with write access can edit another person's issue or comment, so an edit by anyone else than the
 * trusted login or the author themselves spoils it (fail closed: an unknown trusted login trusts nothing).
 */
export function isMine(me: string | undefined, author: string | undefined, editor?: string | null): boolean {
  if (!sameLogin(me, author)) return false;
  return !editor || sameLogin(editor, me);
}
