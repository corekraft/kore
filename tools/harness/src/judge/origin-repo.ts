import { bundleMainRoot, type CliDeps } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { withoutGit } from "./local-api.js";

const REMOTE = /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/;

export async function originRepoOf(
  deps: Pick<CliDeps, "env" | "runner" | "bundleUrl">,
): Promise<string> {
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    throw new JudgeError(
      "Cannot find the main checkout from the harness bundle's location, so there is no repository to name. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository.",
    );
  }
  const gitEnv = withoutGit(deps.env);
  const done = await deps.runner.run("git", ["remote", "get-url", "origin"], {
    cwd: main,
    env: gitEnv,
  });
  const repo = REMOTE.exec(done.stdout.trim())?.[1];
  if (done.code !== 0 || repo === undefined) {
    throw new JudgeError(
      `The main checkout's origin remote is not a GitHub repository (${done.stdout.trim() || done.stderr.trim() || "no origin"}). Set it with \`git remote set-url origin <url>\`, then rerun.`,
    );
  }
  return repo;
}
