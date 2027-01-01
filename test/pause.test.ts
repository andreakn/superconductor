// "Pause everything" (docs/DECISIONS.md, 413): Chats with a pause as its gate, against an agent that does what it is told.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, mock, test } from "node:test";
import type { AgentHost, AgentProvider } from "../src/main/core/agents/types.ts";
import { Chats } from "../src/main/core/chats.ts";
import { runOutcome } from "../src/main/core/codarun.ts";
import { Pause } from "../src/main/core/pause.ts";
import { Store } from "../src/main/core/store.ts";
import { applyEvent, type ChatEvent, emptyView } from "../src/shared/chat.ts";
import { heldText, PAUSE_RESUME_TEXT } from "../src/shared/pause.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-pause-"));
after(() => rmSync(tmp, { recursive: true, force: true }));

type Session = { chatId: string; host: AgentHost; got: string[]; interrupted: number; closed: boolean };
const end = (s: Session, ok: boolean, error?: string) => s.host.turnEnd({ ok, durationMs: 10, turns: 1, ...(error ? { error } : {}) });

/** Two features ("a" with two chats, "b" with one). `deaf`: the agent does not end a turn when asked to. */
function setup(o: { deaf?: boolean; dir?: string; noId?: boolean } = {}) {
  const dir = o.dir ?? mkdtempSync(join(tmp, "x-"));
  const store = new Store(join(dir, "state.json"));
  if (!o.dir) store.update((s) => ({ ...s, features: ["a", "b"].map((id) => ({ id, name: id, folder: tmp, createdAt: "", archived: false, port: 41000, repos: [] })) }));
  const sessions: Session[] = [];
  const provider = {
    start: (chat: { id: string }, _f: unknown, host: AgentHost) => {
      const s: Session = { chatId: chat.id, host, got: [], interrupted: 0, closed: false };
      sessions.push(s);
      return {
        send: (text: string) => {
          s.got.push(text);
          if (!o.noId) host.sessionId(`s-${chat.id}`);
        },
        interrupt: async () => {
          s.interrupted++;
          if (!o.deaf) end(s, false, "interrupted");
        },
        configure: async () => {},
        close: () => void (s.closed = true),
      };
    },
    models: async () => [],
  } as unknown as AgentProvider;
  const events: [string, ChatEvent][] = [];
  const chats = new Chats(store, join(dir, "data"), { claude: provider }, (id, e) => events.push([id, e]));
  const waited: string[] = [];
  const clock = { now: Date.parse("2027-01-04T12:00:00Z") };
  const pause = new Pause(join(dir, "pause.json"), {
    stopTurns: () => chats.stopTurns(),
    carryOn: (id, h, w) => chats.carryOn(id, h, w),
    has: (id) => store.get().chats.some((c) => c.id === id),
    changed: () => {},
    waited: (was, ms) => waited.push(...["a", "b"].filter(was).map((id) => `${id}:${ms}`)),
    now: () => clock.now,
  });
  chats.pause = pause;
  const make = (f: string) => {
    const c = chats.create(f);
    assert.ok(c.ok);
    return c.value.id;
  };
  const got = (id: string) => sessions.filter((s) => s.chatId === id).flatMap((s) => s.got);
  const last = (id: string) => sessions.filter((s) => s.chatId === id).at(-1)!;
  const items = (id: string) => chats.events(id).reduce(applyEvent, emptyView()).items;
  return { dir, store, chats, pause, sessions, events, waited, clock, make, got, last, items };
}

test("pause everything stops every turn, with no failure told; resume all sends each on its way, with what waited behind it", () => {
  const t = setup();
  const [a, b, idle] = [t.make("a"), t.make("b"), t.make("a")];
  t.chats.send(a, "build it", "you");
  t.chats.send(a, "then test it", "you");
  t.chats.send(b, "look around", "you");
  t.pause.pauseAll();
  assert.deepEqual(t.sessions.map((s) => [s.interrupted, s.closed]), [[1, true], [1, true]]);
  assert.equal(t.chats.working(), 0);
  const ended = t.items(a).at(-1);
  assert.ok(ended?.kind === "result" && ended.paused && !ended.error);
  assert.deepEqual(t.pause.status().held, { a: { cut: 1, queued: 1 }, b: { cut: 1, queued: 0 } });
  assert.equal(heldText(t.pause.status().held.a), "1 chat stopped mid-work, 1 message waiting");
  // As one the usage limit stopped: not done, and not to be nudged.
  assert.deepEqual([t.chats.state(a).quota, t.chats.state(a).held, t.chats.state(idle).held], [true, true, undefined]);

  t.pause.resumeAll();
  assert.deepEqual(t.got(a), ["build it", PAUSE_RESUME_TEXT]);
  end(t.last(a), true);
  assert.deepEqual(t.got(a).slice(2), ["then test it"]);
  assert.deepEqual(t.got(b), ["look around", PAUSE_RESUME_TEXT]);
  assert.deepEqual(t.got(idle), [], "one that did nothing is told nothing");
  assert.deepEqual([t.pause.on, t.pause.status().held, t.chats.state(a).held], [false, {}, undefined]);
});

test("one feature resumed works as always while the rest waits; what the app sends the others waits once", () => {
  const t = setup();
  const [a, b] = [t.make("a"), t.make("b")];
  t.chats.send(a, "one", "you");
  t.pause.pauseAll();
  t.clock.now += 60_000;
  t.chats.send(b, "CI failed: fix it");
  t.chats.send(b, "CI failed: fix it");
  assert.deepEqual(t.got(b), []);
  t.pause.resume("a");
  assert.deepEqual(t.got(a), ["one", PAUSE_RESUME_TEXT]);
  end(t.last(a), true);
  t.chats.send(a, "a cue");
  assert.equal(t.got(a).at(-1), "a cue");
  assert.deepEqual(t.pause.status().going, ["a"]);
  // Paused again: the resumed one too, and each waits from now.
  t.clock.now += 60_000;
  t.pause.pauseAll();
  assert.equal(t.chats.working(), 0);
  t.clock.now += 5_000;
  t.pause.resumeAll();
  assert.deepEqual(t.got(b), ["CI failed: fix it"]);
  assert.deepEqual(t.waited, ["a:60000", "b:120000", "a:5000", "b:5000"]);
});

test("writing in a paused feature resumes it: the chat hears that first, then what waited; its other chats carry on", () => {
  const t = setup();
  const [a, a2, b] = [t.make("a"), t.make("a"), t.make("b")];
  for (const id of [a, a2, b]) t.chats.send(id, "work", "you");
  t.pause.pauseAll();
  t.chats.send(a, "a cue");
  assert.ok(t.chats.send(a, "never mind, do this", "you").ok);
  assert.deepEqual(t.got(a), ["work", "never mind, do this"]);
  end(t.last(a), true);
  assert.equal(t.got(a).at(-1), "a cue");
  assert.deepEqual(t.got(a2), ["work", PAUSE_RESUME_TEXT]);
  assert.deepEqual(t.got(b), ["work"]);
  // In one that had nothing waiting, too.
  const t2 = setup();
  const c = t2.make("a");
  t2.pause.pauseAll();
  t2.chats.send(c, "hello", "you");
  assert.deepEqual(t2.got(c), ["hello"]);
});

test("one that waits for an answer is left as it is; the answer resumes its feature", async () => {
  const t = setup();
  const [a, a2] = [t.make("a"), t.make("a")];
  t.chats.send(a, "may I", "you");
  t.chats.send(a2, "work", "you");
  const answer = t.last(a).host.askPermission("Bash", { command: "ls" }, new AbortController().signal);
  t.pause.pauseAll();
  assert.deepEqual([t.last(a).interrupted, t.last(a2).interrupted], [0, 1]);
  const ask = t.items(a).find((i) => i.kind === "permission");
  assert.ok(ask?.kind === "permission");
  t.chats.answerPermission(a, ask.id, "allow");
  assert.equal(await answer, "allow");
  assert.equal(t.pause.holds("a"), false);
  assert.deepEqual(t.got(a2), ["work", PAUSE_RESUME_TEXT]);
});

test("a pause outlives a restart, and messages queued at the quit wait too", () => {
  const t = setup();
  const a = t.make("a");
  t.chats.send(a, "work", "you");
  t.pause.pauseAll();
  t.chats.quitAll();
  const t2 = setup({ dir: t.dir });
  assert.ok(t2.pause.on);
  assert.ok(t2.chats.state(a).held);
  // As restorePending sends them: not the user writing now.
  t2.chats.send(a, "typed yesterday", "you", true);
  assert.deepEqual(t2.got(a), []);
  t2.pause.resumeAll();
  end(t2.last(a), true);
  assert.deepEqual(t2.got(a), [PAUSE_RESUME_TEXT, "typed yesterday"]);
  assert.equal(setup({ dir: t.dir }).pause.on, false);
  writeFileSync(join(t.dir, "pause.json"), "{broken");
  assert.equal(setup({ dir: t.dir }).pause.on, false, "one that cannot be read pauses nothing");
});

test("a turn that was over just then is done, one stopped before it had a session is asked again", () => {
  const t = setup({ deaf: true });
  const a = t.make("a");
  t.chats.send(a, "work", "you");
  t.pause.pauseAll();
  end(t.last(a), true);
  const done = t.items(a).at(-1);
  assert.ok(done?.kind === "result" && done.ok && !done.paused);
  assert.equal(t.chats.state(a).held, undefined);
  t.pause.resumeAll();
  assert.deepEqual(t.got(a), ["work"]);

  const t2 = setup({ noId: true });
  const b = t2.make("b");
  t2.chats.send(b, "the whole task", "you");
  t2.pause.pauseAll();
  t2.pause.resumeAll();
  assert.deepEqual(t2.got(b), ["the whole task", "the whole task"]);
});

test("an agent that will not stop has its session ended; one resumed before it stopped carries on after", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const t = setup({ deaf: true });
    const [a, b] = [t.make("a"), t.make("b")];
    t.chats.send(a, "work", "you");
    t.chats.send(b, "work", "you");
    t.pause.pauseAll();
    t.pause.resume("b");
    end(t.last(b), false, "interrupted");
    const stopped = t.items(b).filter((i) => i.kind === "result").at(-1);
    assert.ok(stopped?.kind === "result" && stopped.paused);
    assert.deepEqual(t.got(b), ["work", PAUSE_RESUME_TEXT]);
    mock.timers.tick(15_000);
    assert.ok(t.last(a).closed);
    assert.equal(t.chats.state(a).running, false);
    assert.equal(t.chats.state(b).running, true, "the new turn is not the one that was stopped");
  } finally {
    mock.timers.reset();
  }
});

test("news of a background command starts no turn while it is paused", () => {
  const t = setup();
  const a = t.make("a");
  t.chats.send(a, "work", "you");
  end(t.last(a), true);
  t.pause.pauseAll();
  assert.equal(t.last(a).closed, false, "an idle session costs nothing");
  t.last(a).host.text("x", "The build is done");
  assert.equal(t.last(a).interrupted, 1);
  assert.equal(t.chats.state(a).running, false);
  t.pause.resumeAll();
  assert.equal(t.got(a).at(-1), PAUSE_RESUME_TEXT);
});

test("a run that is paused has not ended; what was held for a chat that is gone is forgotten", () => {
  const t = setup();
  const a = t.make("a");
  t.chats.send(a, "review it", "you");
  t.pause.pauseAll();
  assert.deepEqual(runOutcome(t.chats.events(a)), { ended: false });
  t.chats.forgetFeature("a");
  assert.deepEqual(t.pause.status().held, {});
  t.pause.resumeAll();
  assert.deepEqual(t.got(a), ["review it"]);
  assert.equal(readFileSync(join(t.dir, "pause.json"), "utf8"), "{}");
});
