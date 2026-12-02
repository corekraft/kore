import { join } from "node:path";
import { CommandError, type Runner } from "../runtime/index.js";

export interface AppChange {
  status: string;
  path: string;
}

export interface AppSource {
  flagsText(): Promise<string | undefined>;
  baseFlagsText(): Promise<string | undefined>;
  trackedPaths(): Promise<string[]>;
  changedPaths(): Promise<string[]>;
  changes(): Promise<AppChange[]>;
  headText(path: string): Promise<string>;
  headMessage(): Promise<string>;
}

export interface GitAppSourceOptions {
  runner: Runner;
  dir: string;
  base: string;
  readText: (path: string) => Promise<string | undefined>;
}

export function gitAppSource(options: GitAppSourceOptions): AppSource {
  const { runner, dir, base } = options;
  return {
    flagsText: () => options.readText(join(dir, "flags.yaml")),
    baseFlagsText: () => showOrUndefined(runner, dir, `${base}:flags.yaml`),
    trackedPaths: async () =>
      nulFields(await git(runner, dir, base, ["ls-files", "-z"])),
    changedPaths: async () =>
      nulFields(
        await git(runner, dir, base, [
          "diff",
          "--name-only",
          "-z",
          base,
          "HEAD",
        ]),
      ),
    changes: async () =>
      statusPairs(
        await git(runner, dir, base, [
          "diff",
          "--name-status",
          "-z",
          "--no-renames",
          base,
          "HEAD",
        ]),
      ),
    headText: (path) => headText(runner, dir, path),
    headMessage: () =>
      git(runner, dir, base, ["log", "-1", "--format=%B", "HEAD"]),
  };
}

async function git(
  runner: Runner,
  dir: string,
  base: string,
  args: string[],
): Promise<string> {
  try {
    const result = await runner.run("git", ["-C", dir, ...args]);
    return result.stdout;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    throw new Error(
      `eval could not read ${dir} with git (${args.join(" ")}): ${error.result.stderr.trim()}; check that --base ${base} names a commit in that repository`,
    );
  }
}

async function headText(
  runner: Runner,
  dir: string,
  path: string,
): Promise<string> {
  try {
    const result = await runner.run("git", ["-C", dir, "show", `HEAD:${path}`]);
    return result.stdout;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    throw new Error(
      `eval could not read ${path} at HEAD with git: ${error.result.stderr.trim()}`,
    );
  }
}

async function showOrUndefined(
  runner: Runner,
  dir: string,
  revisionPath: string,
): Promise<string | undefined> {
  try {
    const result = await runner.run("git", ["-C", dir, "show", revisionPath]);
    return result.stdout;
  } catch (error) {
    if (error instanceof CommandError) {
      return undefined;
    }
    throw error;
  }
}

function nulFields(text: string): string[] {
  return text.split("\0").filter((field) => field !== "");
}

function statusPairs(text: string): AppChange[] {
  const fields = nulFields(text);
  const changes: AppChange[] = [];
  for (let index = 0; index + 1 < fields.length; index += 2) {
    changes.push({
      status: fields[index] ?? "",
      path: fields[index + 1] ?? "",
    });
  }
  return changes;
}
