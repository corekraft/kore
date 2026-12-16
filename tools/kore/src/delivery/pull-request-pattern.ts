import {
  CommandError,
  type RunOptions,
  type Runner,
} from "../runtime/index.js";
import { safetyPatternFailures } from "./app-eval.js";
import { gitAppSource } from "./app-source.js";

const IDENTITY_FLAG = "app-eval-identity-source";
const AUTHOR = {
  GIT_AUTHOR_NAME: "safety-pattern check",
  GIT_AUTHOR_EMAIL: "safety-pattern-check@localhost",
  GIT_COMMITTER_NAME: "safety-pattern check",
  GIT_COMMITTER_EMAIL: "safety-pattern-check@localhost",
};

export interface PullRequestPatternInput {
  runner: Runner;
  dir: string;
  base: string;
  head: string;
  title: string;
  identitySource: boolean;
  worktree: string;
  readText: (path: string) => Promise<string | undefined>;
}

export interface PullRequestPatternReport {
  verdict: "pass" | "fail";
  failures: string[];
}

export function squashMessage(title: string, bodies: string[]): string {
  const kept = bodies.map((body) => body.trim()).filter((body) => body !== "");
  return `${[title.trim(), ...kept].join("\n\n")}\n`;
}

export function identitySourceFlag(
  overlayText: string,
  overlayPath: string,
): boolean {
  let overlay: { features?: Record<string, unknown> } | null;
  try {
    overlay = JSON.parse(overlayText);
  } catch {
    throw new Error(
      `safety-pattern: ${overlayPath} is not JSON, so features.${IDENTITY_FLAG} cannot be read. Pass the overlay file of the kore checkout that holds that flag, then rerun the check.`,
    );
  }
  const value = overlay?.features?.[IDENTITY_FLAG];
  if (typeof value !== "boolean") {
    throw new Error(
      `safety-pattern cannot read features.${IDENTITY_FLAG} in ${overlayPath} as a JSON boolean true or false, so the check stops. Set the flag on main in corekraft/kore, then pin the caller to that commit.`,
    );
  }
  return value;
}

export async function checkPullRequestPattern(
  input: PullRequestPatternInput,
): Promise<PullRequestPatternReport> {
  const { runner, dir, base, worktree } = input;
  const squash = await commitSquash(input);
  await git(runner, dir, base, [
    "worktree",
    "add",
    "--detach",
    worktree,
    squash,
  ]);
  try {
    const failures = await safetyPatternFailures(
      gitAppSource({ runner, dir: worktree, base, readText: input.readText }),
      { identitySource: input.identitySource },
    );
    return { verdict: failures.length === 0 ? "pass" : "fail", failures };
  } finally {
    await git(runner, dir, base, ["worktree", "remove", "--force", worktree]);
  }
}

async function commitSquash(input: PullRequestPatternInput): Promise<string> {
  const { runner, dir, base, head, title } = input;
  const log = await git(runner, dir, base, [
    "log",
    "--reverse",
    "--format=%B%x00",
    `${base}..${head}`,
  ]);
  const bodies = log.split("\0");
  const sha = await git(
    runner,
    dir,
    base,
    ["commit-tree", `${head}^{tree}`, "-p", base],
    {
      input: squashMessage(title, bodies),
      env: { ...process.env, ...AUTHOR },
    },
  );
  return sha.trim();
}

async function git(
  runner: Runner,
  dir: string,
  base: string,
  args: string[],
  options: RunOptions = {},
): Promise<string> {
  try {
    return (await runner.run("git", ["-C", dir, ...args], options)).stdout;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    throw new Error(
      `safety-pattern could not run git ${args.join(" ")} in ${dir}: ${error.result.stderr.trim()}; check that --base ${base} names a commit in that repository`,
    );
  }
}
