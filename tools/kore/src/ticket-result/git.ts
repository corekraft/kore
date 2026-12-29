import type { Runner } from "../runtime/index.js";

export async function git(
  runner: Runner,
  directory: string,
  args: string[],
): Promise<string> {
  return (await runner.run("git", ["-C", directory, ...args])).stdout;
}
