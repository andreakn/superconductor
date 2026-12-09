// What a peer on the radio station may call, and which version of that protocol this build speaks.
// A peer is shown with "update needed" when its version differs (the calls would not match).

/** Version of the radio protocol's calls and events (stage 2: generic invoke, events, version). */
export const REMOTE_API_VERSION = 2;

/**
 * Channels that act on the machine they run on, through its window, shell or terminals. A peer may not call
 * them (the window does not send them to a peer either). Stage 3 makes them remote-aware one by one.
 */
const LOCAL_ONLY = new Set([
  "shell:openPath",
  "shell:openUrl",
  "artifacts:open",
  "apps:open",
  "apps:vscodeAt",
  "chat:pickFiles",
  "config:pickFolder",
  "config:terminalFont",
  "agents:logins",
  "run:browse",
  "azure:login",
  "app:update",
  "app:updateWhenIdle",
]);

/** Local to this window: the radio station's own controls, the remote-access switch, this machine's halls and Spotify playlist, never sent. */
export function localChannel(channel: string): boolean {
  return channel.startsWith("radio:") || channel.startsWith("remote:") || channel.startsWith("spotify:") || channel.startsWith("halls:");
}

/**
 * Channels that run on the window that asks, never on a peer: the radio's own, opening a link (a PR's or an
 * issue's page opens here, wherever the feature is), and picking files to attach (they are sent as their bytes).
 */
export function runsHere(channel: string): boolean {
  return localChannel(channel) || channel === "shell:openUrl" || channel === "chat:pickFiles";
}

/** A channel a peer may not call: local-only ones, the terminals (term:*), and this instance's own controls. */
export function remoteDenied(channel: string): boolean {
  return localChannel(channel) || channel.startsWith("term:") || LOCAL_ONLY.has(channel);
}
