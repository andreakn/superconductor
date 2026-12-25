// What Offstage's phone layout lists (renderer/src/phone/): its hall's state without what is muted, by tab, and what
// waits for the user. Pure, shared by the phone and the tests; core/remote.ts's `withoutMuted` does the same for the
// API's overview.
import type { Chat } from "./chat.ts";
import { type Pane, paneOf } from "./panes.ts";
import { normalize } from "./sidebar.ts";
import type { Feature, Sidebar, State, WishRun } from "./types.ts";
import { isHeld } from "./wishchat.ts";

export type PhoneTab = Pane | "todo" | "auditions";
export const PHONE_TABS: readonly PhoneTab[] = ["features", "chats", "wishes", "todo", "auditions"];
export const PHONE_TAB_LABEL: Record<PhoneTab, string> = { features: "Music", chats: "Chats", wishes: "Wishes", todo: "Todo", auditions: "Auditions" };
/** The tab to show: the one kept on the device, Music when there is none or it is hidden here. */
export const phoneTab = (kept: string | null, wishesTab: boolean): PhoneTab => {
  const t = PHONE_TABS.find((x) => x === kept) ?? "features";
  return t === "wishes" && !wishesTab ? "features" : t;
};

/** A wish waits for the user: with a question, or to merge a PR the verifier called riskier than its orchestra merges by itself. */
export const wishWaits = (r: WishRun): boolean => isHeld(r) && (r.stage === "needs-human" || (r.stage === "pr" && Boolean(r.riskNoted)));

export type PhoneLists = {
  /** Live features by tab, in the order they were made; the muted ones are in none. */
  features: Feature[];
  chats: Feature[];
  wishes: Feature[];
  /** Muted in Offstage (Feature.offstageMuted): only the Muted section lists them. */
  muted: Feature[];
  /** The chats of what is listed. */
  allChats: Chat[];
  /** Music's folders, without what is muted (nor what other tabs list). */
  tree: Sidebar;
  /** The wishes that wait for the user, a muted feature's left out. */
  waitingWishes: WishRun[];
  /** Features on autopilot with comments of others to bless. */
  toBless: Feature[];
};

export function phoneLists(s: Pick<State, "features" | "chats" | "sidebar" | "wishRuns">, wishesTab: boolean): PhoneLists {
  const live = s.features.filter((f) => !f.archived);
  const muted = live.filter((f) => f.offstageMuted);
  const mutedIds = new Set(muted.map((f) => f.id));
  const listed = live.filter((f) => !mutedIds.has(f.id));
  const ids = new Set(listed.map((f) => f.id));
  const pane = (p: Pane) => listed.filter((f) => paneOf(f, wishesTab) === p);
  const features = pane("features");
  return {
    features,
    chats: pane("chats"),
    wishes: pane("wishes"),
    muted,
    allChats: s.chats.filter((c) => ids.has(c.featureId)),
    tree: normalize(s.sidebar, features),
    waitingWishes: (s.wishRuns ?? []).filter((r) => wishWaits(r) && !(r.featureId && mutedIds.has(r.featureId))),
    toBless: listed.filter((f) => f.autopilot?.blessing),
  };
}

/** A tab's numbers: how many it lists, how many of them work, and how many things in it wait for the user. */
export function tabCount(l: PhoneLists, tab: Pane, chat: { running(id: string): boolean; waiting(id: string): boolean }): { n: number; working: number; wants: number } {
  const fs = l[tab];
  const ids = new Set(fs.map((f) => f.id));
  const chats = l.allChats.filter((c) => ids.has(c.featureId));
  return {
    n: fs.length,
    working: new Set(chats.filter((c) => chat.running(c.id)).map((c) => c.featureId)).size,
    wants: chats.filter((c) => chat.waiting(c.id)).length + l.waitingWishes.filter((r) => r.featureId && ids.has(r.featureId)).length + l.toBless.filter((f) => ids.has(f.id)).length,
  };
}

/** How many things wait for the user: what the tab title and Needs you count. */
export const needsYou = (l: PhoneLists, waiting: (chatId: string) => boolean): number => l.waitingWishes.length + l.toBless.length + l.allChats.filter((c) => waiting(c.id)).length;

/** The page's title: "(2) Offstage · studio". */
export const phoneTitle = (n: number, host: string): string => `${n ? `(${n}) ` : ""}Offstage${host ? ` · ${host}` : ""}`;

/** A folder's state on this device: opened or closed here, else as the desktop has it. */
export const folderClosed = (here: Record<string, boolean>, id: string, collapsed: readonly string[]): boolean => (id in here ? !here[id] : collapsed.includes(id));
