// A repo's components: found in tags, deployments, workflows and running.sh; suggested from the changed files; what counts as deployed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { componentOfTag, componentOfTagFilter, componentOfWorkflow, componentsText, pathGlob, rootComponents, sharedSummary, stageVariantOf, shownComponents, suggestComponents, tagOfComponents, trackedComponents } from "../src/shared/components.ts";
import { Components, type Deployment, deployedVersions, deploymentVersion, envTagVersions, parseMapping, parseWorkflowPush, runUrlOf, withDeployments } from "../src/main/core/components.ts";
import { deployProgress } from "../src/shared/stages.ts";
import type { RepoComponents } from "../src/shared/types.ts";

const tmp = mkdtempSync(join(tmpdir(), "superconductor-components-"));
// On Windows git can still hold the folder for a moment after the last command (EPERM): retry, as the other git-driven tests do.
after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

test("a tag's component is its prefix before _v<number>; legacy _PROD_/_TEST_ prefixes are components of their own", () => {
  assert.equal(componentOfTag("cri_v1.138"), "cri");
  assert.equal(componentOfTag("301-1_v1.161"), "301-1");
  assert.equal(componentOfTag("301-1_PROD_v1.148"), "301-1_PROD");
  assert.equal(componentOfTag("orders_v1.4+build.2"), "orders");
  assert.equal(componentOfTag("v2.1.0"), undefined);
  assert.equal(componentOfTag("release-2024"), undefined);
});

test("a workflow's tag filter names the component it releases", () => {
  assert.equal(componentOfTagFilter("'cri_**'"), "cri");
  assert.equal(componentOfTagFilter("'301-1_v**'"), "301-1");
  assert.equal(componentOfTagFilter("orders_v*"), "orders");
  assert.equal(componentOfTagFilter("v*"), undefined);
  assert.equal(componentOfTagFilter("*_v*"), undefined);
  assert.equal(componentOfTagFilter("releases/**"), undefined);
});

test("path globs: ** spans folders, * stays in one, a bare folder covers its contents", () => {
  assert.ok(pathGlob("CRI/src/**").test("CRI/src/Functions/Import.cs"));
  assert.ok(!pathGlob("CRI/src/**").test("CRI/README.md"));
  assert.ok(pathGlob("**/*.cs").test("a/b/c.cs") && pathGlob("**/*.cs").test("c.cs"));
  assert.ok(pathGlob("src/*.ts").test("src/a.ts") && !pathGlob("src/*.ts").test("src/x/a.ts"));
  assert.ok(pathGlob("shared").test("shared/x.cs") && pathGlob("shared/").test("shared/x.cs"));
});

test("a release workflow's push trigger: tags and paths as block lists, flow lists or one value", () => {
  const cri = "name: CRI\n\non:\n  push:\n    paths:\n    - CRI/src/**\n    tags:\n    - 'cri_**'\n  workflow_dispatch:\n\njobs:\n  build:\n    paths: [nope]\n";
  assert.deepEqual(parseWorkflowPush(cri), { tags: ["cri_**"], paths: ["CRI/src/**"] });
  assert.deepEqual(parseWorkflowPush('"on":\n  push:\n    tags: ["a_v*", \'b_v*\']  # two\n    paths: x/**\n'), { tags: ["a_v*", "b_v*"], paths: ["x/**"] });
  assert.deepEqual(parseWorkflowPush("on:\n  pull_request:\n    paths:\n      - CRI/**\n"), { tags: [], paths: [] });
});

test("the mapping file: paths per component, * for shared code, per-environment tag prefixes", () => {
  const m = parseMapping('{ "cri": ["CRI/**"], "301-1": { "paths": ["301-1/**"], "tags": { "test": "301-1_TEST_v", "prod": "301-1_PROD_v" } }, "*": ["shared/**"] }');
  assert.deepEqual(m, { areas: { cri: ["CRI/**"], "301-1": ["301-1/**"] }, shared: ["shared/**"], envTags: { "301-1": { test: "301-1_TEST_v", prod: "301-1_PROD_v" } } });
  assert.equal(parseMapping("not json"), null);
  assert.equal(parseMapping("[1]"), null);
});

test("the suggestion: a path of one component ticks it; shared code and paths of several only say what they may affect", () => {
  const areas = { cri: ["CRI/src/**", "CRI/**"], "301-1": ["301-1/**"], "301-4": ["301-4/**", "common/**"], "301-5": ["301-5/**", "common/**"] };
  const names = ["300-4", "301-1", "301-4", "301-5", "cri"];
  assert.deepEqual(suggestComponents(["CRI/src/a.cs", "CRI/README.md"], areas, [], names), { suggested: ["cri"], shared: [], unmatched: 0 });
  const s = suggestComponents(["shared/Integrations/Client.cs", "common/x.cs", "README.md"], areas, [], names);
  assert.deepEqual(s.suggested, [], "shared code ticks nothing");
  assert.deepEqual(s.shared, [
    { path: "shared/Integrations/Client.cs", mayAffect: names },
    { path: "common/x.cs", mayAffect: ["301-4", "301-5"] },
  ]);
  assert.equal(s.unmatched, 1);
  assert.deepEqual(suggestComponents(["lib/x"], {}, ["lib/**"], ["a", "b"]).shared, [{ path: "lib/x", mayAffect: ["a", "b"] }], "a * entry");
  assert.deepEqual(sharedSummary([...s.shared, { path: "shared/y", mayAffect: names }]), [
    { paths: ["shared/Integrations/Client.cs", "shared/y"], mayAffect: names },
    { paths: ["common/x.cs"], mayAffect: ["301-4", "301-5"] },
  ]);
});

test("what counts: a choice beats the suggestion; a choice of none is all, and the suggestion no longer applies", () => {
  assert.deepEqual(trackedComponents(["cri"], "user", ["301-1"]), { tracked: ["cri"], by: "user" });
  assert.deepEqual(trackedComponents(["cri"], undefined, []), { tracked: ["cri"], by: "chosen" }, "chosen before who chose was kept");
  assert.deepEqual(trackedComponents(undefined, "agent", ["cri"]), { tracked: [], by: "agent" });
  assert.deepEqual(trackedComponents(undefined, undefined, ["cri"]), { tracked: ["cri"], by: "suggested" });
  assert.deepEqual(trackedComponents(undefined, undefined, []), { tracked: [], by: "all" });
});

test("stale components are hidden unless tracked, suggested or all are asked for", () => {
  const info = {
    all: [{ name: "cri", sources: ["tag" as const] }, { name: "301-1_PROD", sources: ["tag" as const], stale: true as const }, { name: "old", sources: ["tag" as const], stale: true as const }],
    tracked: ["old"],
    suggested: [],
  };
  assert.deepEqual(shownComponents(info).map((c) => c.name), ["cri", "old"]);
  assert.deepEqual(shownComponents(info, true).map((c) => c.name), ["cri", "301-1_PROD", "old"]);
  assert.ok(tagOfComponents("cri_v1.2", ["cri"]) && !tagOfComponents("cris_v1", ["cri"]));
});

test("deployments: the newest successful one per component and environment, a newer waiting one as next; a branch no workflow names a component for is none", () => {
  const d: Deployment[] = [
    { env: "prod", ref: "cri_v1.138", commit: "c138", at: "2026-12-08T12:41:20Z", state: "WAITING" },
    { env: "test", ref: "cri_v1.138", commit: "c138", at: "2026-12-08T12:39:28Z", state: "SUCCESS" },
    { env: "prod", ref: "cri_v1.137", commit: "c137", at: "2026-11-27T08:52:55Z", state: "INACTIVE" },
    { env: "test", ref: "cri_v1.137", commit: "c137", at: "2026-11-27T08:51:10Z", state: "INACTIVE" },
    { env: "test", ref: "master", commit: "m", at: "2026-12-09T00:00:00Z", state: "SUCCESS" },
    { env: "test", ref: "301-1_v1.161", commit: "c161", at: "2026-12-04T13:24:00Z", state: "FAILURE" },
  ];
  assert.deepEqual(deployedVersions(d), [
    { component: "cri", env: "test", version: "cri_v1.138", source: "deployment", at: "2026-12-08T12:39:28Z" },
    { component: "cri", env: "prod", version: "cri_v1.137", source: "deployment", at: "2026-11-27T08:52:55Z", next: { version: "cri_v1.138", state: "WAITING", at: "2026-12-08T12:41:20Z" } },
  ]);
  // running.sh wins where it reports the component (or the whole repo) in that environment.
  const deployed = deployedVersions(d);
  assert.deepEqual(withDeployments({ versions: [{ component: "cri", env: "test", version: "cri_v1.136" }] }, deployed)?.versions.map((v) => v.version), ["cri_v1.136", "cri_v1.137"]);
  assert.deepEqual(withDeployments({ versions: [{ component: "", env: "prod", version: "x_v1" }], error: "half" }, deployed), { versions: [{ component: "", env: "prod", version: "x_v1" }, deployed[0]], error: "half" });
  assert.equal(withDeployments(null, []), null);
  assert.deepEqual(
    envTagVersions(
      [
        { name: "301-1_TEST_v1.147", at: "2025-12-10T10:00:00Z" },
        { name: "301-1_TEST_v1.148", at: "2025-12-11T10:00:00Z" },
        { name: "301-1_v1.161", at: "2026-12-04T10:00:00Z" },
      ],
      { "301-1": { test: "301-1_TEST_v", prod: "301-1_PROD_v" } },
    ),
    [{ component: "301-1", env: "test", version: "301-1_TEST_v1.148", source: "deployment", at: "2025-12-11T10:00:00Z" }],
  );
});

test("deployments: environments that are neither test nor prod (apps-registry) do not say what runs, unless there are no others", () => {
  const dep = (env: string, ref: string, at: string): Deployment => ({ env, ref, commit: "c", at, state: "SUCCESS" });
  assert.deepEqual(
    deployedVersions([dep("prod", "idp_v1.214", "2026-12-11T12:40:23Z"), dep("apps-registry", "idp_v1.167", "2026-09-25T08:44:08Z")]).map((v) => [v.env, v.version]),
    [["prod", "idp_v1.214"]],
  );
  assert.deepEqual(deployedVersions([dep("apps-registry", "idp_v1.167", "2026-09-25T08:44:08Z")]).map((v) => v.env), ["apps-registry"]);
});

test("deployments of a branch: the component its workflow deploys, at the branch's commit; newer than a release tag's deploy, it is what runs", () => {
  const d: Deployment[] = [
    { env: "test", ref: "master", commit: "b3ddcfb1aaaa", at: "2026-12-15T11:30:50Z", state: "SUCCESS", component: "800-1" },
    { env: "test", ref: "master", commit: "abd882e8bbbb", at: "2026-12-15T13:17:45Z", state: "IN_PROGRESS", component: "800-1" },
    { env: "test", ref: "800-1_v1.1.19", commit: "a37b96b9", at: "2026-12-10T10:51:44Z", state: "SUCCESS" },
    { env: "prod", ref: "800-1_v1.1.19", commit: "a37b96b9", at: "2026-12-10T10:54:24Z", state: "SUCCESS" },
    { env: "test", ref: "master", commit: "abd882e8bbbb", at: "2026-12-15T13:17:45Z", state: "SUCCESS", component: "800-2-C" },
  ];
  assert.deepEqual(deployedVersions(d), [
    { component: "800-2-C", env: "test", version: "master@abd882e", commit: "abd882e8bbbb", source: "deployment", at: "2026-12-15T13:17:45Z" },
    {
      component: "800-1",
      env: "test",
      version: "master@b3ddcfb",
      commit: "b3ddcfb1aaaa",
      source: "deployment",
      at: "2026-12-15T11:30:50Z",
      next: { version: "master@abd882e", state: "IN_PROGRESS", at: "2026-12-15T13:17:45Z" },
    },
    { component: "800-1", env: "prod", version: "800-1_v1.1.19", source: "deployment", at: "2026-12-10T10:54:24Z" },
  ]);
  // A tag names its own component, whatever the workflow said.
  assert.deepEqual(deploymentVersion({ env: "test", ref: "cri_v1.2", commit: "c", at: "", state: "SUCCESS", component: "x" }), { component: "cri", version: "cri_v1.2" });
});

test("deployments: a dry run (prod-dry-run) deploys nothing", () => {
  const dep = (env: string): Deployment => ({ env, ref: "800-3-C_v1.1.10", commit: "c", at: "2026-12-10T13:41:08Z", state: "SUCCESS" });
  assert.deepEqual(deployedVersions([dep("prod"), dep("prod-dry-run"), dep("test_dryrun")]).map((v) => v.env), ["prod"]);
});

test("a workflow's component: its own tag filter's, else its counterpart's in another environment, else a known component it is named after", () => {
  const w = (file: string, tags: string[] = []) => ({ file: `.github/workflows/${file}`, tags });
  const workflows = [
    w("800-1_TEST_build-and-deploy.yaml"),
    w("800-1_PROD_build-and-deploy.yaml", ["800-1_**"]),
    w("800-2_TEST_sync-appsettings.yml"),
    w("800-2_PROD_sync-appsettings.yml", ["800-2-C_**"]),
    w("shared_TEST-sync-appsettings.yml"),
    w("shared_PROD_sync-appsettings.yml", ["shared-C_**"]),
    w("800-3_TEST_build-and-deploy-docker.yaml"),
    w("cibuild.yml"),
  ];
  const known = ["800-1", "800-1-C", "800-2", "800-2-C", "800-3", "800-3-C", "shared-C"];
  const of = (file: string) => componentOfWorkflow(`.github/workflows/${file}`, workflows, known);
  assert.equal(of("800-1_TEST_build-and-deploy.yaml"), "800-1");
  assert.equal(of("800-1_PROD_build-and-deploy.yaml"), "800-1", "dispatched on a branch: its own tag filter");
  assert.equal(of("800-2_TEST_sync-appsettings.yml"), "800-2-C", "the config sync deploys the config component, as its PROD counterpart says");
  assert.equal(of("shared_TEST-sync-appsettings.yml"), "shared-C", "separators do not matter");
  assert.equal(of("800-3_TEST_build-and-deploy-docker.yaml"), "800-3", "no counterpart: named after a known component");
  assert.equal(of("cibuild.yml"), undefined);
  assert.equal(componentOfWorkflow(".github/workflows/orders-test-deploy.yml", [], ["orders", "order"]), "orders", "the longest known name");
});

test("a deployment status's log is in an Actions run", () => {
  assert.equal(runUrlOf("https://github.com/Varner-AS/ecom-app-commerce/actions/runs/49549117946/job/152558241092"), "https://github.com/Varner-AS/ecom-app-commerce/actions/runs/49549117946");
  assert.equal(runUrlOf("https://example.com/actions/runs/1"), undefined);
  assert.equal(runUrlOf('https://github.com/a/b/actions/runs/1"){x}'), undefined);
  assert.equal(runUrlOf(null), undefined);
});

test("deployments from GitHub: a branch's gets the component of the workflow its run is of, each run looked up once", async () => {
  const repo = join(tmp, "commerce");
  mkdirSync(join(repo, ".github", "workflows"), { recursive: true });
  sh(repo, "init", "-q", "-b", "master");
  sh(repo, "config", "user.email", "t@example.com");
  sh(repo, "config", "user.name", "T");
  sh(repo, "remote", "add", "origin", "https://github.com/Varner-AS/ecom-app-commerce.git");
  writeFileSync(join(repo, ".github", "workflows", "800-1_TEST_build.yaml"), "on:\n  push:\n    branches: [master]\n");
  writeFileSync(join(repo, ".github", "workflows", "800-1_PROD_build.yaml"), "on:\n  push:\n    tags:\n    - '800-1_**'\n");
  sh(repo, "add", "-A");
  sh(repo, "commit", "-qm", "start");
  sh(repo, "tag", "800-1_v1.1.19");
  const run = (id: number) => `https://github.com/Varner-AS/ecom-app-commerce/actions/runs/${id}`;
  const node = (ref: string, prefix: string, logUrl: string, createdAt: string) => ({ environment: "test", createdAt, commitOid: "abc1234def", ref: { name: ref, prefix }, latestStatus: { state: "SUCCESS", logUrl } });
  const lookedUp: string[] = [];
  const c = new Components(async (args) => {
    const query = args.find((a) => a.startsWith("query="))!;
    if (query.includes("deployments(")) {
      const nodes = [
        node("master", "refs/heads/", `${run(2)}/job/9`, "2026-12-15T11:30:50Z"),
        node("master", "refs/heads/", `${run(3)}/job/9`, "2026-12-15T11:00:00Z"),
        node("800-1_v1.1.19", "refs/tags/", `${run(1)}/job/9`, "2026-12-10T10:51:44Z"),
      ];
      return JSON.stringify({ data: { repository: { deployments: { pageInfo: { hasNextPage: false }, nodes } } } });
    }
    lookedUp.push(query);
    return JSON.stringify({ data: { r0: { file: { path: ".github/workflows/800-1_TEST_build.yaml" } }, r1: null } });
  });
  const got = await c.deployments(repo);
  assert.deepEqual(
    got.map((d) => [d.ref, d.component]),
    [
      ["master", "800-1"],
      ["master", undefined],
      ["800-1_v1.1.19", undefined],
    ],
  );
  assert.equal(lookedUp.length, 1);
  assert.ok(lookedUp[0].includes(run(2)) && lookedUp[0].includes(run(3)) && !lookedUp[0].includes(run(1)), "only branches' runs");
  await c.deployments(repo, true);
  assert.equal(lookedUp.length, 1, "a run's workflow is asked once");
});

test("deployed: every tracked component has the change in that environment; others do not block, unknown is not deployed, pre-merge builds do not count", () => {
  const v = (component: string, env: string, contains?: boolean, extra = {}) => ({ component, env, version: `${component}_v1`, ...(contains !== undefined ? { contains } : {}), ...extra });
  const running = { versions: [v("cri", "test", true), v("cri", "prod", true), v("301-1", "test", false), v("301-1", "prod", false)] };
  const only = deployProgress([{ name: "mi", stages: ["release"], release: [{ stage: "release", tags: ["cri_v1.139"] }], running, components: ["cri"] }]);
  assert.deepEqual(only.map((p) => [p.stage, p.done]), [["release", 1], ["test", 1], ["prod", 1]]);
  const all = deployProgress([{ name: "mi", running }]);
  assert.deepEqual(all.map((p) => [p.stage, p.done]), [["test", 0], ["prod", 0]], "with all counting, 301-1 blocks");
  const unknown = deployProgress([{ name: "mi", running: { versions: [v("cri", "test", true)] }, components: ["cri", "300-4"] }]);
  assert.equal(unknown[0].repos[0].running, undefined, "300-4: nothing known in test");
  const pre = deployProgress([{ name: "mi", running: { versions: [v("cri", "test", true, { preMerge: true })] } }]);
  assert.deepEqual(pre, [], "a pre-merge build is no stage reached");
});

test("status text for the agents: what counts, who chose, the suggestion and shared changes", () => {
  const info: RepoComponents = {
    all: [{ name: "cri", sources: ["tag"] }, { name: "301-1", sources: ["tag"] }, { name: "301-1_PROD", sources: ["tag"], stale: true }],
    suggested: ["cri"],
    shared: [{ path: "shared/a.cs", mayAffect: ["301-1", "cri"] }],
    changed: 3,
    unmatched: 0,
    by: "user",
    tracked: ["301-1"],
  };
  assert.equal(componentsText(info), "components: 301-1 count (set by the user) of cri, 301-1; suggested: cri; shared change shared/a.cs may affect 301-1, cri");
  assert.equal(componentsText({ ...info, all: [info.all[0]] }), "", "one component: nothing to say");
  assert.equal(componentsText(undefined, ["cri"], "agent"), "components: cri (set by the agent)");
  assert.equal(componentsText(undefined), "");
});

const sh = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_COMMITTER_DATE: process.env.GIT_COMMITTER_DATE ?? "" } });

test("discovery in a repo: tags (stale legacy prefixes marked), workflows' tag and path filters, deployments, running.sh; the suggestion from the branch's commits", async () => {
  const repo = join(tmp, "mi");
  mkdirSync(join(repo, ".github", "workflows"), { recursive: true });
  sh(repo, "init", "-q", "-b", "master");
  sh(repo, "config", "user.email", "t@example.com");
  sh(repo, "config", "user.name", "T");
  for (const c of ["cri", "301-1"]) {
    const dir = c === "cri" ? "CRI" : c;
    writeFileSync(join(repo, ".github", "workflows", `release_${c}.yaml`), `on:\n  push:\n    paths:\n    - ${dir}/src/**\n    tags:\n    - '${c}_v**'\n`);
    mkdirSync(join(repo, dir, "src"), { recursive: true });
    writeFileSync(join(repo, dir, "src", "a.cs"), "1");
  }
  mkdirSync(join(repo, "shared"));
  writeFileSync(join(repo, "shared", "client.cs"), "1");
  sh(repo, "add", "-A");
  sh(repo, "commit", "-qm", "start");
  const old = (tag: string) => execFileSync("git", ["tag", "-a", tag, "-m", tag], { cwd: repo, env: { ...process.env, GIT_COMMITTER_DATE: "2025-01-01T00:00:00Z" } });
  old("301-9_PROD_v1.1"); // a legacy prefix with no root of its own beside it
  sh(repo, "tag", "-a", "cri_v1.1", "-m", "x");
  sh(repo, "tag", "-a", "301-1_v1.1", "-m", "x");
  sh(repo, "branch", "base");
  sh(repo, "checkout", "-qb", "feature");
  writeFileSync(join(repo, "CRI", "src", "a.cs"), "2");
  writeFileSync(join(repo, "shared", "client.cs"), "2");
  sh(repo, "commit", "-qam", "change");

  const c = new Components(async () => {
    throw new Error("no gh here");
  });
  const deployments: Deployment[] = [{ env: "test", ref: "300-4_v1.2", commit: "x", at: new Date().toISOString(), state: "SUCCESS" }];
  const found = await c.discover({ source: repo, path: repo, baseRef: "base" }, ["orders"], deployments);
  assert.ok(found);
  assert.deepEqual(
    found.all.map((x) => [x.name, x.sources.join("+"), Boolean(x.stale)]),
    [
      ["300-4", "deployment", false],
      ["301-1", "tag+workflow", false],
      ["301-9_PROD", "tag", true],
      ["cri", "tag+workflow", false],
      ["orders", "running", false],
    ],
  );
  assert.deepEqual(found.suggested, ["cri"]);
  assert.deepEqual(found.shared, [{ path: "shared/client.cs", mayAffect: ["300-4", "301-1", "cri", "orders"] }]);
  assert.equal(found.changed, 2);
  assert.deepEqual(await c.deployments(repo), [], "gh failing: no deployments, not an error");

  // The mapping file, from the feature's own copy.
  mkdirSync(join(repo, ".devtools"));
  writeFileSync(join(repo, ".devtools", "components.json"), '{ "*": ["shared/**"], "web": ["web/**"] }');
  const mapped = await c.discover({ source: repo, path: repo, baseRef: "base" }, [], []);
  assert.ok(mapped?.all.some((x) => x.name === "web" && x.sources.includes("mapping")));
  assert.deepEqual(mapped?.shared, [{ path: "shared/client.cs", mayAffect: ["301-1", "cri", "web"] }]);

  // Merged: the branch head is in the base now, so what the merge commit brought in counts.
  sh(repo, "checkout", "-q", "base");
  sh(repo, "merge", "-q", "--no-ff", "-m", "Merge feature", "feature");
  const merge = sh(repo, "rev-parse", "HEAD").trim();
  sh(repo, "checkout", "-q", "feature");
  assert.deepEqual(await new Components(async () => "").changedFiles(repo, "base"), [], "the branch's own diff is empty once merged");
  assert.deepEqual(await c.changedFiles(repo, "base", merge), ["CRI/src/a.cs", "shared/client.cs"]);
  assert.deepEqual((await c.discover({ source: repo, path: repo, baseRef: "base" }, [], [], false, merge))?.suggested, ["cri"]);

  const none = join(tmp, "none");
  mkdirSync(none);
  sh(none, "init", "-q");
  assert.equal(await c.discover({ source: none, path: none, baseRef: "HEAD" }, [], []), null, "no components at all");
});

test("a stage marker after an existing root makes a variant of it, never a component of its own", () => {
  const names = new Set(["cma", "cma_TEST", "cma_PROD", "cma_PROD,", "cma_Prod", "cma_staging-x", "cma_QA", "cma_products", "301-1", "301-9_PROD"]);
  for (const v of ["cma_TEST", "cma_PROD", "cma_PROD,", "cma_Prod", "cma_staging-x", "cma_QA"]) assert.equal(stageVariantOf(v, names), "cma", v);
  assert.equal(stageVariantOf("cma_products", names), undefined, "a marker is a word of its own");
  assert.equal(stageVariantOf("301-9_PROD", names), undefined, "no root 301-9: left as it is");
  assert.equal(stageVariantOf("cma", names), undefined);
  assert.deepEqual([...rootComponents(names)].sort(), ["301-1", "301-9_PROD", "cma", "cma_products"]);
});

test("discover: tags with a stray stage marker (cma_PROD,_v1.132) fold into the one root cma", async () => {
  const repo = join(tmp, "cma");
  mkdirSync(repo);
  sh(repo, "init", "-q", "-b", "master");
  sh(repo, "config", "user.email", "t@example.com");
  sh(repo, "config", "user.name", "T");
  writeFileSync(join(repo, "a.txt"), "1");
  sh(repo, "add", "-A");
  sh(repo, "commit", "-qm", "start");
  for (const t of ["cma_v1.131", "cma_TEST_v1.131", "cma_PROD_v1.130", "cma_PROD,_v1.132", "cma_prod,_v1.129", "cma_STAGING_v1.5"]) sh(repo, "tag", t);
  const c = new Components(async () => {
    throw new Error("no gh here");
  });
  const found = await c.discover({ source: repo, path: repo, baseRef: "master" }, [], [{ env: "test", ref: "cma_TEST_v1.131", commit: "x", at: new Date().toISOString(), state: "SUCCESS" }]);
  assert.deepEqual(found?.all.map((x) => x.name), ["cma"]);
  assert.deepEqual(found?.all[0].sources, ["deployment", "tag"]);
});

test("deployments: an environment whose newest successful deployment is older than 180 days is dropped when another of its kind is live", () => {
  const now = Date.parse("2026-12-15T12:00:00Z");
  const dep = (env: string, ref: string, at: string, state = "SUCCESS"): Deployment => ({ env, ref, commit: "c", at, state });
  const live = [dep("test", "cma_v1.150", "2026-12-10T10:00:00Z"), dep("prod", "cma_v1.149", "2026-12-11T10:00:00Z")];
  const dead = [dep("staging", "cma_v1.121", "2025-10-09T10:00:00Z"), dep("cma_Prod", "cma_v1.0.2", "2023-04-12T10:00:00Z")];
  assert.deepEqual(deployedVersions([...live, ...dead], now).map((v) => [v.env, v.version]), [["prod", "cma_v1.149"], ["test", "cma_v1.150"]]);
  // Only the newest *successful* deployment says an environment is alive: a recent failure does not.
  assert.deepEqual(deployedVersions([...live, ...dead, dep("staging", "cma_v1.160", "2026-12-14T10:00:00Z", "FAILURE")], now).map((v) => v.env).sort(), ["prod", "test"]);
  // A recent successful deployment keeps it; two live environments of a kind both stay.
  assert.deepEqual(deployedVersions([...live, dep("staging", "cma_v1.149", "2026-11-01T10:00:00Z")], now).map((v) => v.env).sort(), ["prod", "staging", "test"]);
  // No live environment of the kind: the old one is all there is and stays (old prod beside a live test).
  assert.deepEqual(deployedVersions([live[0], dead[1]], now).map((v) => v.env).sort(), ["cma_Prod", "test"]);
  assert.deepEqual(deployedVersions(dead, now).map((v) => v.env).sort(), ["cma_Prod", "staging"]);
});
