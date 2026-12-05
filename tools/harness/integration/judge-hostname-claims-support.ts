import { existsSync } from "node:fs";
import { join } from "node:path";
import { KORE_CLI, koreBuildRefusal } from "../src/judge/index.js";
import { ProcessRunner } from "../src/runtime/index.js";

export async function assertBuildCurrent(repoRoot: string): Promise<void> {
  if (!existsSync(join(repoRoot, KORE_CLI))) {
    return;
  }
  const stale = await koreBuildRefusal(new ProcessRunner(), repoRoot, KORE_CLI);
  if (stale !== undefined) {
    throw new Error(`the spec would run against a stale kore build: ${stale}`);
  }
}
