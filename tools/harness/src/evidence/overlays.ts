import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";

const OVERLAYS = "infra/environments";

const SHARED = "common";

export function overlaysOf(
  changed: readonly string[],
  environments: readonly string[],
): string[] {
  const named = new Set<string>();
  let shared = false;
  for (const path of changed) {
    const parts = path.startsWith(`${OVERLAYS}/`)
      ? path.slice(OVERLAYS.length + 1).split("/")
      : [];
    const [name, ...rest] = parts;
    if (name === undefined || name === "" || rest.length === 0) {
      continue;
    }
    if (name === SHARED) {
      shared = true;
    } else {
      named.add(name);
    }
  }
  if (shared) {
    for (const environment of environments) {
      if (environment !== SHARED) {
        named.add(environment);
      }
    }
  }
  return [...named].sort();
}

export async function touchedOverlays(
  runner: Runner,
  input: { root: string; mergeBase: string; head: string },
): Promise<string[]> {
  const { root, mergeBase, head } = input;
  const diff = await runner.run(
    "git",
    ["diff", "--name-only", mergeBase, head, "--", OVERLAYS],
    { cwd: root },
  );
  if (diff.code !== 0) {
    throw new JudgeError(
      `Cannot list the overlays the change touches between ${mergeBase.slice(0, 12)} and ${head.slice(0, 12)}: ${diff.stderr.trim()}. Fetch both commits into this checkout, then rerun harness pr evidence.`,
    );
  }
  const tree = await runner.run(
    "git",
    ["ls-tree", "-d", "--name-only", head, `${OVERLAYS}/`],
    { cwd: root },
  );
  if (tree.code !== 0) {
    throw new JudgeError(
      `Cannot list the environments at the head ${head.slice(0, 12)}: ${tree.stderr.trim()}. Fetch the head commit into this checkout, then rerun harness pr evidence.`,
    );
  }
  const environments = tree.stdout
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => line.slice(line.lastIndexOf("/") + 1));
  return overlaysOf(
    diff.stdout.split("\n").filter((line) => line !== ""),
    environments,
  );
}
