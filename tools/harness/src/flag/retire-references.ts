import type { Runner } from "../runtime/index.js";
import { FlagError } from "./overlay.js";

export interface Reference {
  path: string;
  line: number;
  text: string;
}

const NO_MATCH = 1;

function referenceOf(line: string): Reference | undefined {
  const match = /^([^:]+):(\d+):(.*)$/.exec(line);
  if (match === null) {
    return undefined;
  }
  return {
    path: match[1] ?? "",
    line: Number(match[2]),
    text: match[3] ?? "",
  };
}

export async function remainingReferences(
  runner: Runner,
  base: string,
  flag: string,
): Promise<Reference[]> {
  const result = await runner.run(
    "git",
    ["grep", "-n", "-F", "-e", flag, "--"],
    { cwd: base },
  );
  if (result.code === NO_MATCH) {
    return [];
  }
  if (result.code !== 0) {
    throw new FlagError(
      `Cannot search the checkout for ${flag}: ${result.stderr.trim() || `git grep exited ${result.code}`}. Fix the checkout, then rerun.`,
    );
  }
  return result.stdout
    .split("\n")
    .filter((line) => line !== "")
    .map(referenceOf)
    .filter((reference): reference is Reference => reference !== undefined);
}
