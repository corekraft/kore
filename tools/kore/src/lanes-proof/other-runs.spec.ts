import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { refuseOtherRuns } from "./other-runs.js";

const root = "/work/kore";
const commit = "3f9a1c2d4e5f60718293a4b5c6d7e8f901234567";
const otherCommit = "8a1b2c3d4e5f60718293a4b5c6d7e8f901234567";

const runnerListing = (stdout: string) =>
  ({ run: vi.fn(async () => ({ stdout, stderr: "", code: 0 })) }) as unknown as Runner;

test("refuses containers of another checkout, and names that checkout", async () => {
  const runner = runnerListing(`/elsewhere/kore/tools/kore/src/lanes-proof\tkore-lanes-proof:${commit}\n`);
  await expect(refuseOtherRuns(runner, root, commit)).rejects.toThrow(
    "lanes-proof has containers from another checkout at /elsewhere/kore. Run `kore lanes-proof down` in that checkout, then run this command again.",
  );
});

test("refuses containers of another commit, and names that commit", async () => {
  const runner = runnerListing(`${root}/tools/kore/src/lanes-proof\tkore-lanes-proof:${otherCommit}\n`);
  await expect(refuseOtherRuns(runner, root, commit)).rejects.toThrow(
    `lanes-proof has containers of commit ${otherCommit}, not ${commit}.`,
  );
});

test("accepts containers of this checkout and this commit", async () => {
  const runner = runnerListing(`${root}/tools/kore/src/lanes-proof\tkore-lanes-proof:${commit}\n`);
  await expect(refuseOtherRuns(runner, root, commit)).resolves.toBeUndefined();
});
