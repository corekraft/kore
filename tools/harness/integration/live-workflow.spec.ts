import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (path: string) => readFileSync(join(repo, path), "utf8");
const live = read(".github/workflows/live.yml");
const nightly = read(".github/workflows/nightly.yml");

const realSuites = Object.keys(
  (
    JSON.parse(read("tools/kore/package.json")) as {
      scripts: Record<string, string>;
    }
  ).scripts,
)
  .filter((name) => name.startsWith("test:live:"))
  .map((name) => name.slice("test:live:".length));

const excluded = (() => {
  const list = /^excluded_suites=\(([^)]*)\)$/m.exec(
    read("tools/kore/scripts/nightly.sh"),
  )?.[1];
  return (list ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((name) => name.replace(/^test:live:/, ""));
})();

const options = (() => {
  const block =
    /^ {6}suite:\n(?:.*\n)*?^ {8}options:\n((?: {10}- .*\n)+)/m.exec(live)?.[1];
  return (block ?? "")
    .split("\n")
    .filter(Boolean)
    .map((line) => line.replace(/^ +- /, "").trim());
})();

it("runs on workflow_dispatch only, with no schedule, push or pull_request trigger", () => {
  expect(live).toMatch(/^on:\n {2}workflow_dispatch:\n {4}inputs:/m);
  expect(live).not.toMatch(/^ {2}(schedule|push|pull_request\w*):/m);
});

it("offers the live suites that nightly.sh does not exclude", () => {
  expect(live).toMatch(/^ {6}suite:\n(?:.*\n)*?^ {8}type: choice$/m);
  expect(excluded).toContain("footprint");
  expect(excluded).toContain("external-dns");
  expect([...options].sort()).toEqual(
    realSuites.filter((name) => !excluded.includes(name)).sort(),
  );
  expect(options).not.toContain("footprint");
  expect(options).toContain("lifecycle");
  expect(live).toMatch(/^ {8}default: lifecycle$/m);
});

it("holds only read scopes", () => {
  const top = /^permissions:\n((?: {2}.*\n)+)/m.exec(live)?.[1] ?? "";
  const job = /^ {4}permissions:\n((?: {6}.*\n)+)/m.exec(live)?.[1] ?? "";
  expect(top).toBe("  contents: read\n");
  expect(job).toBe("      contents: read\n      actions: read\n");
  expect(live).not.toMatch(/id-token|packages: write/);
});

it("one step gets the token", () => {
  const step =
    /- name: Clean local up and the chosen live suite\n((?: {8}.*\n)+)/.exec(
      live,
    )?.[1] ?? "";
  expect(step).toMatch(/^ {10}GH_TOKEN: \$\{\{ github\.token \}\}$/m);
  expect(live.match(/github\.token/g)).toHaveLength(1);
  expect(live.match(/GH_TOKEN/g)).toHaveLength(1);
});

it("pins every action to the SHA the nightly uses", () => {
  const uses = [...live.matchAll(/uses: (\S+)/g)].map((m) => m[1] as string);
  expect(uses.length).toBeGreaterThan(0);
  for (const use of uses) {
    expect(use).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    expect(nightly).toContain(`uses: ${use}\n`);
  }
});

it("shares the nightly concurrency group without cancelling a run in progress", () => {
  expect(nightly).toMatch(
    /^concurrency:\n {2}group: nightly\n {2}cancel-in-progress: false$/m,
  );
  expect(live).toMatch(
    /^concurrency:\n {2}group: nightly\n {2}cancel-in-progress: false$/m,
  );
});

it("runs the chosen suite through nightly.sh", () => {
  expect(live).toMatch(
    /KORE_NIGHTLY_SUITES: test:live:\$\{\{ inputs\.suite \}\}/,
  );
  expect(live).toMatch(/run: tools\/kore\/scripts\/nightly\.sh/);
  expect(live).toMatch(/GITHUB_STEP_SUMMARY/);
  expect(live).toMatch(/^ {4}timeout-minutes: \d+$/m);
});

it("excludes footprint and offers no run-count input", () => {
  expect(live).not.toMatch(/KORE_FOOTPRINT_RUNS|inputs\.runs/);
});

it("runs nightly.sh under pipefail", () => {
  const step =
    /- name: Clean local up and the chosen live suite\n((?: {8}.*\n)+)/.exec(
      live,
    )?.[1] ?? "";
  expect(step).toMatch(/^ {8}shell: bash$/m);
  expect(step).toMatch(/run: tools\/kore\/scripts\/nightly\.sh 2>&1 \| tee /);
});

it("installs tools with the mise cache off", () => {
  const step =
    /uses: jdx\/mise-action@\S+\n((?: {8}.*\n)+)/.exec(live)?.[1] ?? "";
  expect(step).toMatch(/^ {10}cache: false$/m);
});
