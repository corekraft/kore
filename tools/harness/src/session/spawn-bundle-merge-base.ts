import { environments, readOverlay } from "../flag/index.js";
import { withoutGitEnv, type CliDeps } from "../runtime/index.js";
import { definitionPaths } from "./definition-paths.js";
import { FAILED } from "./output.js";

export const MERGE_BASE_FLAG = "spawn-bundle-merge-base";

const REVIEWER = "principles-review";

interface Refusal {
  error: string;
  code: number;
}

type Deps = Pick<CliDeps, "runner" | "env">;

export async function mergeBaseOn(
  fs: CliDeps["fs"],
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes("local")) {
    return false;
  }
  const overlay = await readOverlay(fs, root, "local");
  return overlay.features[MERGE_BASE_FLAG] === true;
}

function leadLine(path: string): string {
  return `The lead of the product runs \`harness bundle build --worktree ${path}\` from its own terminal, then reruns session spawn. A writer reports blocked to its lead with that line.`;
}

function noStamp(root: string): string {
  return `The harness bundle has no commit stamp, so it cannot be compared with this worktree's sources. ${leadLine(root)}`;
}

function refusal(error: string): Refusal {
  return { error, code: FAILED };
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

function short(sha: string): string {
  return sha.slice(0, 12);
}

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
    throw new Error(done.stderr.trim() || `exit code ${done.code}`);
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
  if (changed === 0) {
    return undefined;
  }
  return refusal(
    `The head changes ${changed} ${files(changed)} in the definitions (${paths.join(", ")}) since its merge base ${short(base)}. The Reviewer reads its own definition from these paths, so hold this head. Report blocked to your lead.`,
  );
}

async function againstBase(
  deps: Deps,
  root: string,
  stamp: string,
  role: string,
): Promise<Refusal | undefined> {
  const base = await gitText(deps, root, ["merge-base", "HEAD", "origin/main"]);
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
    `The harness bundle (built at ${stamp}) is older than the sources under tools/harness at the merge base ${short(base)}: ${changed} ${files(changed)} changed since. ${leadLine(root)}`,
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
  try {
    return await againstBase(deps, root, stamp, role);
  } catch (error) {
    return refusal(
      `Could not compare the harness bundle (${stamp}) with the merge base of this head: ${messageOf(error)}. ${leadLine(root)}`,
    );
  }
}
