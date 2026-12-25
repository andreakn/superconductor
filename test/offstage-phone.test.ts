// Offstage's phone layout (renderer/src/phone/): what it lists and counts, where it is, which layout an address and a
// device get, its own hall end to end (webapi.ts against a real RemoteServer over real halls), and what it loads.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { after, test } from "node:test";
import { DEFAULT_HALL_ID, type HallPaths } from "../src/main/core/halls.ts";
import { HallStores } from "../src/main/core/hallstores.ts";
import { RemoteServer } from "../src/main/core/remote.ts";
import { instanceAddress, layoutAt, layoutChoice, peerAt } from "../src/renderer/src/layout.ts";
import { linkedChat, placeOf } from "../src/renderer/src/phone/phoneNav.ts";
import { type Chat, emptyView } from "../src/shared/chat.ts";
import { folderClosed, needsYou, PHONE_TABS, phoneLists, phoneTab, phoneTitle, tabCount, wishWaits } from "../src/shared/offstage.ts";
import type { Feature, State, SuperconductorApi, WishRun } from "../src/shared/types.ts";

const feature = (id: string, extra: Partial<Feature> = {}): Feature => ({ id, name: id, folder: `/f/${id}`, createdAt: "2026-01-01T00:00:00Z", archived: false, port: 45000, repos: [], ...extra });
const chat = (id: string, featureId: string): Chat => ({ id, featureId, agent: "claude", title: id, model: "m", effort: "high", mode: "default", createdAt: "2026-01-01T00:00:00Z" }) as Chat;
const run = (number: number, extra: Partial<WishRun>): WishRun => ({ key: `app#${number}`, repo: "app", number, title: "t", url: "u", line: "", stage: "needs-human", rounds: 0, startedAt: "", updatedAt: "", ...extra });

const STATE: Pick<State, "features" | "chats" | "sidebar" | "wishRuns"> = {
  features: [
    feature("a", { offstageMuted: true, autopilot: { blessing: 2 } as Feature["autopilot"] }),
    feature("b", { autopilot: { blessing: 1 } as Feature["autopilot"] }),
    feature("k", { kind: "chat" }),
    feature("k2", { kind: "chat", offstageMuted: true }),
    feature("w", { wish: { repo: "app", number: 2 } as unknown as Feature["wish"] }),
    feature("old", { archived: true }),
  ],
  chats: [chat("ca", "a"), chat("cb", "b"), chat("cb2", "b"), chat("ck", "k"), chat("ck2", "k2"), chat("cw", "w"), chat("co", "old")],
  sidebar: { folders: [{ id: "d", name: "Work" }], children: { root: ["f:a", "d:d"], d: ["f:b"] }, collapsed: ["d"] },
  wishRuns: [run(1, { featureId: "a" }), run(2, { featureId: "w" }), run(3, {}), run(4, { stage: "implementing" }), run(5, { stage: "pr", riskNoted: "medium" }), run(6, { stage: "pr" }), run(7, { handedOff: { at: "" } })],
};
const all = { running: () => true, waiting: () => true };

test("what is muted is in no tab, count, folder or Needs you: only in the Muted section", () => {
  const l = phoneLists(STATE, true);
  assert.deepEqual([l.features, l.chats, l.wishes, l.muted].map((fs) => fs.map((f) => f.id)), [["b"], ["k"], ["w"], ["a", "k2"]], "an ended feature is nowhere");
  assert.deepEqual(l.tree.children, { root: ["d:d"], d: ["f:b"] });
  assert.deepEqual(l.allChats.map((c) => c.id), ["cb", "cb2", "ck", "cw"]);
  assert.deepEqual(l.toBless.map((f) => f.id), ["b"]);
  assert.deepEqual(l.waitingWishes.map((r) => r.number), [2, 3, 5], "its wish neither; a wish being worked, with a PR it merges itself, or held elsewhere does not wait");
  assert.equal(needsYou(l, () => true), 3 + 1 + 4);
  assert.equal(needsYou(l, () => false), 4);

  const unmuted = phoneLists({ ...STATE, features: STATE.features.map((f) => ({ ...f, offstageMuted: undefined })) }, true);
  assert.deepEqual(unmuted.features.map((f) => f.id), ["a", "b"]);
  assert.equal(unmuted.muted.length, 0);
  assert.equal(needsYou(unmuted, () => true), 4 + 2 + 6);
});

test("a tab counts what it lists, how many work, and what waits for the user in it", () => {
  const l = phoneLists(STATE, true);
  assert.deepEqual(tabCount(l, "features", all), { n: 1, working: 1, wants: 2 + 1 }, "two chats of one feature: one works; both and its comments to bless wait");
  assert.deepEqual(tabCount(l, "chats", all), { n: 1, working: 1, wants: 1 });
  assert.deepEqual(tabCount(l, "wishes", { running: () => false, waiting: () => false }), { n: 1, working: 0, wants: 1 }, "its wish's question");
});

test("without a Wishes tab its features are in Music, and a device that kept it gets Music", () => {
  assert.deepEqual(phoneLists(STATE, false).features.map((f) => f.id), ["b", "w"]);
  assert.deepEqual([phoneTab("wishes", false), phoneTab("wishes", true), phoneTab("todo", false), phoneTab(null, true), phoneTab("gone", true)], ["features", "wishes", "todo", "features", "features"]);
  assert.deepEqual(PHONE_TABS, ["features", "chats", "wishes", "todo", "auditions"]);
});

test("the title counts what needs the user; a wish waits with a question or a riskier merge; folders are the desktop's until toggled here", () => {
  assert.equal(phoneTitle(2, "studio"), "(2) Offstage · studio");
  assert.equal(phoneTitle(0, ""), "Offstage");
  assert.equal(wishWaits(run(1, { stage: "pr", riskNoted: "medium" })), true);
  assert.equal(wishWaits(run(1, { handedOff: { at: "" } })), false);
  assert.deepEqual([folderClosed({}, "d", ["d"]), folderClosed({ d: true }, "d", ["d"]), folderClosed({ d: false }, "d", []), folderClosed({}, "d", [])], [true, false, true, false]);
});

test("the address says the layout and the instance, also under the ether's path", () => {
  assert.deepEqual(["/phone/", "/s/abc/phone/index.html", "/peer/0123456789ab/phone/", "/desk/", "/x/out/renderer/index.html"].map(layoutAt), ["phone", "phone", "phone", "desk", "desk"]);
  assert.deepEqual(["/phone/", "/s/abc/peer/0123456789ab/desk/"].map(peerAt), ["", "0123456789ab"]);
  const from = (page: string, to: string) => new URL(to, `http://x${page}`).pathname;
  assert.equal(from("/s/a/phone/", instanceAddress("phone", "", "0123456789ab")), "/s/a/peer/0123456789ab/", "a peer's root, which leads to its phone layout (an older one serves its page there)");
  assert.equal(from("/s/a/peer/0123456789ab/phone/", instanceAddress("phone", "../../", null)), "/s/a/");
  assert.equal(from("/peer/0123456789ab/phone/", instanceAddress("phone", "../../", "ba9876543210")), "/peer/ba9876543210/");
  assert.equal(from("/desk/", instanceAddress("desk", "", "0123456789ab")), "/peer/0123456789ab/desk/", "the tablet keeps the desktop layout");
  assert.equal(from("/peer/0123456789ab/desk/", instanceAddress("desk", "../../", null)), "/desk/");
});

test("a device that chose the desktop layout goes there, except by a link to one chat; ?layout=phone forgets the choice", () => {
  assert.deepEqual(layoutChoice("desk", "", ""), { go: "../desk/", forget: false });
  assert.deepEqual(layoutChoice("desk", "", "#chat=c1"), { go: null, forget: false });
  assert.deepEqual(layoutChoice("desk", "?layout=phone", ""), { go: null, forget: true });
  assert.deepEqual(layoutChoice(null, "", ""), { go: null, forget: false });
  const src = (f: string) => readFileSync(new URL(`../src/renderer/src/${f}`, import.meta.url), "utf8");
  assert.match(src("phone/PhoneHome.tsx"), /keep\(LAYOUT_KEY, "desk"\);\s*location\.assign\("\.\.\/desk\/"\)/, "🖥 Desktop layout keeps the choice");
  assert.match(src("phone/phone.css"), /\.ph-desk \{ display: none;[^}]*\}\s*@media \(min-width: 700px\) \{\s*html\.phone \.ph-desk \{ display: inline-block/, "offered on a wide screen");
  assert.match(src("AppSidebar.tsx"), /layout=phone/, "and 📱 Phone layout asks for this one");
});

test("where the phone is, is read back from the history; anything else is home; a pager's link names its chat", () => {
  for (const place of [{ at: "feature", id: "f" }, { at: "chat", id: "c" }, { at: "wish", key: "app#1" }, { at: "wishlist" }, { at: "newFeature" }]) assert.deepEqual(placeOf({ place, depth: 1 }), place);
  for (const odd of [null, undefined, "x", {}, { place: { at: "feature" } }, { place: { at: "wish", key: 1 } }, { feature: "f" }]) assert.deepEqual(placeOf(odd), { at: "home" });
  assert.equal(linkedChat("#chat=c-1_x"), "c-1_x");
  assert.equal(linkedChat("#pair=123456&chat=c1"), "c1");
  assert.equal(linkedChat("#chat=<b>"), null);
});

// ---- The phone's own hall: the browser's API (webapi.ts) against a RemoteServer over two real halls, as index.ts wires it.

const tmp = mkdtempSync(join(tmpdir(), "superconductor-phone-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const hallPaths = (id: string): HallPaths => {
  const at = (p: string) => join(tmp, id, p);
  return { featuresRoot: at("features"), chatsRoot: at("features"), archiveRoot: at("archive"), codaRoot: at("coda"), linerNotesRoot: at("notes"), stateFile: at(".hall/state.json"), logsDir: at(".hall/logs"), watchDir: at(".hall/watch"), isDefault: id === DEFAULT_HALL_ID };
};
const HALLS = [{ id: DEFAULT_HALL_ID, name: "Home hall" }, { id: "side", name: "Side" }];
const store = new HallStores(HALLS.map((h) => ({ hall: { ...h, root: join(tmp, h.id) }, paths: hallPaths(h.id) })), DEFAULT_HALL_ID);
const addTo = (hall: string, f: Feature, c: Chat) => store.update((s) => ({ ...s, features: [...s.features, { ...f, hall }], chats: [...s.chats, c] }));
addTo(DEFAULT_HALL_ID, feature("home-1"), chat("ch", "home-1"));
addTo("side", feature("side-1"), chat("cs", "side-1"));
const invoked: string[] = [];
const madeIn: (string | undefined)[] = [];
const server = new RemoteServer({
  dataDir: tmp,
  label: "Superconductor on studio",
  overview: () => ({ features: [], chats: [], tree: { folders: [], children: {}, collapsed: [] }, wishesTab: false }),
  state: (id) => {
    const hall = id && store.has(id) ? id : store.active;
    return { hall, halls: HALLS, state: store.of(hall), activity: store.of(hall).chats.map((c) => ({ chatId: c.id, running: true, waiting: [] })) };
  },
  view: () => emptyView(),
  send: () => ({ ok: true, value: undefined }),
  answerPermission: () => {},
  answerQuestion: () => {},
  interrupt: async () => {},
  wishRepos: async () => [],
  wishAgents: async () => ({ agents: [] }),
  addWish: async () => ({ ok: false, error: "no" }),
  newChat: (hall) => (madeIn.push(hall), addTo(hall ?? store.active, feature("made-chat", { kind: "chat" }), chat("cm", "made-chat")), { ok: true, value: { chatId: "cm" } }),
  featureRepos: () => [{ name: "app" }, { name: "no" }],
  newFeature: async ({ hall, repos }) => (madeIn.push(hall), repos.includes("no") ? { ok: false, error: "Jira is required." } : (addTo(hall ?? store.active, feature("made-feature"), chat("cf", "made-feature")), { ok: true, value: { featureId: "made-feature" } })),
  invoke: async (channel) => (invoked.push(channel), null),
});
after(() => server.stop());

test("the phone follows a hall of its own: its state is that hall's, what it makes lands there, and the desktop's hall never changes", async (t) => {
  const base = await server.start("lan", 0, "127.0.0.1");
  assert.equal((await fetch(base + "api/state")).status, 401, "not paired");
  const cookie = `sc_remote=${server.pair(server.newPairingCode().code, "My phone")!}`;
  assert.equal((await fetch(base + "api/state", { method: "POST", headers: { cookie } })).status, 403, "no changes without the header");

  // As much of a browser as webapi.ts asks for, on /phone/ with the Side hall picked.
  const kept = new Map([["sc-remote-hall", "side"]]);
  const g = globalThis as unknown as Record<string, unknown>;
  const set = (k: string, value: unknown) => Object.defineProperty(g, k, { value, configurable: true, writable: true });
  const realFetch = globalThis.fetch;
  const asked: string[] = [];
  set("window", { addEventListener: () => {} });
  set("location", { pathname: "/phone/", replace: (to: string) => void asked.push(`-> ${to}`) });
  set("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  const classes: string[] = [];
  set("document", { querySelector: () => null, addEventListener: () => {}, documentElement: { classList: { add: (...c: string[]) => void classes.push(...c) } } });
  set("fetch", (path: string, init: RequestInit = {}) => {
    asked.push(path);
    if (path.startsWith("../api/events")) return new Promise(() => {}); // the feed is desk.test.ts's
    return realFetch(new URL(path, base + "phone/"), { ...init, headers: { ...(init.headers as Record<string, string>), cookie } });
  });
  await import("../src/renderer/src/webapi.ts");
  const api = (g.window as { superconductor: SuperconductorApi }).superconductor;
  assert.deepEqual(classes, ["browser", "phone"]);

  assert.equal(store.active, DEFAULT_HALL_ID, "the desktop shows Home");
  const [s, activity] = await Promise.all([api.getState(), api.chatActivity()]);
  assert.deepEqual(s.features.map((f) => f.id), ["side-1"]);
  assert.deepEqual(activity.map((a) => a.chatId), ["cs"]);
  assert.equal(asked.filter((p) => p.startsWith("../api/state")).length, 1, "one read for both");

  const chatMade = await api.createStandaloneChat();
  assert.ok(chatMade.ok && chatMade.value.id === "made-chat");
  const featureMade = await api.createFeature({ repos: ["app"], text: "Do it", size: "sketch" });
  assert.ok(featureMade.ok && featureMade.value.id === "made-feature");
  assert.deepEqual(madeIn, ["side", "side"]);
  assert.deepEqual([store.hallOf("made-chat"), store.hallOf("made-feature")], ["side", "side"]);
  assert.deepEqual(await api.createFeature({ repos: ["no"], text: "x" }), { ok: false, error: "Jira is required." }, "why not, in the app's words");

  // An unknown hall (removed since): the one the desktop shows.
  kept.set("sc-remote-hall", "gone");
  assert.deepEqual((await api.getState()).features.map((f) => f.id), ["home-1"]);

  assert.equal(store.active, DEFAULT_HALL_ID);
  assert.deepEqual(invoked.filter((c) => c.startsWith("halls:") || c === "state:get"), [], "never the window's own hall or its state");

  // An update that only fails once the app has restarted (Windows puts the old version back) is said, not reloaded over.
  const polls = [{ run: { state: "running" } }, null, { run: { state: "failed", error: "A file was held." } }];
  set("fetch", async (_path: string, init: RequestInit = {}) => {
    const answer = init.method === "POST" ? { run: { state: "running" } } : polls.shift();
    if (!answer) throw new TypeError("the app is restarting");
    return Response.json(answer);
  });
  const clock = t.mock.method(globalThis, "setTimeout", ((done: () => void) => void queueMicrotask(done)) as unknown as typeof setTimeout);
  assert.deepEqual(await api.update(), { ok: false, error: "A file was held." });
  clock.mock.restore();
  set("fetch", realFetch);
});

// ---- What the phone loads and shares.

const SRC = new URL("../src/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
/** The modules a file loads with it: its static imports, types left out. */
function loads(entry: string): Set<string> {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    if (!/\.tsx?$/.test(file)) return;
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/^(?:import|export)\s+(?!type\b)(?:[^;"']*?\bfrom\s+)?["'](\.[^"']+)["']/gm)) {
      const to = join(dirname(file), m[1]);
      if (existsSync(to)) visit(to);
    }
  };
  visit(join(SRC, entry));
  return new Set([...seen].map((f) => relative(SRC, f).replaceAll("\\", "/")));
}

test("the phone loads no desktop shell, terminal, speech or Configure", () => {
  const phone = loads("renderer/src/phone/PhoneApp.tsx");
  assert.ok(phone.has("renderer/src/Chat.tsx") && phone.size > 40, "the imports were followed");
  const heavy = [...phone].filter((f) => /^renderer\/src\/(App|AppSidebar|Router|FeatureView|Configure|XtermView|Terminals?|SpeechLayer|speech(\.worker)?)\.tsx?$/i.test(f));
  assert.deepEqual(heavy, []);
  const main = loads("renderer/src/main.tsx");
  assert.ok(!main.has("renderer/src/App.tsx") && !main.has("renderer/src/phone/PhoneApp.tsx"), "each shell is loaded only where it is shown");
});

test("the phone is the desktop's components, and features' actions are one implementation", () => {
  const phone = loads("renderer/src/phone/PhoneApp.tsx");
  for (const f of ["Chat", "WishNeedsYou", "AddWish", "Wishlist", "TodoList", "Auditions", "Retire", "Overview", "Bless", "UpdateHint", "LookPicker", "Radio", "AutopilotWaiting", "WishFacts", "attentionUi"]) assert.ok(phone.has(`renderer/src/${f}.tsx`), f);
  assert.ok(phone.has("renderer/src/featureActions.ts") && loads("renderer/src/FeatureView.tsx").has("renderer/src/featureActions.ts"));
  assert.ok(loads("renderer/src/Unsupervised.tsx").has("renderer/src/WishNeedsYou.tsx") && loads("renderer/src/Configure.tsx").has("renderer/src/LookPicker.tsx"), "moved out of the desktop's own, not copied");
  const own = ["PhoneApp.tsx", "PhoneHome.tsx", "PhoneFeature.tsx", "PhoneNewFeature.tsx", "parts.tsx", "hall.ts", "offstage.ts"].map((f) => readFileSync(join(SRC, "renderer/src/phone", f), "utf8")).join("\n");
  assert.doesNotMatch(own, /api\.\w*[hH]all\w*\(|"halls:/, "the desktop's hall is never switched from here");
  assert.doesNotMatch(own, /innerHTML/);
  const next = /export function NextStep[\s\S]*?\n\}\n/.exec(own)![0];
  const order = ["<MergeButton", "<CreateButton", "<AutopilotButton", "Archive…"].map((x) => next.indexOf(x));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), "home's next step: Merge, then Create PR, then ✈ Autopilot, then Archive");
});
