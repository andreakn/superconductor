import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, mock, test } from "node:test";
import { infoCommand, InfoScripts } from "../src/main/core/deckinfo.ts";
import { ClaudeProvider, type QueryFn } from "../src/main/core/agents/claude.ts";
import { claudeLimitEvent, claudeLimits, copilotLimits, PlanWatch } from "../src/main/core/planusage.ts";
import { findBash } from "../src/main/core/scripts.ts";
import { failedInfo, type InfoBlock, infoEvery, infoFile, packInfo, parseInfo, planForecast, type PlanUsage } from "../src/shared/deckinfo.ts";

const s = { file: "prod-errors.30s.sh", name: "prod-errors" };

test("a script's name says how often it runs, and what runs it", () => {
  const at = (f: string, x = false) => {
    const r = infoFile(f, x);
    return r && [r.name, r.everyMs, r.kind];
  };
  assert.deepEqual(at("prod-errors.30s.sh"), ["prod-errors", 30_000, "sh"]);
  assert.deepEqual(at("orders.5m.mjs"), ["orders", 300_000, "mjs"]);
  assert.deepEqual(at("orders.sh"), ["orders", 60_000, "sh"], "a minute when none is said");
  assert.deepEqual(at("fast.0s.py"), ["fast", 2_000, "py"], "never oftener than this");
  assert.deepEqual(at("api.v2.1h.sh"), ["api.v2", 3_600_000, "sh"]);
  assert.deepEqual(at("queue.10s", true), ["queue", 10_000, undefined], "one that may be run needs no ending");
  assert.deepEqual(at("queue", true), ["queue", 60_000, undefined]);
  for (const f of ["README.md", "notes.txt", "_later.1m.sh", ".DS_Store", "orders.1m.sh.off"]) assert.equal(at(f, true), undefined, f);
  assert.equal(at("queue.10s"), undefined, "and one that may not is none");
  assert.deepEqual([30_000, 60_000, 90_000, 3_600_000].map(infoEvery), ["30s", "1m", "90s", "1h"]);
});

test("what a script prints: a value and a line about it, one block, or a list", () => {
  assert.deepEqual(parseInfo("12\nerrors in the last hour\n", s), [{ id: "prod-errors", script: s.file, label: "Prod errors", value: "12", sub: "errors in the last hour", wide: 2 }]);
  assert.deepEqual(parseInfo("\u001b[31m12\u001b[0m", s)[0].value, "12", "without a terminal's colours");
  assert.deepEqual(parseInfo("", s), []);
  assert.deepEqual(parseInfo("[]", s), []);
  assert.equal(parseInfo("[main] 3 commits", s)[0].value, "[main] 3 commits");
  assert.deepEqual(parseInfo(JSON.stringify({ value: 0, state: "error", progress: 7, width: 1.5, url: "http://grafana.local/d/1", orchestra: "Shop" }), s), [
    { id: "prod-errors", script: s.file, label: "Prod errors", value: "0", tone: "bad", url: "http://grafana.local/d/1", at: 1, wide: 3, orchestra: "Shop" },
  ]);
  const two = parseInfo(JSON.stringify([{ id: "checkout", value: 1 }, { label: "Search", value: true }, { id: "checkout", value: 2 }, 7]), s);
  assert.deepEqual(two.map((b) => [b.id, b.label, b.value]), [["prod-errors/checkout", "Checkout", "1"], ["prod-errors/2", "Search", "yes"], ["prod-errors/checkout-3", "Checkout", "2"], ["prod-errors/4", "Prod errors", "7"]]);
  assert.throws(() => parseInfo('{"value": 1', s), /cannot be read/);
  for (const url of ["file:///etc/passwd", "javascript:alert(1)", "https://a b"]) assert.equal(parseInfo(JSON.stringify({ value: 1, url }), s)[0].url, undefined, url);
  assert.equal(parseInfo(JSON.stringify({ value: "a\u202eb\nc" }), s)[0].value, "a b c");
});

test("a run that failed keeps what was there, dimmed", () => {
  const had = parseInfo(JSON.stringify([{ id: "a", value: 4, state: "bad" }]), s);
  assert.deepEqual(failedInfo(s, had).map((b) => [b.id, b.value, b.tone]), [["prod-errors/a", "4", "off"]]);
  assert.deepEqual(failedInfo(s, []).map((b) => [b.id, b.value, b.tone]), [["prod-errors", "–", "off"]]);
});

test("blocks lay themselves out, each as wide as it says, over as many views as they need", () => {
  const b = (id: string, wide: number): InfoBlock => ({ id, script: "x", label: id, value: "1", wide });
  const laid = (l: InfoBlock[], room: number) => packInfo(l, room).map((v) => v.map((p) => `${p.block.id}${p.wide}`).join(" "));
  assert.deepEqual(laid([], 12), []);
  assert.deepEqual(laid([b("a", 2), b("b", 6), b("c", 4), b("d", 3)], 12), ["a2 b6 c4", "d3"]);
  assert.deepEqual(laid([b("a", 24), b("b", 1)], 8), ["a8", "b1"]);
});

test("what runs a file, on each system", () => {
  assert.deepEqual(infoCommand("/i/a.sh", "sh", "bash", "win32"), { file: "bash", args: ["-l", "/i/a.sh"] });
  assert.equal(infoCommand("/i/a.mjs", "mjs", "bash", "linux")?.node, true);
  assert.deepEqual(infoCommand("/i/a.py", "py", "bash", "darwin")?.args.slice(-2), ["python3", "/i/a.py"]);
  assert.equal(infoCommand("a.cmd", "cmd", "bash", "linux"), undefined);
  assert.equal(infoCommand("a", undefined, "bash", "win32"), undefined);
});

// ---- Running them ----

let dir = "";
beforeEach(() => {
  dir = join(mkdtempSync(join(tmpdir(), "deckinfo-")), "info");
});
afterEach(() => rmSync(join(dir, ".."), { recursive: true, force: true }));
const scripts = (timeoutMs?: number) => {
  let blocks = 0;
  const i = new InfoScripts(dir, { bash: () => findBash(), changed: (b) => void (b && blocks++), ...(timeoutMs ? { timeoutMs } : {}) });
  return { i, changes: () => blocks };
};
const write = (name: string, text: string) => {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), text);
};

test("nothing is there until the folder is made; then its example runs", async () => {
  const { i } = scripts();
  assert.deepEqual(i.status(), { dir, made: false, scripts: [] });
  assert.equal(existsSync(dir), false, "looking does not make it");
  i.make();
  const [one] = i.status().scripts;
  assert.equal(one.file, "this-machine.1m.mjs");
  await i.run(one.file);
  const { scripts: after, made } = i.status();
  assert.equal(made, true);
  assert.equal(after[0].error, undefined);
  assert.deepEqual(i.blocks.map((b) => b.id), ["this-machine/disk", "this-machine/uptime"]);
});

test("a script is run with bash; what it says changes the deck only when it is something else", async () => {
  write("n.1m.sh", 'echo "$SUPERCONDUCTOR_INFO$((40 + 2))"; echo things\n');
  const { i, changes } = scripts();
  i.look();
  await i.run("n.1m.sh");
  assert.deepEqual(i.blocks.map((b) => [b.value, b.sub]), [["142", "things"]]);
  await i.run("n.1m.sh");
  assert.equal(changes(), 1);
});

test("a script that fails says why", async () => {
  write("bad.sh", "echo half; echo 'no such cluster' >&2; exit 3\n");
  const { i } = scripts();
  i.look();
  await i.run("bad.sh");
  assert.match(i.status().scripts[0].error ?? "", /ended with 3: no such cluster/);
  assert.deepEqual(i.blocks.map((b) => b.tone), ["off"]);
});

test("one that hangs is stopped with what it started", async () => {
  write("slow.sh", "sleep 30 & sleep 30\n");
  const { i } = scripts(400);
  i.look();
  const from = Date.now();
  await i.run("slow.sh");
  assert.ok(Date.now() - from < 10_000);
  assert.match(i.status().scripts[0].error ?? "", /was stopped/);
  assert.deepEqual(i.blocks.map((b) => b.tone), ["off"]);
});

test("scripts run by themselves while a deck is there; a changed one at once, and one that went is gone", async () => {
  write("a.1h.sh", "echo 1\n");
  const { i } = scripts();
  const until = async (ok: () => boolean) => {
    for (let n = 0; n < 200 && !ok(); n++) await new Promise((r) => setTimeout(r, 50));
    assert.ok(ok());
  };
  i.setActive(true);
  await until(() => i.blocks[0]?.value === "1");
  write("a.1h.sh", "echo 2\n");
  utimesSync(join(dir, "a.1h.sh"), new Date(), new Date(Date.now() + 5_000));
  i.look();
  await until(() => i.blocks[0]?.value === "2");
  rmSync(join(dir, "a.1h.sh"));
  i.look();
  assert.deepEqual(i.blocks, []);
  i.stop();
});

// ---- The plan ----

test("what is used of the plan, as the SDKs tell it", () => {
  const at = "2026-12-29T18:00:00.000Z";
  assert.deepEqual(claudeLimits({ rate_limits_available: true, rate_limits: { five_hour: { utilization: 42, utilization_precise: 41.6, resets_at: at }, seven_day: { utilization: 7, resets_at: null }, seven_day_opus: null, seven_day_sonnet: { utilization: null, resets_at: null } } }), {
    limits: [{ id: "five_hour", label: "5 hours", used: 41.6, resets: Date.parse(at) }, { id: "seven_day", label: "Week", used: 7 }],
  });
  assert.equal(claudeLimits({ rate_limits_available: false, rate_limits: null }).none, true);
  assert.equal(claudeLimits("nonsense").none, true);
  assert.match(claudeLimits({ rate_limits_available: true, rate_limits: { five_hour: null, model_scoped: [] } }).why ?? "", /model_scoped/);
  assert.throws(() => claudeLimits({ rate_limits_available: true, rate_limits: null }), /could not fetch/, "there are limits, but not now");
  assert.deepEqual(claudeLimits({ rate_limits_available: true, rate_limits: { five_hour: null, extra_usage: { is_enabled: true, utilization: 12 } } }).limits, [{ id: "extra_usage", label: "Extra usage", used: 12 }]);
  assert.equal(claudeLimits({ rate_limits_available: true, rate_limits: { extra_usage: { is_enabled: false, utilization: 12 } } }).none, true);
  assert.deepEqual(claudeLimitEvent({ rateLimitType: "five_hour", utilization: 0.83, resetsAt: 1_800_000_000, status: "allowed_warning" }), { id: "five_hour", label: "5 hours", used: 83, resets: 1_800_000_000_000 });
  assert.equal(claudeLimitEvent({ rateLimitType: "five_hour", status: "rejected" })?.used, 100);
  assert.equal(claudeLimitEvent({ status: "allowed" }), undefined);
  assert.equal(copilotLimits({ quotaSnapshots: { chat: { isUnlimitedEntitlement: true, remainingPercentage: 100 }, premium_interactions: { isUnlimitedEntitlement: false, remainingPercentage: 69 } } }).limits[0].used, 31);
  assert.equal(copilotLimits({}).none, true);
});

test("the plan is asked about only when something shows it, and not again and again", async () => {
  let asked = 0;
  let answer: () => Promise<PlanUsage> = async () => ({ limits: [{ id: "five_hour", label: "5 hours", used: 1 }] });
  let changed = 0;
  const w = new PlanWatch({ claude: () => (asked++, answer()), copilot: async () => ({ limits: [] }) }, () => changed++);
  const settle = () => new Promise((r) => setImmediate(r));
  assert.equal(asked, 0);
  assert.equal(w.get("claude"), undefined);
  w.get("claude");
  await settle();
  assert.deepEqual([asked, changed, w.get("claude")?.limits[0].used, asked], [1, 1, 1, 1]);
  w.heard({ id: "five_hour", label: "5 hours", used: 80 });
  assert.equal(w.get("claude")?.limits[0].used, 80, "a session's word counts at once");
  // Later it cannot be asked about: what a session said stands.
  answer = async () => ({ limits: [], none: true });
  w.get("claude", Date.now() + 6 * 60_000);
  await settle();
  assert.equal(asked, 2);
  assert.equal(w.get("claude")?.limits[0].used, 80);
});

test("a limit's colour is what it comes to at this pace: green under 75 % at the end, yellow to 100, red when it runs out", () => {
  const H = 3_600_000;
  const now = Date.UTC(2026, 11, 30, 12);
  const at = (id: string, used: number, left: number, read = now) => planForecast({ id, label: "", used, resets: now + left * H, at: read }, now);
  // Half of the five hours gone.
  assert.deepEqual(at("five_hour", 37, 2.5), { tone: "ok", end: 74 });
  assert.deepEqual(at("five_hour", 37.5, 2.5), { tone: "warn", end: 75 });
  assert.deepEqual(at("five_hour", 50, 2.5), { tone: "warn", end: 100 });
  assert.deepEqual(at("five_hour", 80, 2.5), { tone: "bad", end: 160, out: now + 0.625 * H });
  // Much used is no trouble when the window is nearly over; little is, when it has just begun.
  assert.equal(at("five_hour", 95, 0.1)?.tone, "warn");
  assert.equal(at("seven_day", 30, 6 * 24)?.tone, "bad");
  // The first minutes, and the first day of a week, are not taken for the pace of the whole.
  assert.equal(at("five_hour", 2, 4.95)?.tone, "ok");
  assert.equal(at("seven_day", 9, 7 * 24 - 3)?.tone, "ok");
  // The month of Copilot's requests: from the first to the first.
  assert.equal(planForecast({ id: "copilot", label: "", used: 40, resets: Date.UTC(2027, 0, 1), at: Date.UTC(2026, 11, 16, 12) }, now)?.end, 80);
  // Read an hour ago: as it was then.
  assert.equal(at("five_hour", 45, 1.5, now - H)?.end, 90);
  assert.deepEqual([at("five_hour", 0, 5)?.tone, at("five_hour", 100, 1)?.tone], ["ok", "bad"]);
  // Not known: no reset told, a window that is over, a limit without one.
  assert.equal(planForecast({ id: "five_hour", label: "", used: 40 }, now), undefined);
  assert.equal(at("five_hour", 40, -1), undefined);
  assert.equal(at("extra_usage", 40, 5), undefined);
});

test("a plan that could not be read is asked about again soon, then less often; it is not a plan without limits", async () => {
  mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  try {
    let asked = 0;
    let answer: () => Promise<PlanUsage> = async () => claudeLimits({ rate_limits_available: true, rate_limits: null });
    const said: unknown[] = [];
    const w = new PlanWatch({ claude: async () => (asked++, answer()), copilot: async () => ({ limits: [] }) }, () => {}, (_a, e) => said.push(e));
    const look = async (after: number) => {
      mock.timers.tick(after);
      w.get("claude");
      await new Promise((r) => setImmediate(r));
      return [asked, w.get("claude")] as const;
    };
    assert.deepEqual(await look(0), [1, { limits: [], failed: true }]);
    assert.equal(said.length, 1, "and the log says why");
    assert.equal((await look(59_000))[0], 1);
    assert.equal((await look(2_000))[0], 2, "after a minute");
    assert.equal((await look(61_000))[0], 2);
    assert.equal((await look(60_000))[0], 3, "then after two");
    answer = async () => ({ limits: [{ id: "five_hour", label: "5 hours", used: 9 }] });
    assert.deepEqual(await look(4 * 60_000), [4, { limits: [{ id: "five_hour", label: "5 hours", used: 9, at: Date.now() }] }]);
    // Failing again: what was known stands.
    answer = async () => Promise.reject(new Error("timed out"));
    assert.equal((await look(6 * 60_000))[1]?.limits[0].used, 9);
  } finally {
    mock.timers.reset();
  }
});

test("a token that is not told the plan's limits: Claude Code's own login is asked, for that question only", async () => {
  const was = process.env.CLAUDE_CODE_OAUTH_TOKEN;
  const asked: boolean[] = [];
  let stored: unknown = { rate_limits_available: false, rate_limits: null };
  let token: unknown = stored;
  const query = ((q: { options: { env?: NodeJS.ProcessEnv; persistSession?: boolean } }) => {
    const withToken = Boolean(q.options.env?.CLAUDE_CODE_OAUTH_TOKEN);
    asked.push(withToken);
    return { usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET: async () => (withToken ? token : stored), close: () => {} };
  }) as unknown as QueryFn;
  try {
    process.env.CLAUDE_CODE_OAUTH_TOKEN = "made-up";
    const c = new ClaudeProvider(query);
    const none = await c.planUsage();
    assert.deepEqual([none.none, none.login, asked], [true, true, [true, false]]);
    // Logged in since: the token is not asked with again.
    stored = { rate_limits_available: true, rate_limits: { five_hour: { utilization: 12, resets_at: null } } };
    assert.equal((await c.planUsage()).limits[0].used, 12);
    assert.deepEqual(asked, [true, false, false]);
    assert.equal(process.env.CLAUDE_CODE_OAUTH_TOKEN, "made-up", "the agents keep it");
    // One that is told is enough by itself.
    asked.length = 0;
    token = stored;
    assert.equal((await new ClaudeProvider(query).planUsage()).limits.length, 1);
    assert.deepEqual(asked, [true]);
    // Without a token there is one login to ask, and no advice to make another.
    delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
    stored = { rate_limits_available: false, rate_limits: null };
    assert.equal((await new ClaudeProvider(query).planUsage()).login, undefined);
  } finally {
    if (was === undefined) delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
    else process.env.CLAUDE_CODE_OAUTH_TOKEN = was;
  }
});
