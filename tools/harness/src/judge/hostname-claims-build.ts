import type { Runner } from "../runtime/index.js";

export const KORE_SOURCES = [
  "tools/kore/src",
  "tools/kore/package.json",
  "tools/kore/tsconfig.json",
] as const;

const REBUILD =
  "build kore on the judge machine (npm run build in tools/kore), then rerun the precheck";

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

async function treeOf(
  runner: Runner,
  cwd: string,
  path: string,
): Promise<string | undefined> {
  const done = await runner.run(
    "git",
    ["rev-parse", "--verify", "--quiet", `HEAD:${path}`],
    { cwd },
  );
  return done.code === 0 ? done.stdout.trim() : undefined;
}

export async function koreSourcesRefusal(
  runner: Runner,
  root: string,
  scratch: string,
  mainSha: string,
): Promise<string | undefined> {
  for (const path of KORE_SOURCES) {
    const judged = await treeOf(runner, root, path);
    const onMain = await treeOf(runner, scratch, path);
    if (judged === undefined || judged !== onMain) {
      return `${path} in ${root} is not main's (${mainSha}): the kore CLI there was built from other sources, so it may not hold main's hostname claim rules. Update the judge's checkout to origin/main, then ${REBUILD}`;
    }
  }
  return undefined;
}
