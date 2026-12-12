import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../..");
const harnessModules = resolve(here, "../node_modules");
const lintFiles = [
  "lint-yaml-flow-main.mjs",
  "lint-yaml-flow.mjs",
  "yaml-flow-exemptions.json",
];
const long = "a".repeat(50);

const dirs: string[] = [];

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function harnessOnlyCheckout(): string {
  const dir = mkdtempSync(join(tmpdir(), "yaml-flow-harness-only-"));
  dirs.push(dir);
  mkdirSync(join(dir, "ast-grep"));
  for (const name of lintFiles) {
    copyFileSync(join(repo, "ast-grep", name), join(dir, "ast-grep", name));
  }
  mkdirSync(join(dir, "tools", "harness"), { recursive: true });
  symlinkSync(
    harnessModules,
    join(dir, "tools", "harness", "node_modules"),
    "dir",
  );
  writeFileSync(join(dir, "multi.yaml"), `a: [${long}, ${long}]\n`);
  return dir;
}

describe("the YAML collection lint in a checkout that installs only the harness dependencies", () => {
  it("runs and reports a multi-line collection, with no tools/kore installed", () => {
    const dir = harnessOnlyCheckout();
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [join(dir, "ast-grep", "lint-yaml-flow-main.mjs"), "--", "multi.yaml"],
      { cwd: dir, encoding: "utf8" },
    );
    expect(stderr).toBe("1 found in 1 files, 0 skipped\n");
    expect(stdout).toBe(
      "multi.yaml:1:4 [] formats to more than one line; use block style\n",
    );
    expect(status).toBe(1);
  });
});
