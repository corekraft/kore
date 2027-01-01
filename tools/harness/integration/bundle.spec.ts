import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { isBuiltin } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  hasNonLiteralLoad,
  importSpecifiers,
} from "../tests/import-scan-support.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const harnessRoot = resolve(here, "..");
const bundle = resolve(harnessRoot, "../../skills/bin/harness.mjs");

let temp = "";
beforeAll(() => {
  temp = mkdtempSync(join(tmpdir(), "harness-bundle-"));
  execFileSync(process.execPath, ["build.mjs", join(temp, "harness.mjs")], {
    cwd: harnessRoot,
    stdio: "inherit",
  });
});
afterAll(() => rmSync(temp, { recursive: true, force: true }));

function node(file: string, ...args: string[]) {
  return execFileSync(process.execPath, [file, ...args], {
    cwd: temp,
    encoding: "utf8",
  });
}

function runHook(root: string, ...args: string[]) {
  return spawnSync(process.execPath, [bundle, ...args], {
    cwd: temp,
    encoding: "utf8",
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
  });
}

describe("bundled harness", () => {
  it("runs --help from a directory with no node_modules", () => {
    expect(readdirSync(temp)).not.toContain("node_modules");
    expect(node(join(temp, "harness.mjs"), "--help")).toContain("Domains:");
  });

  it("the built skills/bin/harness.mjs runs --help from a temp directory", () => {
    expect(node(bundle, "--help")).toContain("Domains:");
    expect(
      JSON.parse(node(bundle, "harness", "version", "--json")),
    ).toHaveProperty("version");
  });

  it("the built skills/bin/harness.mjs judges a workflow with the YAML parser", () => {
    const root = mkdtempSync(join(temp, "workflow-root-"));
    mkdirSync(join(root, "infra/plans"), { recursive: true });
    const workflows = join(root, ".github/workflows");
    mkdirSync(workflows, { recursive: true });
    writeFileSync(
      join(workflows, "good.yml"),
      `name: good
on:
  pull_request:
permissions:
  contents: read
jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - run: echo hi
`,
    );
    const good = runHook(root, "hook", "workflow-permissions", "--strict");
    expect(good.status).toBe(0);
    expect(good.stdout).toBe("");
    expect(good.stderr).toBe("");

    writeFileSync(
      join(workflows, "good.yml"),
      `name: good
on:
  pull_request:
permissions: {<<: {contents: write}}
jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - run: echo hi
`,
    );
    const bad = runHook(root, "hook", "workflow-permissions", "--strict");
    expect(bad.status).toBe(1);
    expect(bad.stdout).toBe("");
    expect(bad.stderr).toBe(
      "good.yml: the YAML merge key `<<` appears under permissions; write the keys out in full under permissions and drop the merge key\n",
    );
  });

  it("loads only Node built-ins, by any import form, with no dynamic loads", () => {
    const code = readFileSync(bundle, "utf8");
    const specs = importSpecifiers(code);
    expect(specs.length).toBeGreaterThan(0);
    expect(specs.filter((spec) => !isBuiltin(spec))).toEqual([]);
    expect(hasNonLiteralLoad(code)).toBe(false);
  });
});
