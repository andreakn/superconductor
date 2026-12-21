// Which pages the agents' Screenshot and ReadPage tools (and the window's Preview
// tab) may open: only programs on this machine that the feature's Run tab knows,
// by the port a run script declares (`# url: http://localhost:$DEVTOOLS_PORT/`).
// Pure, so the rules are tested without Electron.
import type { RunOverview, RunScript } from "./types.ts";

/** Host names that are this machine (URL.hostname keeps the brackets of an IPv6 address). */
export const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

const parse = (url: string): URL | undefined => {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
};

const portOf = (u: URL) => Number(u.port || (u.protocol === "https:" ? 443 : 80));

/** http(s) on this machine: what the preview webview and the hidden page browser may load. */
export function isLocalPage(url: string): boolean {
  const u = parse(url);
  return Boolean(u && /^https?:$/.test(u.protocol) && LOCAL_HOSTS.includes(u.hostname));
}

/** A declared URL's port, with 0.0.0.0 (listen everywhere) read as this machine; undefined when it is elsewhere. */
function declaredPort(url: string): number | undefined {
  const u = parse(url);
  if (!u || !/^https?:$/.test(u.protocol) || ![...LOCAL_HOSTS, "0.0.0.0"].includes(u.hostname)) return undefined;
  return portOf(u);
}

/** A declared URL as one to open (0.0.0.0 becomes localhost). */
const openable = (url: string) => {
  const u = new URL(url);
  if (u.hostname === "0.0.0.0") u.hostname = "localhost";
  return u.href;
};

type Program = { repo: string; script: RunScript };

/**
 * The page a Screenshot or ReadPage call opens, or why it may not.
 * Without a url: the first running program with a declared URL, in `repo` first (the repo chat's), then in any repo.
 * With one: http(s) on localhost, at the port a running program of this feature declares (any path).
 */
export function knownPageUrl(ov: RunOverview, url?: string, repo?: string): { url: string } | { error: string } {
  const programs: Program[] = ov.repos.flatMap((r) => r.scripts.map((script) => ({ repo: r.repo, script })));
  const declared = programs.filter((p) => p.script.urls.some((u) => declaredPort(u.url) !== undefined));
  const running = declared.filter((p) => p.script.state === "running");
  const startOne = "Start one with StartProgram (or the user's Run tab).";
  if (!url?.trim()) {
    const pick = running.find((p) => p.repo === repo) ?? running[0];
    if (!pick) return { error: `No running program declares a URL in this feature. ${startOne}` };
    const first = pick.script.urls.find((u) => declaredPort(u.url) !== undefined)!;
    return { url: openable(first.url) };
  }
  const u = parse(url.trim());
  if (!u) return { error: `Not a URL: ${url}` };
  if (!/^https?:$/.test(u.protocol)) return { error: `Only http(s) pages of programs in the Run tab can be opened, not ${u.protocol} URLs.` };
  if (!LOCAL_HOSTS.includes(u.hostname))
    return { error: `Only pages on this machine (localhost) that the Run tab knows can be opened; ${u.hostname} is not one. External sites are not supported yet.` };
  const port = portOf(u);
  const owner = declared.find((p) => p.script.urls.some((d) => declaredPort(d.url) === port));
  if (!owner) {
    const ports = [...new Set(declared.flatMap((p) => p.script.urls.map((d) => declaredPort(d.url)).filter((x) => x !== undefined)))];
    return {
      error: ports.length
        ? `Port ${port} is not declared by any program in this feature's Run tab (declared: ${ports.join(", ")}).`
        : `No program in this feature declares a URL (a "# url: http://localhost:$DEVTOOLS_PORT/" line in its run script). ${startOne}`,
    };
  }
  if (owner.script.state !== "running") return { error: `${owner.repo}'s ${owner.script.label} (port ${port}) is not running. ${startOne}` };
  return { url: u.href };
}

/** A declared URL as a page to open on this machine (0.0.0.0 read as localhost); undefined when it is elsewhere. */
export const localPageOf = (url: string): string | undefined => (declaredPort(url) === undefined ? undefined : openable(url));

/** The page a running program's Preview tab shows: its first declared URL on this machine; undefined when it has none or is not running. */
export function previewUrlOf(s: RunScript): string | undefined {
  if (s.state !== "running") return undefined;
  return s.urls.map((u) => localPageOf(u.url)).find(Boolean);
}

/**
 * The guard for a <webview> about to attach (main's will-attach-webview): no preload, no Node, isolated, sandboxed,
 * in the preview partition, and only a page on this machine. Returns false when it must not attach at all.
 */
export function guardWebview(prefs: Record<string, unknown>, params: Record<string, unknown>, partition: string): boolean {
  delete prefs.preload;
  delete prefs.preloadURL;
  prefs.nodeIntegration = false;
  prefs.nodeIntegrationInSubFrames = false;
  prefs.contextIsolation = true;
  prefs.sandbox = true;
  prefs.webSecurity = true;
  prefs.partition = partition;
  delete params.preload;
  params.partition = partition;
  return typeof params.src === "string" && isLocalPage(params.src);
}
