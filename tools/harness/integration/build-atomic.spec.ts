import { execFileSync } from "node:child_process";
import {
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const harnessRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "harness-build-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const build = (out: string) =>
  execFileSync(process.execPath, ["build.mjs", out], {
    cwd: harnessRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

describe("the bundle build", () => {
  it("replaces the live bundle by rename, so a reader never sees a half-written file", () => {
    const out = join(dir, "harness.mjs");
    writeFileSync(out, "// old bundle\n");
    linkSync(out, join(dir, "reader-view.mjs"));
    build(out);
    expect(readFileSync(join(dir, "reader-view.mjs"), "utf8")).toBe(
      "// old bundle\n",
    );
    expect(readFileSync(out, "utf8")).toContain("Usage: harness");
  });

  it("leaves no temporary file beside the bundles", () => {
    build(join(dir, "harness.mjs"));
    expect(readdirSync(dir).sort()).toEqual([
      "harness-guard.mjs",
      "harness.mjs",
    ]);
  });

  it("writes the guard-only bundle beside the full one, never older than it", () => {
    build(join(dir, "harness.mjs"));
    const full = statSync(join(dir, "harness.mjs")).mtimeMs;
    const guard = statSync(join(dir, "harness-guard.mjs")).mtimeMs;
    expect(guard).toBeGreaterThanOrEqual(full);
  });

  it("fails loudly and leaves no temporary file when the bundle cannot be put in place", () => {
    const out = join(dir, "harness.mjs");
    mkdirSync(out);
    writeFileSync(join(out, "keep"), "x");
    expect(() => build(out)).toThrow();
    expect(readdirSync(dir)).toEqual(["harness.mjs"]);
    expect(readdirSync(out)).toEqual(["keep"]);
  });
});
