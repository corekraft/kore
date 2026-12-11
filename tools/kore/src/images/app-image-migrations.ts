import { createHash } from "node:crypto";
import { classifyMigrationFile } from "../delivery/index.js";
import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";

export interface AppMigrationCheck {
  migrations: "expand-only";
  migrationFiles: { path: string; sha256: string }[];
}

const flywayFolder =
  /^bff\/src\/main\/(resources|kotlin|java)\/(.*\/)?db\/migration\//;

export async function checkAppMigrations(
  runner: Runner,
  source: string,
  commit: string,
): Promise<AppMigrationCheck | undefined> {
  await requireCommit(runner, source, commit);
  const listed = await git(runner, source, [
    "ls-tree",
    "-r",
    "-z",
    "--name-only",
    commit,
    "--",
    "migrations",
    "bff/src/main",
  ]);
  const paths = listed.stdout.split("\0").filter((path) => path !== "");
  const flyway = paths.filter((path) => flywayFolder.test(path));
  if (flyway.length > 0) {
    throw new Error(
      `Flyway migrations found at ${flyway.join(", ")}. Flyway reads that folder at run time and this check cannot classify it. Remove those files from commit ${commit}, then rerun.`,
    );
  }
  const migrationPaths = paths
    .filter((path) => path.startsWith("migrations/"))
    .sort();
  if (migrationPaths.length === 0) {
    return undefined;
  }
  const refused: { path: string; reason: string }[] = [];
  const migrationFiles: AppMigrationCheck["migrationFiles"] = [];
  for (const path of migrationPaths) {
    const { stdout } = await git(runner, source, ["show", `${commit}:${path}`]);
    const classified = classifyMigrationFile(path, stdout);
    if (classified.class === "contract") {
      refused.push({ path: classified.path, reason: classified.reason });
      continue;
    }
    migrationFiles.push({
      path,
      sha256: createHash("sha256").update(stdout).digest("hex"),
    });
  }
  if (refused.length > 0) {
    const list = refused
      .map((file) => `${file.path} (${file.reason})`)
      .join("; ");
    throw new Error(
      `Migrations at commit ${commit} are not expand-only: ${list}. Remove each contract statement from this commit and put it in a later release, then rerun.`,
    );
  }
  return { migrations: "expand-only", migrationFiles };
}

async function requireCommit(
  runner: Runner,
  source: string,
  commit: string,
): Promise<void> {
  try {
    await git(runner, source, ["cat-file", "-e", `${commit}^{commit}`]);
  } catch (error) {
    if (error instanceof CommandTimeoutError) {
      throw error;
    }
    if (error instanceof CommandError) {
      throw new Error(
        `Commit ${commit} is not in the checkout at ${source}. Fetch it into that checkout, then rerun.`,
      );
    }
    throw error;
  }
}

function git(runner: Runner, source: string, args: string[]) {
  return runner.run("git", ["-C", source, ...args], { capture: true });
}
