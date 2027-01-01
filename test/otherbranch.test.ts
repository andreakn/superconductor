// A chat in someone else's taken-over PR branch runs the main checkout's agent settings, not the branch's (decision 415).
import assert from "node:assert/strict";
import { test } from "node:test";
import { ClaudeProvider } from "../src/main/core/agents/claude.ts";
import { othersBranchSource } from "../src/main/core/agents/types.ts";
import type { Chat } from "../src/shared/chat.ts";
import type { Feature, FeatureRepo } from "../src/shared/types.ts";

const repo = (adopted?: FeatureRepo["adopted"]): FeatureRepo => ({ name: "app", source: "/repos/app", path: "/f/song/app", branch: "their-fix", baseRef: "origin/main", setup: "none", ...(adopted ? { adopted } : {}) });
const feature = (r: FeatureRepo): Feature => ({ id: "f1", name: "song", folder: "/f/song", createdAt: "", archived: false, port: 41000, repos: [r] });
const chat = (repoName?: string): Chat => ({ id: "c1", featureId: "f1", agent: "claude", title: "t", model: "default", effort: "high", mode: "default", createdAt: "", ...(repoName ? { repo: repoName } : {}) });

test("othersBranchSource: only a repo chat in a branch someone else wrote gets the main checkout", () => {
  assert.equal(othersBranchSource(chat("app"), feature(repo({ pr: 7, author: "someone", byOther: true }))), "/repos/app");
  assert.equal(othersBranchSource(chat("app"), feature(repo({ pr: 7, author: "me" }))), undefined, "your own PR");
  assert.equal(othersBranchSource(chat("app"), feature(repo())), undefined, "a new branch");
  assert.equal(othersBranchSource(chat(), feature(repo({ pr: 7, byOther: true }))), undefined, "the central chat works above the worktrees");
});

test("Claude takes project settings, hooks and MCP servers from the main checkout in someone else's branch, and from the worktree in yours", () => {
  const seen: Record<string, unknown>[] = [];
  const query = ((args: { options: Record<string, unknown> }) => {
    seen.push(args.options);
    return {
      async *[Symbol.asyncIterator]() {},
      close() {},
      interrupt: async () => {},
    };
  }) as never;
  const provider = new ClaudeProvider(query);
  const host = { ended: () => {} } as never;
  provider.start(chat("app"), feature(repo({ pr: 7, author: "someone", byOther: true })), host).close();
  provider.start(chat("app"), feature(repo({ pr: 7, author: "me" })), host).close();
  assert.equal(seen[0].cwd, "/f/song/app");
  assert.equal(seen[0].projectConfigRoot, "/repos/app");
  assert.equal("projectConfigRoot" in seen[1], false);
  assert.equal("settingSources" in seen[0], false, "the user's own settings and the branch's CLAUDE.md still load");
});
