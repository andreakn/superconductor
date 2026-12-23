// Lines: optional groups of repos, so a feature only spans one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyConfigInput, plainCodec } from "../src/main/core/config.ts";
import { lineConfig, linesOf, reposFor, servesLine } from "../src/shared/lines.ts";

test("lines come from the repos on them; repos on no line serve every line", () => {
  const repos = [{ name: "web", line: "Acme" }, { name: "tools" }, { name: "blog", line: "Personal" }, { name: "reports", line: "Acme" }];
  assert.deepEqual(linesOf(repos), ["Acme", "Personal"]);
  assert.deepEqual(linesOf(repos.filter((r) => !r.line)), [], "no lines: the concept stays out of sight");
  assert.deepEqual(reposFor(repos, "Acme").map((r) => r.name), ["web", "tools", "reports"]);
  assert.deepEqual(reposFor(repos, undefined).map((r) => r.name), ["web", "tools", "blog", "reports"]);
  assert.ok(servesLine({}, "Acme") && !servesLine({ line: "Personal" }, "Acme"));
});

test("a repo's line is saved trimmed, and dropped when empty", () => {
  const c = applyConfigInput({}, { repos: [{ name: "web", path: "/w", line: " Acme " }, { name: "api", path: "/a", line: " " }] }, plainCodec);
  assert.deepEqual(c.repos, [{ name: "web", path: "/w", line: "Acme" }, { name: "api", path: "/a" }]);
});

test("a line's own settings win, the general ones fill in; its own Jira is a whole other Jira", async () => {
  const { forLine, featureRoots, configView } = await import("../src/main/core/config.ts");
  const base = {
    featuresRoot: "/f",
    archiveRoot: "/a",
    branchPrefix: "superconductor",
    repos: [],
    jira: { level: "required" as const, site: "https://ours.atlassian.net", email: "me@ours", project: "OUR" },
    prInstructions: "Short titles.",
    defaultAgent: "claude" as const,
    defaultMode: "bypassPermissions" as const,
    lines: { Acme: { featuresRoot: "/acme/f", branchPrefix: "feature", jira: { level: "optional" as const, site: "https://acme.atlassian.net" } }, Quiet: { jira: { level: "off" as const } } },
  };
  const acme = forLine(base, "Acme");
  assert.equal(acme.featuresRoot, "/acme/f");
  assert.equal(acme.archiveRoot, "/a", "not set for the line: the general one");
  assert.equal(acme.branchPrefix, "feature");
  assert.deepEqual(acme.jira, { level: "optional", site: "https://acme.atlassian.net" }, "nothing of the general Jira leaks in");
  assert.equal(acme.prInstructions, "Short titles.");
  assert.equal(forLine(base, "Quiet").jira.level, "off");
  assert.deepEqual(forLine(base, undefined), forLine(base, "Unknown"));
  assert.deepEqual(featureRoots(base), ["/f", "/acme/f"]);

  // Tokens: sealed, never shown, and kept when the line is renamed.
  const sealed = { canEncrypt: true, encrypt: (s: string) => `E(${s})`, decrypt: (s: string) => s.slice(2, -1) };
  let stored = applyConfigInput({}, { lines: { Acme: { jira: { level: "optional", site: "https://acme.atlassian.net", token: "secret" }, branchPrefix: " " } } }, sealed);
  assert.deepEqual(stored.lines, { Acme: { jira: { level: "optional", site: "https://acme.atlassian.net", token: { enc: "E(secret)" } } } }, "empty settings are dropped");
  const view = configView(stored);
  assert.deepEqual(view.lines?.Acme.jira, { level: "optional", site: "https://acme.atlassian.net", hasToken: true });
  stored = applyConfigInput(stored, { ...view, lines: { Customer: { ...view.lines!.Acme, renamedFrom: "Acme" } } }, sealed);
  assert.deepEqual(stored.lines?.Customer.jira?.token, { enc: "E(secret)" }, "the token follows the rename");
  assert.equal(stored.lines?.Acme, undefined);
  assert.equal("hasToken" in (stored.lines?.Customer.jira ?? {}), false);
  assert.equal(applyConfigInput(stored, { lines: { Customer: {} } }, sealed).lines, undefined, "a line with nothing of its own is not saved");
});

test("Jira concerts survive save, load and the window's view; nameless and repeated ones are dropped", async () => {
  const { applyConfigInput: apply, configView, loadLocalConfig, saveLocalConfig, forLine } = await import("../src/main/core/config.ts");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const team = "4b7198e6-1a14-4267-9dc4-eaeca46ee37f";
  const stored = apply(
    {},
    {
      lines: {
        Northwind: {
          jira: {
            level: "optional",
            project: "TPM",
            token: "secret",
            concerts: [
              { name: " SHOP commerce ", filterId: "21716", jql: " ", project: "shop", labels: [], fields: { customfield_11801: team } },
              { name: "Marketing BAU", labels: [" marketing-bau ", ""] },
              { name: "SHOP commerce", project: "X" },
              { name: "  " },
            ],
          },
        },
      },
    },
    plainCodec,
  );
  const expected = [
    { name: "SHOP commerce", filterId: "21716", project: "SHOP", fields: { customfield_11801: team } },
    { name: "Marketing BAU", labels: ["marketing-bau"] },
  ];
  assert.deepEqual(stored.lines?.Northwind.jira?.concerts, expected);
  const dir = mkdtempSync(join(tmpdir(), "superconductor-concerts-"));
  try {
    saveLocalConfig(dir, stored);
    const loaded = loadLocalConfig(dir);
    assert.deepEqual(forLine(loaded, "Northwind").jira.concerts, expected);
    const view = configView(stored);
    assert.deepEqual(view.lines?.Northwind.jira?.concerts, expected);
    assert.equal(JSON.stringify(view).includes("secret"), false);
    // Saved again from the window, they stay as they were.
    assert.deepEqual(apply(stored, view, plainCodec).lines?.Northwind.jira?.concerts, expected);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("manual Jira status is the orchestra's: on the general Jira or its own, kept by save and view, absent by default", async () => {
  const { configView, loadLocalConfig, saveLocalConfig, forLine } = await import("../src/main/core/config.ts");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const own = { level: "optional" as const, site: "https://acme.atlassian.net" };
  const stored = applyConfigInput(
    {},
    {
      jira: { level: "expected", site: "https://ours.atlassian.net" },
      lines: { General: { jiraStatus: "manual" }, Own: { jira: own, jiraStatus: "manual" }, Auto: { jira: own }, Unset: { jiraStatus: undefined }, Odd: { jiraStatus: "auto" as never, branchPrefix: "x" } },
    },
    plainCodec,
  );
  assert.deepEqual(stored.lines, { General: { jiraStatus: "manual" }, Own: { jira: own, jiraStatus: "manual" }, Auto: { jira: own }, Odd: { branchPrefix: "x" } });
  const dir = mkdtempSync(join(tmpdir(), "superconductor-jirastatus-"));
  try {
    saveLocalConfig(dir, stored);
    const loaded = loadLocalConfig(dir);
    assert.equal(forLine(loaded, "General").jiraStatus, "manual");
    assert.equal(forLine(loaded, "General").jira.site, "https://ours.atlassian.net", "still on the general Jira");
    assert.equal(forLine(loaded, "Own").jiraStatus, "manual");
    for (const line of ["Auto", "Odd", "Unknown", undefined]) assert.equal("jiraStatus" in forLine(loaded, line), false, String(line));
    const view = configView(stored);
    assert.equal(lineConfig(view, "General").jiraStatus, "manual");
    assert.equal(lineConfig(view, "General").jira?.site, "https://ours.atlassian.net");
    assert.equal(lineConfig(view, "Auto").jiraStatus, undefined);
    assert.equal(lineConfig(view).jiraStatus, undefined);
    // Saved again from the window it stays; set back to automatic it is gone.
    assert.deepEqual(applyConfigInput(stored, view, plainCodec).lines, stored.lines);
    assert.equal(applyConfigInput(stored, { ...view, lines: { General: { jiraStatus: undefined } } }, plainCodec).lines, undefined);
    // Typed by hand in the file: anything but "manual" is automatic.
    saveLocalConfig(dir, { lines: { Typed: { jiraStatus: "Manual?" as never } } });
    assert.equal(forLine(loadLocalConfig(dir), "Typed").jiraStatus, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
