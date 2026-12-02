// Runs the named tests at a pull request's merge base, with only the test files the PR changes applied (ADR 0195).
import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import {
  addCheckout,
  checkoutDir,
  removeCheckout,
  runCommands,
  type CheckoutSite,
} from "./checkout.js";
import { installDependencies, touchedPackages } from "./dependencies.js";
import { testFilesOf, verdictOf } from "./proof.js";
import type { Proof } from "./section.js";

/**
 * The merge base of the head and the PR's base commit, read from this checkout. It is refused,
 * before any command runs, when this checkout cannot name it.
 */
export async function mergeBaseOf(
  runner: Runner,
  site: CheckoutSite,
  head: string,
  base: string | undefined,
): Promise<string> {
  if (base === undefined) {
    throw new JudgeError(
      `gh returned no base commit for PR #${site.pr}, so no named test can run at its merge base. Check \`gh auth status\`, then rerun harness pr evidence.`,
    );
  }
  const done = await runner.run("git", ["merge-base", head, base], {
    cwd: site.root,
  });
  const mergeBase = done.stdout.trim();
  if (done.code !== 0 || mergeBase === "") {
    throw new JudgeError(
      `Cannot find the merge base of the head ${head.slice(0, 12)} and the base of PR #${site.pr} in this checkout, so no named test ran. Fetch the PR's base branch into this checkout, then rerun harness pr evidence.`,
    );
  }
  return mergeBase;
}

/** The test files the PR adds or changes between its merge base and its head. */
async function testFilesChanged(
  runner: Runner,
  site: CheckoutSite,
  mergeBase: string,
  head: string,
): Promise<string[]> {
  const done = await runner.run(
    "git",
    ["diff", "--name-only", "--diff-filter=AM", mergeBase, head],
    { cwd: site.root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `Cannot list the paths PR #${site.pr} changes from its merge base: ${done.stderr.trim()}. Fetch the PR's base branch into this checkout, then rerun harness pr evidence.`,
    );
  }
  return testFilesOf(done.stdout.split("\n").filter((path) => path !== ""));
}

/**
 * Runs each named test in a detached checkout of the merge base, with only the test files the PR
 * changes applied from its head, after the head's --run commands have run there as setup, and
 * removes the checkout whatever happens. The setup's own runs are not proof. Each test's run carries
 * what it proves (proof.ts).
 */
export async function runAtMergeBase(
  runner: Runner,
  site: CheckoutSite,
  head: string,
  mergeBase: string,
  plan: {
    paths: readonly string[];
    setup: readonly string[];
    tests: readonly string[];
  },
): Promise<Proof> {
  const applied = await testFilesChanged(runner, site, mergeBase, head);
  const dir = checkoutDir(site, "base-", mergeBase);
  await addCheckout(runner, site, dir, mergeBase, "merge base");
  try {
    if (applied.length > 0) {
      const checkout = await runner.run(
        "git",
        ["checkout", head, "--", ...applied],
        { cwd: dir },
      );
      if (checkout.code !== 0) {
        throw new JudgeError(
          `Cannot apply the test files of PR #${site.pr} to its merge base ${mergeBase.slice(0, 12)}: ${checkout.stderr.trim()}. Nothing was posted; rerun harness pr evidence.`,
        );
      }
    }
    await installDependencies(
      runner,
      dir,
      site.pr,
      { label: "merge base", commit: mergeBase },
      touchedPackages(plan.paths),
    );
    if (plan.setup.length > 0) {
      await runCommands(runner, dir, plan.setup);
    }
    const runs = await runCommands(runner, dir, plan.tests);
    return {
      base: mergeBase,
      applied,
      runs: runs.map((run) => ({ ...run, verdict: verdictOf(run) })),
    };
  } finally {
    await removeCheckout(runner, site, dir);
  }
}
