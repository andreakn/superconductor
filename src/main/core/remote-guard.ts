// The gate for every call a remote caller makes (a radio peer's invoke, Offstage's POST /api/invoke, a window
// looking at a peer): the channel must be in REMOTE_ALLOWED and its arguments must match its zod schema. A refusal
// is logged with its reason. The window's own ipcMain calls do not pass here: the window is trusted.
import { refusalReason, remoteAllowed } from "../../shared/remote-api.ts";
import { REMOTE_SCHEMAS } from "../../shared/remote-schemas.ts";
import type { z } from "zod";
import { log } from "./log.ts";

/** Logs a refused remote call and returns the reason. `via` says which entry point refused it. */
export function refuseRemote(channel: string, reason: string, via: string): string {
  log.warn("remote", `refused ${via} call to "${channel.slice(0, 80)}": ${reason}`);
  return reason;
}

/** The channel is not remote-callable: the reason (logged), or null when it is allowed. */
export function checkChannel(channel: string, via: string): string | null {
  return remoteAllowed(channel) ? null : refuseRemote(channel, refusalReason(channel), via);
}

/**
 * Channel and argument shape: the reason a remote call is refused (logged), or null when it may run. `schema` is the
 * one stored with the handler (handle() in index.ts); by default the channel's own in REMOTE_SCHEMAS.
 */
export function checkRemoteCall(channel: string, args: unknown[], via: string, schema: z.ZodType | undefined = REMOTE_SCHEMAS[channel]): string | null {
  const denied = checkChannel(channel, via);
  if (denied) return denied;
  if (!schema) return refuseRemote(channel, "no argument schema for this channel", via);
  const parsed = schema.safeParse(args);
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  const where = issue?.path.length ? ` (argument ${issue.path.join(".")})` : "";
  return refuseRemote(channel, `bad arguments${where}: ${issue?.message ?? "invalid"}`, via);
}

/** A registered channel: its handler and, when it is remote-callable, the zod schema of its arguments. */
export type HandlerEntry = { fn: (...args: any[]) => unknown; schema?: z.ZodType };

/** The entry handle() stores for a channel: its handler and the channel's schema (none for a local-only channel). */
export function handlerEntry(channel: string, fn: (...args: any[]) => unknown): HandlerEntry {
  return { fn, schema: REMOTE_SCHEMAS[channel] };
}

/**
 * Runs a remote caller's call (a radio peer, Offstage): refused, without running the handler, unless the channel is
 * on the allow-list and the arguments match its schema. The handler gets no IPC event (undefined).
 */
export function dispatchGuarded(handlers: ReadonlyMap<string, HandlerEntry>, channel: string, args: unknown[], via = "remote"): Promise<unknown> {
  const h = handlers.get(channel);
  if (!h) {
    refuseRemote(channel, "no such channel", via);
    return Promise.reject(new Error("Unknown request."));
  }
  const refused = checkRemoteCall(channel, args, via, h.schema);
  if (refused) return Promise.reject(new Error(`Refused: ${refused}.`));
  return Promise.resolve().then(() => h.fn(undefined, ...args));
}
