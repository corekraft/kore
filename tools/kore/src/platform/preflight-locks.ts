import { readFile } from "node:fs/promises";
import { describeSigners, isReleaseLock } from "./release-lock.js";
import { reasonOf, type MissingPrerequisite } from "./preflight-message.js";

interface LockKind {
  name: string;
  flag: string;
  file: string;
}

const chartLock: LockKind = {
  name: "release chart lock",
  flag: "--platform-chart-lock",
  file: "platform-charts.lock.json",
};
const imageLock: LockKind = {
  name: "release image lock",
  flag: "--platform-template-lock",
  file: "template-images.lock.json",
};

async function lockProblem(
  kind: LockKind,
  path: string | undefined,
): Promise<MissingPrerequisite | undefined> {
  const fix = `pass the ${kind.file} attached to the release`;
  if (path === undefined) {
    return { name: kind.name, problem: `${kind.flag} is not given`, fix };
  }
  let lock: unknown;
  try {
    lock = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    return {
      name: kind.name,
      problem: `${kind.flag} ${path} is not readable as ${kind.file}: ${reasonOf(error)}`,
      fix,
    };
  }
  if (isReleaseLock(lock)) {
    return undefined;
  }
  return {
    name: kind.name,
    problem: `${kind.flag} ${path} is signed by ${describeSigners(lock)}, not by release automation at a version tag`,
    fix: `${fix}; a main lock serves a local proof only`,
  };
}

export async function lockProblems(locks: {
  chartLock: string | undefined;
  templateLock: string | undefined;
}): Promise<MissingPrerequisite[]> {
  const problems: MissingPrerequisite[] = [];
  for (const [kind, path] of [
    [chartLock, locks.chartLock],
    [imageLock, locks.templateLock],
  ] as const) {
    const problem = await lockProblem(kind, path);
    if (problem !== undefined) {
      problems.push(problem);
    }
  }
  return problems;
}
