import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const harnessRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "harness-host-update-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const buildAll = () =>
  execFileSync(
    process.execPath,
    [
      "build.mjs",
      join(dir, "harness.mjs"),
      join(dir, "hook-client.mjs"),
      join(dir, "host-update.mjs"),
    ],
    {
      cwd: harnessRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

describe("the host updater bundle", () => {
  it("starts with node and prints its usage when given the help flag", () => {
    buildAll();
    const output = execFileSync(
      process.execPath,
      [join(dir, "host-update.mjs"), "--help"],
      { cwd: dir, encoding: "utf8" },
    );
    expect(output).toContain("Usage: host-update");
  });
});
