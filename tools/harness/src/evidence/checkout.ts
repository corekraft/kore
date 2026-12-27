import { join } from "node:path";
import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import type { Run } from "./section.js";

export interface CheckoutSite {
  pr: number;
  root: string;
}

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

function shellQuoted(text: string): string {
  return `'${text.replaceAll("'", `'\\''`)}'`;
}

export async function runCommands(
  runner: Runner,
  dir: string,
  commands: readonly string[],
): Promise<Run[]> {
  const runs: Run[] = [];
  for (const command of commands) {
    const script = `exec 2>&1\nexport CLAUDE_PROJECT_DIR=${shellQuoted(dir)}\n${command}`;
    const done = await runner.run("bash", ["-c", script], { cwd: dir });
    runs.push({
      command,
      code: done.code,
      output: done.stdout + done.stderr,
    });
  }
  return runs;
}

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

export async function removeCheckout(
  runner: Runner,
  site: CheckoutSite,
  dir: string,
): Promise<void> {
  await runner.run("git", ["worktree", "remove", "--force", dir], {
    cwd: site.root,
  });
}
