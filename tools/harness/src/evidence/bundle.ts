import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";

export const HARNESS_PACKAGE = "tools/harness";

export async function buildHarnessBundle(
  runner: Runner,
  dir: string,
  pr: number,
  mergeBase: string,
): Promise<void> {
  const done = await runner.run(
    "npm",
    ["--prefix", HARNESS_PACKAGE, "run", "build"],
    { cwd: dir },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `Cannot build the harness bundle in the checkout of PR #${pr}'s merge base ${mergeBase.slice(0, 12)}: npm run build exited ${done.code}: ${done.stderr.trim() || "no output"}. No command ran at the merge base, so the named tests did not run. Check that npm --prefix tools/harness run build succeeds in that checkout, then rerun harness pr evidence.`,
    );
  }
}
