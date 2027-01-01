import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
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

  it("the built skills/bin/harness.mjs parses workflow YAML", () => {
    const result = spawnSync(
      process.execPath,
      [bundle, "judge", "declaration"],
      {
        cwd: temp,
        input: "Refs #8467\nSafety pattern: no-behaviour-change\n",
        encoding: "utf8",
      },
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("PR body declaration: ok");
  });

  it("loads only Node built-ins, by any import form, with no dynamic loads", () => {
    const code = readFileSync(bundle, "utf8");
    const specs = importSpecifiers(code);
    expect(specs.length).toBeGreaterThan(0);
    expect(specs.filter((spec) => !isBuiltin(spec))).toEqual([]);
    expect(hasNonLiteralLoad(code)).toBe(false);
  });
});
