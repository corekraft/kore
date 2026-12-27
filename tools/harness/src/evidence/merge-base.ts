import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import {
  addCheckout,
  checkoutDir,
  removeCheckout,
  runCommands,
  type CheckoutSite,
} from "./checkout.js";
import { installDependencies } from "./dependencies.js";
import { testFilesOf, verdictOf } from "./proof.js";
import type { Proof } from "./section.js";

const HARNESS_PACKAGE = "tools/harness";
const MERGE_BASE_PACKAGES = ["tools/kore", HARNESS_PACKAGE];

async function packagesAtMergeBase(
  runner: Runner,
  site: CheckoutSite,
  mergeBase: string,
): Promise<string[]> {
  const lockFiles = MERGE_BASE_PACKAGES.map(
    (pkg) => `${pkg}/package-lock.json`,
  );
  const done = await runner.run(
    "git",
    ["ls-tree", mergeBase, "--", ...lockFiles],
    {
      cwd: site.root,
    },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `Cannot read the tree of the merge base ${mergeBase.slice(0, 12)} of PR #${site.pr} in this checkout, so it is unknown which of ${lockFiles.join(", ")} exist there: ${done.stderr.trim() || "no output"}. Nothing ran at the merge base. Fetch the PR's base branch into this checkout, then rerun harness pr evidence.`,
    );
  }
  const listed = done.stdout.split("\n").map((line) => line.split("\t")[1]);
  return MERGE_BASE_PACKAGES.filter((pkg) =>
    listed.includes(`${pkg}/package-lock.json`),
  );
}

async function buildHarnessBundle(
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
      `Cannot build the harness bundle at the merge base ${mergeBase.slice(0, 12)} of PR #${pr}: npm run build exited ${done.code}: ${done.stderr.trim() || "no output"}. No --run setup or --test command ran at the merge base. To reproduce it, run git worktree add --detach <dir> ${mergeBase}, then npm ci --prefix tools/harness --ignore-scripts --prefer-offline and npm --prefix tools/harness run build in <dir>. A source failure clears when the PR's base branch is merged into its head, which moves the merge base; a host failure clears when the host is fixed. Then rerun harness pr evidence.`,
    );
  }
}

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

export async function runAtMergeBase(
  runner: Runner,
  site: CheckoutSite,
  head: string,
  mergeBase: string,
  plan: {
    setup: readonly string[];
    tests: readonly string[];
  },
): Promise<Proof> {
  const applied = await testFilesChanged(runner, site, mergeBase, head);
  const packages = await packagesAtMergeBase(runner, site, mergeBase);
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
      packages,
    );
    if (packages.includes(HARNESS_PACKAGE)) {
      await buildHarnessBundle(runner, dir, site.pr, mergeBase);
    }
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
