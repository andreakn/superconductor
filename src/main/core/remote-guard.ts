// The gate for every call a remote caller makes (a radio peer's invoke, Offstage's POST /api/invoke, a window
// looking at a peer): the channel must be in REMOTE_ALLOWED and its arguments must match its zod schema. A refusal
// is logged with its reason. The window's own ipcMain calls do not pass here: the window is trusted.
import { refusalReason, remoteAllowed } from "../../shared/remote-api.ts";
import { REMOTE_SCHEMAS } from "../../shared/remote-schemas.ts";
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

/** Channel and argument shape: the reason a remote call is refused (logged), or null when it may run. */
export function checkRemoteCall(channel: string, args: unknown[], via: string): string | null {
  const denied = checkChannel(channel, via);
  if (denied) return denied;
  const schema = REMOTE_SCHEMAS[channel];
  if (!schema) return refuseRemote(channel, "no argument schema for this channel", via);
  const parsed = schema.safeParse(args);
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  const where = issue?.path.length ? ` (argument ${issue.path.join(".")})` : "";
  return refuseRemote(channel, `bad arguments${where}: ${issue?.message ?? "invalid"}`, via);
}
