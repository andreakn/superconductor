// The Coda run: once a feature's PRs are merged (or from the Repertoire, for one that has ended), what it
// went through is gathered into a run folder under the Coda folder, and an agent working there in the
// background proposes the lessons worth keeping for each repo (core/coda.ts). The user never sees it as
// a chat: its proposals wait in the Coda view, and a run that proposes nothing leaves no trace there.
// It runs apart from the feature, so the feature can archive itself meanwhile: everything it needs is
// copied out first.
//   input/feature.md     the feature's brief, plan and log (the log holds the revisions: CI fixed, comments answered)
//   input/you.md         what the user said in its chats (their corrections and steering)
//   input/prs/<repo>.md  each repo's PRs: reviews and review threads with their replies, commit headlines
//   input/chats/*.md     the chats in full
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Chat, ChatEvent } from "../../shared/chat.ts";
import { isBot } from "../../shared/coda.ts";
import { autoOn, type Feature, type FeatureOverview } from "../../shared/types.ts";
import { type BlessLookup, textHash, trustOfText } from "./prdetails.ts";
import { transcriptMarkdown } from "./retire.ts";

/** What a Coda run learns from: a live feature, or one that has ended (its archive folder). */
export type CodaSource = {
  name: string;
  title?: string;
  /** Its folder: brief.md, plan.md, log.md. */
  folder: string;
  archived: boolean;
  repos: { name: string; branch: string }[];
  chats: { chat: Pick<Chat, "title" | "repo" | "agent" | "createdAt">; events: ChatEvent[] }[];
};

/** The merged PRs (by URL) a live feature has: Coda learns from each once. */
export const mergedPrs = (ov: FeatureOverview) => ov.repos.flatMap((r) => (r.pr?.state === "MERGED" && r.pr.url ? [r.pr.url] : []));

/**
 * Whether a live feature is ready for its Coda run: every repo done with (merged, closed or never
 * worked on, nothing uncommitted), at least one merged PR it has not learnt from yet, and Coda not
 * turned off for it. `busy`: a chat or program of it is running, or a chat waits for the user.
 */
export function codaDue(f: Feature, ov: FeatureOverview, busy: boolean): boolean {
  if (f.archived || f.kind === "chat" || busy || !ov.repos.length || !autoOn(f, "coda")) return false;
  const done = ov.repos.every((r) => !r.local?.uncommitted && (r.pr ? r.pr.state === "MERGED" || r.pr.state === "CLOSED" : !r.local?.aheadBase));
  const merged = mergedPrs(ov);
  return done && merged.length > 0 && merged.some((u) => !f.coda?.prs.includes(u));
}

const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");
/** The end of a long text (logs grow at the bottom). */
const tail = (s: string, max: number) => (s.length > max ? `… (${s.length - max} earlier characters left out)\n${s.slice(-max)}` : s);
const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}… (cut)` : s);
const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "chat";

/** What the user said across the feature's chats, chat by chat. */
export function userMessages(src: CodaSource, maxEach = 1500): string {
  const parts: string[] = [];
  for (const { chat, events } of src.chats) {
    const said = events.flatMap((e) => (e.t === "user" && e.text.trim() ? [e] : []));
    if (!said.length) continue;
    parts.push(`## ${chat.title}${chat.repo ? ` (${chat.repo})` : " (central)"}`, "");
    for (const e of said) parts.push(`- ${e.at ? `${e.at.slice(0, 16).replace("T", " ")}: ` : ""}${clip(e.text.trim(), maxEach).replace(/\n/g, "\n  ")}`);
    parts.push("");
  }
  return parts.join("\n");
}

/** A PR as the Coda run reads it (from GitHub's GraphQL; see prThreadsQuery). */
export type CodaPr = {
  number: number;
  title: string;
  url: string;
  state: string;
  reviews: { author: string; state: string; body: string }[];
  /** Comments and review bodies of others left out because the user did not bless them (shared/github.ts Trust). */
  hidden?: number;
  threads: { path: string; line: number | null; resolved: boolean; outdated: boolean; comments: { author: string; body: string; url: string }[] }[];
  commits: string[];
};

export const PR_THREADS_QUERY = `query($owner: String!, $name: String!, $branch: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(headRefName: $branch, first: 5, orderBy: { field: CREATED_AT, direction: DESC }) {
      nodes {
        number title url state
        reviews(first: 50) { nodes { author { __typename login } editor { login } state body url } }
        reviewThreads(first: 100) { nodes { isResolved isOutdated path line comments(first: 20) { nodes { author { __typename login } editor { login } body url } } } }
        commits(last: 50) { nodes { commit { messageHeadline } } }
      }
    }
  }
}`;

type Actor = { login?: string; __typename?: string };
type Gql = {
  data?: {
    repository?: {
      pullRequests?: {
        nodes?: {
          number: number;
          title: string;
          url: string;
          state: string;
          reviews?: { nodes?: { author?: Actor | null; editor?: Actor | null; state: string; body: string; url?: string }[] };
          reviewThreads?: {
            nodes?: { isResolved: boolean; isOutdated: boolean; path: string; line: number | null; comments?: { nodes?: { author?: Actor | null; editor?: Actor | null; body: string; url: string }[] } }[];
          };
          commits?: { nodes?: { commit: { messageHeadline: string } }[] };
        }[];
      };
    };
  };
};

/** Whose text a Coda run may read: the trusted login's, Copilot's and what the user blessed; the rest is counted and left out. */
export type CodaTrust = { me?: string; blessing: BlessLookup };

export function parsePrs(json: string, trust: CodaTrust): CodaPr[] {
  const v = JSON.parse(json) as Gql;
  const login = (a?: { login?: string } | null) => a?.login ?? "ghost";
  return (v.data?.repository?.pullRequests?.nodes ?? []).map((p) => {
    let hidden = 0;
    /** Whether the text may be read: a comment without a URL cannot be blessed, so it is only read when it is Copilot's or the user's. */
    const readable = (author: Actor | null | undefined, editor: Actor | null | undefined, body: string, url: string | undefined): boolean => {
      const t = trustOfText(trust.me, author, editor);
      if (t.trust !== "other") return true;
      if (url && trust.blessing(url, textHash(body)) === "blessed") return true;
      hidden++;
      return false;
    };
    const reviews = (p.reviews?.nodes ?? []).filter((r) => !r.body.trim() || readable(r.author, r.editor, r.body, r.url)).map((r) => ({ author: login(r.author), state: r.state, body: r.body }));
    const threads = (p.reviewThreads?.nodes ?? []).map((t) => ({
      path: t.path,
      line: t.line,
      resolved: t.isResolved,
      outdated: t.isOutdated,
      comments: (t.comments?.nodes ?? []).filter((c) => readable(c.author, c.editor, c.body, c.url)).map((c) => ({ author: login(c.author), body: c.body, url: c.url })),
    }));
    return {
      number: p.number,
      title: p.title,
      url: p.url,
      state: p.state,
      reviews,
      threads: threads.filter((t) => t.comments.length),
      commits: (p.commits?.nodes ?? []).map((c) => c.commit.messageHeadline),
      ...(hidden ? { hidden } : {}),
    };
  });
}

const who = (login: string) => (isBot(login) ? `${login} (bot)` : login);

/** A repo's PRs as markdown: people's and bots' reviews and threads (with how they ended), commit headlines. */
export function prsMarkdown(repo: string, prs: CodaPr[]): string {
  if (!prs.length) return `# ${repo}\n\nNo pull requests found for its branch.\n`;
  const out = [`# ${repo}`, ""];
  for (const p of prs) {
    out.push(`## PR #${p.number}: ${p.title} (${p.state.toLowerCase()})`, p.url, "");
    const reviews = p.reviews.filter((r) => r.body.trim());
    if (reviews.length) {
      out.push("### Reviews", "");
      for (const r of reviews) out.push(`- ${who(r.author)}, ${r.state.toLowerCase()}: ${clip(r.body.trim(), 2000).replace(/\n/g, "\n  ")}`);
      out.push("");
    }
    if (p.threads.length) {
      out.push("### Review threads", "");
      for (const t of p.threads) {
        out.push(`#### ${t.path}${t.line ? `:${t.line}` : ""}${t.resolved ? " (resolved)" : ""}${t.outdated ? " (outdated: the code changed)" : ""}`);
        for (const c of t.comments) out.push(`- ${who(c.author)}: ${clip(c.body.trim(), 2000).replace(/\n/g, "\n  ")} (${c.url})`);
        out.push("");
      }
    }
    if (p.hidden) out.push(`(${p.hidden} comment${p.hidden === 1 ? "" : "s"} by others left out: the user did not bless ${p.hidden === 1 ? "it" : "them"} in Superconductor.)`, "");
    if (p.commits.length) out.push("### Commits", "", ...p.commits.map((c) => `- ${c}`), "");
  }
  return out.join("\n");
}

/** Writes the run's input into `dir`/input; the PRs come from `prsOf` (an error text where they could not be read). */
export async function gatherCoda(src: CodaSource, dir: string, prsOf: (repo: string, branch: string) => Promise<CodaPr[] | string>): Promise<string> {
  const input = join(dir, "input");
  mkdirSync(join(input, "prs"), { recursive: true });
  mkdirSync(join(input, "chats"), { recursive: true });
  const brief = read(join(src.folder, "brief.md"));
  const plan = read(join(src.folder, "plan.md"));
  const log = read(join(src.folder, "log.md"));
  writeFileSync(
    join(input, "feature.md"),
    [
      `# ${src.title ? `${src.title} (${src.name})` : src.name}`,
      "",
      `Repos: ${src.repos.map((r) => `${r.name} (branch ${r.branch})`).join(", ") || "none"}. ${src.archived ? "The feature has ended (archived)." : "The feature is live; its PRs are merged."}`,
      "",
      ...(brief ? ["## brief.md", "", tail(brief, 15_000), ""] : []),
      ...(plan ? ["## plan.md", "", tail(plan, 10_000), ""] : []),
      ...(log ? ["## log.md (Superconductor's revisions, status reports and notes)", "", tail(log, 40_000), ""] : []),
    ].join("\n"),
  );
  writeFileSync(join(input, "you.md"), `# What the user said in the feature's chats\n\nSome messages are Superconductor's own hand-overs (revisions: "/copilot-review", Copilot's or CI's comments passed on), not the user's words.\n\n${userMessages(src)}`);
  src.chats.forEach(({ chat, events }, i) => {
    writeFileSync(join(input, "chats", `${String(i + 1).padStart(2, "0")}-${safe(chat.title)}.md`), transcriptMarkdown(chat as Chat, events));
  });
  for (const r of src.repos) {
    const prs = await prsOf(r.name, r.branch).catch((e: Error) => e.message);
    writeFileSync(join(input, "prs", `${safe(r.name)}.md`), typeof prs === "string" ? `# ${r.name}\n\nCould not read its PRs: ${prs}\n` : prsMarkdown(r.name, prs));
  }
  return input;
}

/** The first message of a Coda run. */
export function codaMessage(src: CodaSource, input: string): string {
  return [
    `Run the coda for ${src.title ? `"${src.title}" (${src.name})` : src.name}: find what its work in ${src.repos.map((r) => r.name).join(", ")} should teach later work there, if anything.`,
    `What it went through is in ${input}: feature.md (brief, plan, log), you.md (what the user said), prs/<repo>.md (reviews and review threads with their replies) and chats/ (the chats in full).`,
    "Follow the method in your instructions, then end with a short summary per repo: lessons proposed and updated (or that there was nothing worth keeping).",
  ].join("\n\n");
}

/** Sent when Superconductor was restarted while a run was under way. */
export const CODA_RESUME = "Superconductor was restarted while you worked. Carry on with the coda where you left off, then end with your summary.";

/**
 * How a run's chat stands, from its transcript: still at it (its last message has no result yet),
 * or ended (with the error, if its last turn failed).
 */
export function runOutcome(events: ChatEvent[]): { ended: false } | { ended: true; error?: string } {
  let lastUser = -1;
  events.forEach((e, i) => e.t === "user" && (lastUser = i));
  if (lastUser < 0) return { ended: false };
  const after = events.slice(lastUser + 1);
  const result = after.findLast((e) => e.t === "result");
  const error = after.findLast((e) => e.t === "error");
  // Paused by the user: it carries on.
  if (result?.t === "result" && result.paused) return { ended: false };
  // The session ended with an error before its turn did.
  if (!result || result.t !== "result") return error?.t === "error" ? { ended: true, error: error.text } : { ended: false };
  if (!result.ok) return { ended: true, error: result.error || (error?.t === "error" ? error.text : undefined) || "The agent's turn failed." };
  return { ended: true };
}
