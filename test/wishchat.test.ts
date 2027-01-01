// A wish feature's chats while the wish waits (decision 280): where a composer message goes, and that a
// failed post never reaches the chat.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type ComposerDeps, type ComposerMessage, sendFromComposer } from "../src/main/core/wishreply.ts";
import type { Feature, Result, WishRun } from "../src/shared/types.ts";
import { lastReply, POSTED_NOTE, routeMessage, wishAnswerText, wishModeOf } from "../src/shared/wishchat.ts";

const feature = (over: Partial<Feature> = {}) => ({ id: "f1", archived: false, wish: { repo: "web", number: 1, url: "u1" }, ...over }) as Feature;
const run = (over: Partial<WishRun> = {}): WishRun => ({
  key: "web#1",
  repo: "web",
  number: 1,
  title: "Wish 1",
  url: "u1",
  line: "chn",
  stage: "needs-human",
  featureId: "f1",
  rounds: 0,
  startedAt: "",
  updatedAt: "",
  questions: ["Which page?"],
  ...over,
});

test("which wish mode a feature's chats are in", () => {
  assert.equal(wishModeOf(feature({ wish: undefined }), [run()]).kind, "none", "not a wish feature");
  assert.equal(wishModeOf(feature({ archived: true }), [run()]).kind, "none", "archived");
  assert.equal(wishModeOf(feature(), []).kind, "none", "no run");
  assert.equal(wishModeOf(feature(), [run({ stage: "merged" })]).kind, "none", "done");
  assert.equal(wishModeOf(feature(), [run()]).kind, "waiting");
  assert.equal(wishModeOf(feature(), [run({ stage: "implementing" })]).kind, "working");
  assert.equal(wishModeOf(feature(), [run({ handedOff: { to: "mac", at: "" } })]).kind, "elsewhere");
  assert.equal(wishModeOf(feature(), [run({ featureId: "f2" })]).kind, "none", "another feature's wish");
});

test("where a composer message goes", () => {
  assert.deepEqual(routeMessage(feature({ wish: undefined }), [], "hi", "chat"), { to: "chat" }, "non-wish feature: the chat");
  assert.deepEqual(routeMessage(feature(), [run()], "The settings page", "answer"), { to: "wish", key: "web#1" }, "waiting: the issue");
  assert.deepEqual(routeMessage(feature(), [run()], "Why this?", "chat"), { to: "chat" }, "Send to chat only");
  assert.deepEqual(routeMessage(feature(), [run()], "/review", "answer"), { to: "chat" }, "a slash command is never an answer");
  const working = routeMessage(feature(), [run({ stage: "triaging" })], "x", "answer");
  assert.ok(working.to === "error" && /Already answered/.test(working.error), "no longer waiting: an error, not quietly the chat");
  const away = routeMessage(feature(), [run({ handedOff: { to: "mac", at: "" } })], "x", "answer");
  assert.ok(away.to === "error" && /held by another Superconductor \(mac\)/.test(away.error));
  assert.deepEqual(routeMessage(feature(), [run({ handedOff: { to: "mac", at: "" } })], "x", "chat"), { to: "chat" }, "held elsewhere: still a chat");
});

function fakes(over: { answer?: ComposerDeps["answer"]; runs?: WishRun[]; f?: Feature } = {}) {
  const sent: string[] = [];
  const noted: string[] = [];
  const answered: { key: string; text: string; fully: boolean }[] = [];
  const d: ComposerDeps = {
    featureOfChat: () => over.f ?? feature(),
    runs: () => over.runs ?? [run()],
    send: (_c, text) => (sent.push(text), { ok: true, value: undefined }),
    note: (_c, text) => (noted.push(text), { ok: true, value: undefined }),
    answer:
      over.answer ??
      (async (key, text, fully) => {
        answered.push({ key, text, fully });
        return { ok: true, value: "Answered. It carries on: triage reads your answers." } as Result<string>;
      }),
  };
  return { d, sent, noted, answered };
}

test("Answer wish posts on the issue first, then notes it in the chat with no turn for the agent", async () => {
  for (const fullyAnswered of [true, false]) {
    const { d, sent, noted, answered } = fakes();
    const r = await sendFromComposer(d, "c1", { text: " The settings page ", attached: [], intent: "answer", fullyAnswered });
    assert.ok(r.ok && /triage reads/.test(r.value.answered ?? ""));
    assert.deepEqual(answered, [{ key: "web#1", text: "The settings page", fully: fullyAnswered }]);
    assert.deepEqual(sent, [], "the agent reads it on the issue, never as a turn of its own");
    assert.deepEqual(noted, [`The settings page\n\n${POSTED_NOTE}`]);
  }
});

test("a failed post leaves the chat alone and says why", async () => {
  const { d, sent, noted } = fakes({ answer: async () => ({ ok: false, error: "gh: not logged in" }) });
  const r = await sendFromComposer(d, "c1", { text: "The settings page", attached: [], intent: "answer", fullyAnswered: true });
  assert.deepEqual(r, { ok: false, error: "gh: not logged in" });
  assert.deepEqual(sent, [], "nothing in the chat");
  assert.deepEqual(noted, []);
  const thrown = fakes({ answer: async () => Promise.reject(new Error("offline")) });
  assert.deepEqual(await sendFromComposer(thrown.d, "c1", { text: "x", attached: [], intent: "answer" }), { ok: false, error: "offline" });
  assert.deepEqual(thrown.sent, []);
  assert.deepEqual(thrown.noted, []);
});

test("chat only, slash commands and non-wish features never touch the issue", async () => {
  const cases: [ComposerMessage, Feature | undefined][] = [
    [{ text: "Why this?", attached: [], intent: "chat" }, undefined],
    [{ text: "/review", attached: [], intent: "answer" }, undefined],
    [{ text: "hello", attached: [], intent: "chat" }, feature({ wish: undefined })],
  ];
  for (const [m, f] of cases) {
    const { d, sent, noted, answered } = fakes({ ...(f ? { f } : {}) });
    assert.ok((await sendFromComposer(d, "c1", m)).ok);
    assert.deepEqual(answered, []);
    assert.deepEqual(sent, [m.text]);
    assert.deepEqual(noted, []);
  }
});

test("attachments: the issue names them by their path in the feature, the chat keeps the files", async () => {
  assert.equal(
    wishAnswerText("See this", ["/f/.context/attachments/a.png", "C:\\f\\b.txt", "C:\\f\\.context\\attachments\\c.png"]),
    "See this\n\n(attached in the chat: .context/attachments/a.png, b.txt, .context/attachments/c.png)",
  );
  const { d, sent, noted, answered } = fakes();
  await sendFromComposer(d, "c1", { text: "See this", attached: ["/f/.context/attachments/a.png"], intent: "answer" });
  assert.equal(answered[0].text, "See this\n\n(attached in the chat: .context/attachments/a.png)");
  assert.deepEqual(sent, []);
  assert.match(noted[0], /^See this\n\n\(posted on the issue\)[\s\S]*\/f\/\.context\/attachments\/a\.png/);
});

test("Send my last reply: the user's last message, not Superconductor's prompts, and not one already posted", () => {
  assert.equal(lastReply(["Triage a wish for unsupervised work: …", "Use the settings page", "Give your verdict with TriageVerdict (…)"]), "Use the settings page");
  assert.equal(lastReply(["Triage a wish for unsupervised work: …"]), undefined);
  assert.equal(lastReply(["Old", `New\n\n${POSTED_NOTE}`]), undefined, "already on the issue");
});

test("chat:send (programmatic sends) never reaches the supervisor; only the composer's chat:sendUser does", () => {
  const main = readFileSync(new URL("../src/main/index.ts", import.meta.url), "utf8");
  const handler = /handle\("chat:send", [\s\S]*?\n}\);/.exec(main)?.[0] ?? "";
  assert.match(handler, /return chats\.send\(chatId, text\);/);
  assert.ok(!/supervisor/.test(handler));
  const chat = readFileSync(new URL("../src/renderer/src/Chat.tsx", import.meta.url), "utf8");
  assert.ok(!/api\.send\(/.test(chat.slice(chat.indexOf("function Composer("))), "the composer sends through sendUser");
});

test("a wish paused by a chat's own question is answered in that chat: no bridge, it carries on where it was", async () => {
  const asked = run({ askingChatId: "c9" });
  const mode = wishModeOf(feature(), [asked]);
  assert.deepEqual(mode, { kind: "asked", run: asked, chatId: "c9" });
  const r = routeMessage(feature(), [asked], "Yes, run it", "answer");
  assert.ok(r.to === "error" && /answer it in that chat/.test(r.error), "never posted on the issue from here");
  assert.deepEqual(routeMessage(feature(), [asked], "Yes, run it", "chat"), { to: "chat" });

  const toldChats: string[] = [];
  const { d, sent, answered } = fakes({ runs: [asked] });
  d.sentToChat = (id) => void toldChats.push(id);
  assert.ok((await sendFromComposer(d, "c9", { text: "Yes, run it", attached: [], intent: "chat" })).ok);
  assert.deepEqual(sent, ["Yes, run it"]);
  assert.deepEqual(answered, []);
  assert.deepEqual(toldChats, ["c9"], "the supervisor hears of it (a typed reply to the chat's question carries the wish on)");
});

test("an answer posted on the issue, or a failed one, is not a chat reply for the supervisor", async () => {
  const told: string[] = [];
  const ok = fakes();
  ok.d.sentToChat = (id) => void told.push(id);
  await sendFromComposer(ok.d, "c1", { text: "x", attached: [], intent: "answer" });
  const bad = fakes({ answer: async () => ({ ok: false, error: "down" }) });
  bad.d.sentToChat = (id) => void told.push(id);
  await sendFromComposer(bad.d, "c1", { text: "x", attached: [], intent: "answer" });
  assert.deepEqual(told, []);
});
