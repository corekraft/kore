// Detached checkouts under the evidence directory, where a named command runs at one commit (ADR 0195).
import { join } from "node:path";
import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import type { Run } from "./section.js";

/** The pull request and the repository root a checkout is made for. */
export interface CheckoutSite {
  pr: number;
  root: string;
}

/** Where the checkout of one commit lives: under the root's evidence directory, named by PR and commit. */
export function checkoutDir(
  site: CheckoutSite,
  name: string,
  commit: string,
): string {
  return join(
    site.root,
    ".kore",
    "evidence",
    `pr-${site.pr}-${name}${commit.slice(0, 12)}`,
  );
}

/** Runs each command in order in the directory, its stderr joined to its stdout in one stream. */
export async function runCommands(
  runner: Runner,
  dir: string,
  commands: readonly string[],
): Promise<Run[]> {
  const runs: Run[] = [];
  for (const command of commands) {
    const done = await runner.run("bash", ["-c", `exec 2>&1\n${command}`], {
      cwd: dir,
    });
    runs.push({
      command,
      code: done.code,
      output: done.stdout + done.stderr,
    });
  }
  return runs;
}

/** Adds a detached checkout of a commit in the directory, or names why it cannot. */
export async function addCheckout(
  runner: Runner,
  site: CheckoutSite,
  dir: string,
  commit: string,
  what: string,
): Promise<void> {
  const add = await runner.run(
    "git",
    ["worktree", "add", "--detach", dir, commit],
    { cwd: site.root },
  );
  if (add.code !== 0) {
    throw new JudgeError(
      `Cannot check out the ${what} ${commit.slice(0, 12)} of PR #${site.pr}: ${add.stderr.trim()}. Fetch the ${what} commit into this checkout, or remove a stale checkout at ${dir} with git worktree remove --force, then rerun harness pr evidence.`,
    );
  }
}

/** Removes a checkout made by addCheckout. */
export async function removeCheckout(
  runner: Runner,
  site: CheckoutSite,
  dir: string,
): Promise<void> {
  await runner.run("git", ["worktree", "remove", "--force", dir], {
    cwd: site.root,
  });
}
