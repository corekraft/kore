import { describe, expect, it } from "vitest";
import { buildHarnessBundle } from "./bundle.js";
import { FakeRunner } from "./write-support.js";

const DIR = "/repo/.kore/evidence/pr-2195-base-111122223333";
const MERGE_BASE = "1111222233334444555566667777888899990000";

describe("buildHarnessBundle builds the harness bundle in a checkout with its own build script", () => {
  it("runs the tools/harness build script in the checkout, so the bundle is written into that checkout", async () => {
    const runner = new FakeRunner([]);
    await buildHarnessBundle(runner, DIR, 2195, MERGE_BASE);
    expect(runner.calls).toEqual([
      {
        command: "npm",
        args: ["--prefix", "tools/harness", "run", "build"],
        options: { cwd: DIR },
      },
    ]);
  });

  it("refuses, naming the checkout and the fix, when the build exits non-zero", async () => {
    const runner = new FakeRunner([
      {
        match: () => true,
        result: { code: 1, stderr: "Could not resolve esbuild\n" },
      },
    ]);
    await expect(
      buildHarnessBundle(runner, DIR, 2195, MERGE_BASE),
    ).rejects.toThrow(
      "Cannot build the harness bundle in the checkout of PR #2195's merge base 111122223333: npm run build exited 1: Could not resolve esbuild. No command ran at the merge base, so the named tests did not run. Check that npm --prefix tools/harness run build succeeds in that checkout, then rerun harness pr evidence.",
    );
  });
});
