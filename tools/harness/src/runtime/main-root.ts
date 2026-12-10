import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CliDeps } from "./command.js";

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
