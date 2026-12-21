import { join, posix } from "node:path";
import { CommandError, type Runner } from "../runtime/index.js";

export interface AppChange {
  status: string;
  path: string;
}

export interface AppCommit {
  sha: string;
  message: string;
  changedPaths: string[];
  addedOrChangedPaths: string[];
  flagsText: string | undefined;
  parentFlagsText: string | undefined;
}

export interface AppSource {
  flagsText(): Promise<string | undefined>;
  baseFlagsText(): Promise<string | undefined>;
  trackedPaths(): Promise<string[]>;
  changedPaths(): Promise<string[]>;
  changes(): Promise<AppChange[]>;
  headText(path: string): Promise<string>;
  headMessage(): Promise<string>;
  commits(): Promise<AppCommit[]>;
}

export interface GitAppSourceOptions {
  runner: Runner;
  dir: string;
  base: string;
  folder?: string | undefined;
  readText: (path: string) => Promise<string | undefined>;
}

export function gitAppSource(options: GitAppSourceOptions): AppSource {
  const { runner, dir, base } = options;
  const folder = options.folder ?? ".";
  const scope = folderScope(folder);
  return {
    flagsText: () => options.readText(join(dir, folder, "flags.yaml")),
    baseFlagsText: () =>
      showOrUndefined(
        runner,
        dir,
        `${base}:${appRevision(folder, "flags.yaml")}`,
      ),
    trackedPaths: async () =>
      appFields(
        await git(runner, dir, base, ["ls-files", "-z", ...scope]),
        folder,
      ),
    changedPaths: async () =>
      appFields(
        await git(runner, dir, base, [
          "diff",
          "--name-only",
          "-z",
          base,
          "HEAD",
          ...scope,
        ]),
        folder,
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
          ...scope,
        ]),
        folder,
      ),
    headText: (path) => headText(runner, dir, appRevision(folder, path)),
    headMessage: () =>
      git(runner, dir, base, ["log", "-1", "--format=%B", "HEAD"]),
    commits: async () => {
      const shas = lines(
        await git(runner, dir, base, [
          "rev-list",
          "--reverse",
          "--first-parent",
          `${base}..HEAD`,
          ...scope,
        ]),
      );
      return Promise.all(
        shas.map((sha) => commitRead(runner, dir, base, folder, sha)),
      );
    },
  };
}

async function commitRead(
  runner: Runner,
  dir: string,
  base: string,
  folder: string,
  sha: string,
): Promise<AppCommit> {
  const [message, changed, statuses, flagsText, parentFlagsText] =
    await Promise.all([
      git(runner, dir, base, ["log", "-1", "--format=%B", sha]),
      git(runner, dir, base, [
        "diff",
        "--name-only",
        "-z",
        `${sha}^`,
        sha,
        ...folderScope(folder),
      ]),
      git(runner, dir, base, [
        "diff",
        "--name-status",
        "-z",
        "--no-renames",
        `${sha}^`,
        sha,
        ...folderScope(folder),
      ]),
      showOrUndefined(
        runner,
        dir,
        `${sha}:${appRevision(folder, "flags.yaml")}`,
      ),
      showOrUndefined(
        runner,
        dir,
        `${sha}^:${appRevision(folder, "flags.yaml")}`,
      ),
    ]);
  return {
    sha,
    message,
    changedPaths: appFields(changed, folder),
    addedOrChangedPaths: statusPairs(statuses, folder)
      .filter((change) => change.status !== "D")
      .map((change) => change.path),
    flagsText,
    parentFlagsText,
  };
}

function folderScope(folder: string): string[] {
  return folder === "." ? [] : ["--", folder];
}

function appRevision(folder: string, path: string): string {
  return posix.join(folder, path);
}

function appPath(folder: string, repositoryPath: string): string | undefined {
  if (folder === ".") {
    return repositoryPath;
  }
  const prefix = `${folder}/`;
  return repositoryPath.startsWith(prefix)
    ? repositoryPath.slice(prefix.length)
    : undefined;
}

function appFields(text: string, folder: string): string[] {
  return nulFields(text).flatMap((path) => appPath(folder, path) ?? []);
}

function lines(text: string): string[] {
  return text.split("\n").filter((line) => line !== "");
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
  repositoryPath: string,
): Promise<string> {
  try {
    const result = await runner.run("git", [
      "-C",
      dir,
      "show",
      `HEAD:${repositoryPath}`,
    ]);
    return result.stdout;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    throw new Error(
      `eval could not read ${repositoryPath} at HEAD with git: ${error.result.stderr.trim()}`,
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

function statusPairs(text: string, folder: string): AppChange[] {
  const fields = nulFields(text);
  const changes: AppChange[] = [];
  for (let index = 0; index + 1 < fields.length; index += 2) {
    const path = appPath(folder, fields[index + 1] ?? "");
    if (path !== undefined) {
      changes.push({ status: fields[index] ?? "", path });
    }
  }
  return changes;
}
