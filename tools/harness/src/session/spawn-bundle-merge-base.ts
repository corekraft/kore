import { environments, FlagError, readOverlay } from "../flag/index.js";
import {
  bundleMainRoot,
  withoutGitEnv,
  type CliDeps,
} from "../runtime/index.js";
import { definitionPaths } from "./definition-paths.js";
import { FAILED } from "./output.js";

export const MERGE_BASE_FLAG = "spawn-bundle-merge-base";

const REVIEWER = "principles-review";

interface Refusal {
  error: string;
  code: number;
}

type Deps = Pick<CliDeps, "runner" | "env">;

function refusal(error: string): Refusal {
  return { error, code: FAILED };
}

export interface FlagWarning {
  warning: string;
}

export async function mergeBaseOn(
  deps: Pick<CliDeps, "fs" | "env" | "runner" | "bundleUrl">,
): Promise<boolean | FlagWarning> {
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    return false;
  }
  try {
    if (!(await environments(deps.fs, main)).includes("local")) {
      return false;
    }
    const overlay = await readOverlay(deps.fs, main, "local");
    return overlay.features[MERGE_BASE_FLAG] === true;
  } catch (error) {
    if (!(error instanceof FlagError)) {
      throw error;
    }
    return {
      warning: `The local overlay of the main checkout cannot be read, so the check of main is used, and ${MERGE_BASE_FLAG} is taken as off: ${error.message}. Fix ${main}/infra/environments/local/environment.yaml, then rerun session spawn.`,
    };
  }
}

function leadLine(path: string): string {
  return `The lead of the product runs \`harness bundle build --worktree ${path}\` from its own terminal, then reruns session spawn. If bundle build refuses this head, or session spawn still refuses, report blocked to your lead with that refusal.`;
}

function noStamp(root: string): string {
  return `The harness bundle has no commit stamp, so it cannot be compared with the sources under tools/harness at the merge base. ${leadLine(root)}`;
}

function noBase(error: unknown): string {
  return `Could not find the merge base of this head with origin/main: ${messageOf(error)}. Run \`git fetch origin main\`, then rerun session spawn. If the fetch does not fix it, the head has no common history with main. Report blocked to your lead with this message.`;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function changedCount(stdout: string): number {
  return stdout.split("\n").filter((line) => line.trim() !== "").length;
}

function files(count: number): string {
  return count === 1 ? "file" : "files";
}

function differing(count: number): string {
  return count === 1 ? "1 file differs" : `${count} files differ`;
}

function short(sha: string): string {
  return sha.slice(0, 12);
}

class GitFailure extends Error {}

async function gitText(
  deps: Deps,
  root: string,
  args: readonly string[],
): Promise<string> {
  const done = await deps.runner.run("git", args, {
    cwd: root,
    env: withoutGitEnv(deps.env),
  });
  if (done.code !== 0) {
    throw new GitFailure(done.stderr.trim() || `exit code ${done.code}`);
  }
  return done.stdout.trim();
}

async function heldBy(
  deps: Deps,
  root: string,
  base: string,
): Promise<Refusal | undefined> {
  const paths = await definitionPaths(
    (args) => gitText(deps, root, args),
    base,
  );
  const changed = changedCount(
    await gitText(deps, root, [
      "diff",
      "--name-only",
      base,
      "HEAD",
      "--",
      ...paths,
    ]),
  );
  if (changed > 0) {
    return refusal(
      `The head changes ${changed} ${files(changed)} in the definitions (${paths.join(", ")}) since its merge base ${short(base)}. The Reviewer reads its own definition from these paths, so hold this head. Report blocked to your lead.`,
    );
  }
  const loose = changedCount(
    await gitText(deps, root, ["status", "--porcelain", "--", ...paths]),
  );
  if (loose === 0) {
    return undefined;
  }
  return refusal(
    `The head leaves ${loose} uncommitted or untracked ${files(loose)} in the definitions (${paths.join(", ")}). The Reviewer reads its own definition from these paths, so hold this head. Remove those files, then rerun session spawn. Committing them does not lift the hold. Report blocked to your lead.`,
  );
}

async function againstBase(
  deps: Deps,
  root: string,
  stamp: string,
  role: string,
  base: string,
): Promise<Refusal | undefined> {
  if (role === REVIEWER) {
    const held = await heldBy(deps, root, base);
    if (held !== undefined) {
      return held;
    }
  }
  const changed = changedCount(
    await gitText(deps, root, [
      "diff",
      "--name-only",
      stamp,
      base,
      "--",
      "tools/harness",
    ]),
  );
  if (changed === 0) {
    return undefined;
  }
  return refusal(
    `The harness bundle (built at ${stamp}) does not match the sources under tools/harness at the merge base ${short(base)}: ${differing(changed)}. ${leadLine(root)}`,
  );
}

export async function mergeBaseGate(
  deps: Deps,
  root: string,
  stampOf: () => string | undefined,
  role: string,
): Promise<Refusal | undefined> {
  const stamp = stampOf();
  if (stamp === undefined) {
    return refusal(noStamp(root));
  }
  let base: string;
  try {
    base = await gitText(deps, root, ["merge-base", "HEAD", "origin/main"]);
  } catch (error) {
    if (!(error instanceof GitFailure)) {
      throw error;
    }
    return refusal(noBase(error));
  }
  try {
    return await againstBase(deps, root, stamp, role, base);
  } catch (error) {
    if (!(error instanceof GitFailure)) {
      throw error;
    }
    return refusal(
      `Could not compare the harness bundle (${stamp}) with the merge base of this head: ${messageOf(error)}. ${leadLine(root)}`,
    );
  }
}
