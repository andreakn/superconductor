#!/usr/bin/env node
// sc: Superconductor from a terminal or another agent's shell, over Offstage's HTTP API (docs/api.md).
// It pairs as a device (a one-time code from Configure → System → Remote access), keeps the device's token in a
// per-user file, and sends it as a Bearer token. Plain Node (global fetch), no dependencies, every OS.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { dirname, join } from "node:path";

const HELP = `sc: drive a running Superconductor through Offstage's API (docs/api.md)

Usage:
  sc pair <url> <code> [--name <device>]     pair with the 6-digit code (Configure → System → Remote access)
  sc status [--json] [--hall <id>]           features and chats
  sc feature new <title> [--repo <r>]... [--text "…"] [--size sketch|piece|symphony] [--agent claude|copilot]
  sc wish add <repo> <title> [--body "…" | --body-file <file>]
  sc chat send <chatId|feature> <text…>      a feature (name or id) means its central chat; "-" reads stdin
  sc invoke <channel> [jsonArgs]             any channel on the allow-list; jsonArgs is a JSON array
  sc help

Where:
  The url and token are kept in ${configPath()}
  SC_URL and SC_TOKEN override them; SC_CONFIG names another file.`;

class Usage extends Error {}
class Failed extends Error {}

function configPath() {
  return process.env.SC_CONFIG || join(homedir(), ".config", "superconductor", "sc.json");
}
function readConfig() {
  const file = configPath();
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Failed(`${file} is not JSON: pair again.`);
  }
}
function writeConfig(cfg) {
  const file = configPath();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`, { mode: 0o600 });
  try {
    chmodSync(file, 0o600); // the mode above only applies to a new file (and is ignored on Windows)
  } catch {}
}

/** The base URL, ending in "/" (on Ether it carries the relay channel's path, so API paths are relative to it). */
function baseOf(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new Usage(`Not a URL: ${url}`);
  }
  if (!u.pathname.endsWith("/")) u.pathname += "/";
  u.search = "";
  u.hash = "";
  return u.toString();
}

function connection() {
  const cfg = readConfig();
  const url = process.env.SC_URL || cfg.url;
  if (!url) throw new Failed("Not paired: run sc pair <url> <code> first (or set SC_URL and SC_TOKEN).");
  return { base: baseOf(url), token: process.env.SC_TOKEN || cfg.token };
}

/** One API call: the JSON answer, or Failed with the server's error. */
async function call(method, path, body) {
  const { base, token } = connection();
  const headers = { accept: "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  if (method !== "GET") {
    headers["x-superconductor"] = "1";
    headers["content-type"] = "application/json";
  }
  let res;
  try {
    res = await fetch(new URL(path, base), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (e) {
    throw new Failed(`Cannot reach ${base}: ${e.cause?.message ?? e.message}`);
  }
  return answer(res);
}
async function answer(res) {
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) throw new Failed(data?.error ?? `HTTP ${res.status}`);
  return data;
}

/** A channel's value; a Result ({ok, value} / {ok:false, error}) is unwrapped, its error thrown. */
async function invoke(channel, args) {
  const { value } = await call("POST", "api/invoke", { channel, args });
  if (value && typeof value === "object" && typeof value.ok === "boolean" && Object.keys(value).every((k) => k === "ok" || k === "value" || k === "error")) {
    if (!value.ok) throw new Failed(value.error ?? "Failed.");
    return value.value;
  }
  return value;
}

/** Splits arguments into positionals and options; `multi` options repeat, `flags` take no value. */
function parse(argv, { flags = [], multi = [], options = [] } = {}) {
  const pos = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--") {
      pos.push(...argv.slice(i + 1));
      break;
    }
    if (!a.startsWith("--") || a === "-") {
      pos.push(a);
      continue;
    }
    const eq = a.indexOf("=");
    const name = eq > 0 ? a.slice(2, eq) : a.slice(2);
    if (flags.includes(name)) {
      opts[name] = true;
      continue;
    }
    if (!options.includes(name) && !multi.includes(name)) throw new Usage(`Unknown option --${name}.`);
    const v = eq > 0 ? a.slice(eq + 1) : argv[++i];
    if (v === undefined) throw new Usage(`--${name} needs a value.`);
    if (multi.includes(name)) (opts[name] ??= []).push(v);
    else opts[name] = v;
  }
  return { pos, opts };
}

async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
}
const out = (s) => process.stdout.write(`${s}\n`);

async function pair(argv) {
  const { pos, opts } = parse(argv, { options: ["name"] });
  if (pos.length !== 2) throw new Usage("sc pair <url> <code> [--name <device>]");
  const base = baseOf(pos[0]);
  let res;
  try {
    res = await fetch(new URL("api/pair", base), {
      method: "POST",
      headers: { "content-type": "application/json", "x-superconductor": "1" },
      body: JSON.stringify({ code: pos[1], name: opts.name ?? `sc on ${hostname()}` }),
    });
  } catch (e) {
    throw new Failed(`Cannot reach ${base}: ${e.cause?.message ?? e.message}`);
  }
  await answer(res);
  const cookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie") ?? ""];
  const token = cookies.map((c) => /(?:^|[;,\s])sc_remote=([^;,\s]+)/.exec(c)?.[1]).find(Boolean);
  if (!token) throw new Failed("Paired, but no token came back (a proxy dropped Set-Cookie?).");
  writeConfig({ url: base, token });
  out(`Paired with ${base} (token kept in ${configPath()}).`);
}

function prLine(prs) {
  return (prs ?? []).map((p) => `${p.repo} ${p.state.toLowerCase()}${p.checks !== "none" ? `/${p.checks}` : ""}`).join(", ");
}
async function status(argv) {
  const { pos, opts } = parse(argv, { flags: ["json"], options: ["hall"] });
  if (pos.length) throw new Usage("sc status [--json] [--hall <id>]");
  const o = await call("GET", `api/overview${opts.hall ? `?hall=${encodeURIComponent(opts.hall)}` : ""}`);
  if (opts.json) return out(JSON.stringify(o, null, 2));
  out(`${o.label}${o.device ? ` (as ${o.device})` : ""}`);
  out(`\nFeatures (${o.features.length})`);
  for (const f of o.features) {
    const prs = prLine(f.prs);
    out(`  ${f.name}  ${f.title ?? ""}${f.status ? `  [${f.status}]` : ""}${prs ? `  PRs: ${prs}` : ""}  id=${f.id}`);
  }
  const names = new Map(o.features.map((f) => [f.id, f.name]));
  out(`\nChats (${o.chats.length})`);
  for (const c of o.chats) {
    const state = c.waiting ? "waiting" : c.running ? "running" : "idle";
    out(`  ${c.id}  ${state}  ${names.get(c.featureId) ?? c.featureId}${c.repo ? `/${c.repo}` : " (central)"}  ${c.title}`);
  }
  if (o.wishes?.length) {
    out(`\nWishes waiting for you (${o.wishes.length})`);
    for (const w of o.wishes) out(`  ${w.repo}#${w.number}  ${w.title}  ${w.url}`);
  }
}

async function featureNew(argv) {
  const { pos, opts } = parse(argv, { multi: ["repo"], options: ["text", "size", "agent"] });
  if (pos.length !== 1) throw new Usage('sc feature new <title> [--repo <r>]... [--text "…"] [--size sketch|piece|symphony] [--agent claude|copilot]');
  if (opts.size && !["sketch", "piece", "symphony"].includes(opts.size)) throw new Usage("--size is sketch, piece or symphony.");
  const input = { title: pos[0], repos: opts.repo ?? [] };
  if (opts.text) input.text = opts.text;
  if (opts.size) input.size = opts.size;
  if (opts.agent) input.agent = opts.agent;
  const f = await invoke("feature:create", [input]);
  out(`Created ${f?.name ?? "a feature"} (id ${f?.id ?? "?"}).`);
}

async function wishAdd(argv) {
  const { pos, opts } = parse(argv, { options: ["body", "body-file"] });
  if (pos.length !== 2 || (opts.body !== undefined && opts["body-file"] !== undefined)) throw new Usage('sc wish add <repo> <title> [--body "…" | --body-file <file>]');
  let body = opts.body ?? "";
  if (opts["body-file"] !== undefined) {
    try {
      body = opts["body-file"] === "-" ? await readStdin() : readFileSync(opts["body-file"], "utf8");
    } catch (e) {
      throw new Failed(`Cannot read ${opts["body-file"]}: ${e.message}`);
    }
  }
  const r = await call("POST", "api/wishes", { repo: pos[0], title: pos[1], body });
  out(`Wish #${r.number}: ${r.url}`);
}

async function chatSend(argv) {
  const { pos } = parse(argv);
  if (pos.length < 2) throw new Usage("sc chat send <chatId|feature> <text…> (or - to read stdin)");
  const [target, ...words] = pos;
  const text = words.length === 1 && words[0] === "-" ? await readStdin() : words.join(" ");
  if (!text.trim()) throw new Usage("Nothing to send.");
  const o = await call("GET", "api/overview");
  let chat = o.chats.find((c) => c.id === target);
  if (!chat) {
    const f = o.features.find((x) => x.id === target) ?? o.features.find((x) => x.name === target);
    if (!f) throw new Failed(`No chat or feature "${target}" (see sc status).`);
    chat = o.chats.find((c) => c.featureId === f.id && !c.repo);
    if (!chat) throw new Failed(`${f.name} has no central chat.`);
  }
  await invoke("chat:send", [chat.id, text]);
  out(`Sent to ${chat.id}.`);
}

async function invokeCmd(argv) {
  const { pos } = parse(argv);
  if (pos.length < 1 || pos.length > 2) throw new Usage("sc invoke <channel> [jsonArgs]");
  let args = [];
  if (pos[1] !== undefined) {
    try {
      args = JSON.parse(pos[1] === "-" ? await readStdin() : pos[1]);
    } catch {
      throw new Usage("jsonArgs is not JSON (a JSON array of the channel's arguments).");
    }
    if (!Array.isArray(args)) args = [args];
  }
  const { value } = await call("POST", "api/invoke", { channel: pos[0], args });
  out(JSON.stringify(value ?? null, null, 2));
  if (value && typeof value === "object" && value.ok === false) process.exitCode = 1;
}

async function main(argv) {
  const [cmd, sub, ...rest] = argv;
  switch (cmd) {
    case undefined:
    case "help":
    case "--help":
    case "-h":
      return out(HELP);
    case "pair":
      return pair(argv.slice(1));
    case "status":
      return status(argv.slice(1));
    case "invoke":
      return invokeCmd(argv.slice(1));
    case "feature":
      if (sub === "new") return featureNew(rest);
      break;
    case "wish":
      if (sub === "add") return wishAdd(rest);
      break;
    case "chat":
      if (sub === "send") return chatSend(rest);
      break;
  }
  throw new Usage(`Unknown command: ${argv.join(" ")} (see sc help).`);
}

main(process.argv.slice(2)).catch((e) => {
  if (e instanceof Usage) {
    process.stderr.write(`sc: ${e.message}\n`);
    process.exit(2);
  }
  process.stderr.write(`sc: ${e instanceof Failed ? e.message : (e?.stack ?? String(e))}\n`);
  process.exit(1);
});
