import type { Runner } from "../runtime/index.js";
import { JudgeError } from "./errors.js";

export const KORE_SOURCES = [
  "tools/kore/src",
  "tools/kore/package.json",
  "tools/kore/tsconfig.json",
] as const;

const REBUILD =
  "build kore on the judge machine (npm run build in tools/kore), then rerun the precheck";

function gitEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

export async function koreBuildRefusal(
  runner: Runner,
  root: string,
  cli: string,
): Promise<string | undefined> {
  const done = await runner.run(
    "find",
    [...KORE_SOURCES, "-type", "f", "-newer", cli, "-print", "-quit"],
    { cwd: root },
  );
  if (done.code !== 0) {
    return `could not compare the kore CLI ${cli} in ${root} with its sources (${done.stderr.trim()}), so the hostname claims cannot be checked: ${REBUILD}`;
  }
  const newer = done.stdout.trim();
  if (newer === "") {
    return undefined;
  }
  return `the kore CLI in ${root} is older than its source ${newer}: it was built before that source changed, so it may not hold the current hostname claim rules: ${REBUILD}`;
}

async function uncommittedOf(
  runner: Runner,
  root: string,
): Promise<string | undefined> {
  const done = await runner.run(
    "git",
    ["status", "--porcelain", "--untracked-files=all", "--", ...KORE_SOURCES],
    { cwd: root, env: gitEnv() },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `git status failed in ${root} while the hostname claim check looked for uncommitted kore changes: ${done.stderr.trim()}. Check that ${root} is a git checkout, then rerun the precheck.`,
    );
  }
  const files = done.stdout
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => line.slice(3));
  return files.length === 0
    ? undefined
    : `the kore sources in ${root} have uncommitted or untracked changes (${files.join(", ")}), so a kore CLI built from them is not built from main's sources: commit or remove those changes, then ${REBUILD}`;
}

async function treeOf(
  runner: Runner,
  cwd: string,
  path: string,
): Promise<string | undefined> {
  const done = await runner.run(
    "git",
    ["rev-parse", "--verify", "--quiet", `HEAD:${path}`],
    { cwd, env: gitEnv() },
  );
  if (done.code === 0) {
    return done.stdout.trim();
  }
  if (done.code === 1 && done.stderr.trim() === "") {
    return undefined;
  }
  throw new JudgeError(
    `git rev-parse failed for ${path} in ${cwd} while the hostname claim check compared kore sources: ${done.stderr.trim()}. Check that ${cwd} is a git checkout with a commit, then rerun the precheck.`,
  );
}

export async function koreSourcesRefusal(
  runner: Runner,
  root: string,
  scratch: string,
  mainSha: string,
): Promise<string | undefined> {
  const uncommitted = await uncommittedOf(runner, root);
  if (uncommitted !== undefined) {
    return uncommitted;
  }
  for (const path of KORE_SOURCES) {
    const judged = await treeOf(runner, root, path);
    const onMain = await treeOf(runner, scratch, path);
    if (judged === undefined || judged !== onMain) {
      return `${path} in ${root} is not main's (${mainSha}): the kore CLI there was built from other sources, so it may not hold main's hostname claim rules. Update the judge's checkout to origin/main, then ${REBUILD}`;
    }
  }
  return undefined;
}
