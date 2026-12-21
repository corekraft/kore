import { readFile } from "node:fs/promises";
import { checkAppChange, gitAppSource } from "../delivery/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import type { CommandContext } from "./context.js";
import { boolFlag, stringFlag } from "./flags.js";
import { print } from "./output.js";

export async function appCheckCommand(
  context: CommandContext,
): Promise<number> {
  const { parsed, runner } = context;
  const dir = parsed.positional[0];
  if (dir === undefined) {
    throw new Error(
      "app-check needs the app directory: kore app-check <dir> --base <ref> [--plaintext-scan] [--identity-source]",
    );
  }
  const base = stringFlag(parsed, "base");
  if (base === undefined) {
    throw new Error(
      "app-check needs --base <ref>, the commit the pull request branched from",
    );
  }
  const location = await repositoryLocation(runner, dir);
  const report = await checkAppChange(
    gitAppSource({
      runner,
      dir: location.top,
      folder: location.folder,
      base,
      readText: readOptionalText,
    }),
    {
      identitySource: boolFlag(parsed, "identity-source"),
      plaintextScan: boolFlag(parsed, "plaintext-scan")
        ? { runner, dir }
        : undefined,
    },
  );
  print(report, true);
  return report.verdict === "pass" ? 0 : 1;
}

interface RepositoryLocation {
  top: string;
  folder: string;
}

async function repositoryLocation(
  runner: Runner,
  dir: string,
): Promise<RepositoryLocation> {
  try {
    const top = await gitLine(runner, dir, "--show-toplevel");
    const prefix = await gitLine(runner, dir, "--show-prefix");
    return { top, folder: prefix === "" ? "." : prefix.replace(/\/$/, "") };
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    const stderr = error.result.stderr.trim();
    if (error.result.code === 128 && stderr.includes("not a git repository")) {
      throw new Error(
        `app-check cannot read ${dir} with git: it is not inside a git repository, so nothing is checked. Pass the app directory inside its repository, such as apps/undercurrent in a kore checkout, then rerun the check.`,
      );
    }
    throw new Error(
      `app-check cannot read ${dir} with git: ${stderr}. Fix that git error, then rerun the check.`,
    );
  }
}

async function gitLine(
  runner: Runner,
  dir: string,
  option: string,
): Promise<string> {
  const result = await runner.run("git", ["-C", dir, "rev-parse", option]);
  return result.stdout.trim();
}

async function readOptionalText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}
