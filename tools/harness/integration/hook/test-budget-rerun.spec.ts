import { rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { TEST_MS, rerunSlow } from "../../src/hook/test-budget-rerun.js";
import {
  nodeFileSystem,
  ProcessRunner,
  type CliDeps,
} from "../../src/runtime/index.js";
import { testHarness } from "../../src/testing/index.js";

const HARNESS = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const REPO = resolve(HARNESS, "../..");
const SPEC = `${HARNESS}/src/judge/release-branch.spec.ts`;
const TEST_NAME =
  "the release branch is the one release-please opens its release pull request from";
const OUTPUT = `${HARNESS}/test-results/budget-rerun.json`;

afterAll(() => {
  rmSync(OUTPUT, { force: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function depsWithShard(shard: string): CliDeps {
  const harness = testHarness({
    env: { ...process.env, KORE_UNIT_SHARD: shard },
  });
  harness.deps.runner = new ProcessRunner();
  harness.deps.fs = nodeFileSystem;
  return harness.deps;
}

describe("test-budget rerun under KORE_UNIT_SHARD", () => {
  it.each(["1/2", "2/2"])(
    "reads a real rerun time for one file when the shard setting is %s",
    async (shard) => {
      vi.stubEnv("KORE_UNIT_SHARD", shard);
      const result = await rerunSlow(
        depsWithShard(shard),
        REPO,
        "tools/harness",
        [
          {
            name: SPEC,
            ms: TEST_MS + 4,
            tests: [{ name: TEST_NAME, ms: TEST_MS + 4 }],
          },
        ],
        () => Promise.resolve(true),
      );
      expect(result.problems).toEqual([]);
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings[0]).toMatch(
        /its rerun took \d+ ms, so it passes on rerun/,
      );
      expect(result.warnings[0]).not.toContain("left no readable time");
    },
  );
});
