import { harnessFreshness, JudgeError } from "../judge/index.js";
import { bundleCommit, type CommandContext } from "../runtime/index.js";

export async function requireFreshBundle(
  { deps }: CommandContext,
  root: string,
  platform: string,
): Promise<void> {
  const api = async (args: readonly string[]): Promise<string> => {
    const done = await deps.runner.run("gh", args, { cwd: root });
    if (done.code !== 0) {
      throw new Error(done.stderr.trim());
    }
    return done.stdout;
  };
  const result = await harnessFreshness(api, platform, bundleCommit());
  if (result.state === "behind") {
    throw new JudgeError(result.message);
  }
  if (result.state === "unknown") {
    deps.stderr(`warning: ${result.message}\n`);
  }
}
