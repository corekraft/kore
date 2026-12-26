import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CliDeps } from "./command.js";
import { CommandError } from "./errors.js";

export async function mainRoot(
  deps: Pick<CliDeps, "root" | "env" | "cwd" | "runner">,
): Promise<string | undefined> {
  const checkout = await deps.root().catch(() => undefined);
  const override = deps.env["KORE_ROOT"];
  if (override !== undefined && override !== "") {
    return resolve(deps.cwd, override);
  }
  if (checkout === undefined) {
    return undefined;
  }
  const git = await deps.runner.run(
    "git",
    ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    { cwd: checkout },
  );
  if (git.code === 124) {
    throw new CommandError(
      `git did not answer in time, so the main checkout is not known. Run \`git -C ${checkout} rev-parse --git-common-dir\` to see why, or set KORE_ROOT to the root of the main checkout.`,
    );
  }
  const common = git.stdout.trim();
  return git.code === 0 && common !== "" ? dirname(common) : undefined;
}

export function withoutGitEnv(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

export async function bundleMainRoot(
  deps: Pick<CliDeps, "env" | "runner" | "bundleUrl">,
): Promise<string | undefined> {
  if (deps.bundleUrl === undefined) {
    return undefined;
  }
  const checkout = resolve(dirname(fileURLToPath(deps.bundleUrl)), "../..");
  const git = await deps.runner.run(
    "git",
    ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    { cwd: checkout, env: withoutGitEnv(deps.env) },
  );
  const common = git.stdout.trim();
  return git.code === 0 && common !== "" ? dirname(common) : undefined;
}
