// Invented features for the configurator (DeckSetup.tsx): some of everything, so that each kind of key shows something.
import type { DeckAsk, DeckFeature, DeckWorld } from "../../../shared/deck.ts";
import { FADES } from "../../../shared/deckfresh.ts";
import type { InfoBlock } from "../../../shared/deckinfo.ts";
import type { DeckSituation } from "../../../shared/decksetup.ts";
import { deckLabel, inView } from "../../../shared/deck.ts";

const pr = (number: number, o: Partial<NonNullable<DeckFeature["repos"][number]["pr"]>> = {}) => ({ number, url: "https://example.com", state: "OPEN" as const, checks: "passing" as const, ...o });
const f = (id: string, title: string, icon: string, hue: DeckFeature["hue"], o: Partial<DeckFeature> = {}): DeckFeature => ({ id, title, label: deckLabel(title), icon, hue, state: "done", since: 0, repos: [{ name: "shop" }], ...o });
const ask: DeckAsk = { chat: "c", id: "q", kind: "question", questions: [{ question: "Show the opening hours on every store's page, or only where they change?", options: ["Every store", "Only changes", "Ask me later"], multi: false }] };
const FEATURES = [
  f("open", "Checkout with VIPPS", "credit-card", "rose", { stage: 1, busy: true, state: "working", run: { running: 1, total: 3 }, programs: [{ repo: "shop", script: "run.sh", label: "run", state: "running" }, { repo: "api", script: "run_orders.sh", label: "orders", state: "stopped" }, { repo: "api", script: "run_stock.sh", label: "stock", state: "failed", code: 1 }], repos: [{ name: "shop", pr: pr(214) }, { name: "api", pr: pr(87, { checks: "failing" }) }, { name: "design" }] }),
  f("hours", "Shop opening hours", "shopping-cart", "lime", { state: "needs", wants: true, waitingFor: "your answer: every store, or only changes?" }),
  f("login", "Fingerprint login", "fingerprint-pattern", "lilac", { state: "working", busy: true, stage: 1 }),
  f("search", "Search is slow", "search", "mint", { state: "failing", wants: true, waitingFor: "you to look at the failing CI", stage: 1 }),
  f("mail", "Order emails", "mail", "sky", { state: "review", wants: true, waitingFor: "you to read its answer", stage: 2 }),
  f("stock", "Stock per store", "warehouse", "peach", { stage: 4 }),
  f("promo", "Promotion codes", "ticket-percent", "sand", { state: "asleep", stage: 3 }),
  f("logs", "Find the error in the logs", "scroll-text", "peach", { chat: true, repos: [] }),
  f("off", "Old invoices", "receipt", "sand", { state: "review", wants: true, waitingFor: "you to read its answer" }),
  f("tax", "Tax return helper", "calculator", "sky", { line: "At home", state: "needs", wants: true, waitingFor: "your answer" }),
].map((x) => (x.chat || x.line ? x : { ...x, line: "Webshop" }));
/** What scripts might say, where the user has none. */
export const SAMPLE_INFO: InfoBlock[] = [
  { id: "errors", script: "errors.30s.sh", label: "Errors in prod", value: "12", sub: "3 in the last 5 min", tone: "bad", wide: 2 },
  { id: "orders", script: "orders.1m.sh", label: "Orders today", value: "1 284", sub: "+8 % on last week", tone: "ok", wide: 3 },
  { id: "queue", script: "queue.10s.sh", label: "Queue", value: "340", sub: "of 1 000", at: 0.34, wide: 2 },
];

/** The world the preview shows: what the open feature is doing goes with the page and the situation set up. */
export function sampleWorld(page: string, at: DeckSituation, info: readonly InfoBlock[] = SAMPLE_INFO): DeckWorld {
  const asks = page === "answer" || at === "answer";
  return {
    features: FEATURES.map((x) => (x.id === "open" && asks ? { ...x, state: "needs" as const, wants: true as const, ask } : x)),
    report: {
      screen: "feature",
      feature: "open",
      scope: "feature",
      tab: at === "changes" ? "changes" : "chat",
      chat: "c",
      counts: { agents: 2, planning: 1, auditions: 3, tuning: 7, todolist: 5 },
      offers: { feature: "open", merge: 1, fix: 1, create: 1, autopilot: "can", openPrs: 2, jira: "In review", jiraTab: true, plan: "3 / 5", todos: 2, artifacts: 4, added: 128, deleted: 37 },
      ...(at === "changes" ? { reading: { file: "src/checkout/Payment.tsx", at: 3, of: 12, change: 2, changes: 5 } } : {}),
    },
    windowShown: true,
    hall: "Home hall",
    halls: 2,
    orchestras: ["At home", "Webshop"],
    orchestra: "Webshop",
    looks: [{ name: "Webshop", instrument: "violin", tint: "teal" }, { name: "At home", instrument: "trumpet", tint: "violet" }],
    parked: ["off"],
    fresh: { auditions: { by: 1, glow: { color: FADES.auditions.color, level: 1 } } },
    agents: 3,
    info,
    usage: (agent) => ({ limits: agent === "copilot" ? [{ id: "copilot", label: "Month", used: 31 }] : [{ id: "five_hour", label: "5 hours", used: 42, resets: Date.now() + 2 * 3_600_000 }, { id: "seven_day", label: "Week", used: 78, resets: Date.now() + 3 * 86_400_000 }] }),
  };
}
/** The places of its features: the parked one and the other orchestra's have none. */
export const sampleSlots = (w: DeckWorld): string[] => inView(w).map((f) => f.id);
