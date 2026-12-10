import { rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_REPOSITORY, type Runner } from "../runtime/index.js";
import { MAIN_BRANCH } from "./allowlist.js";
import { HostUpdateReadError } from "./read-error.js";

export const REPOSITORY_URL = `https://github.com/${DEFAULT_REPOSITORY}.git`;
export const MAIN_REF = `refs/heads/${MAIN_BRANCH}`;

const TRANSFER_TIMEOUT_MS = 300_000;

async function git(
  runner: Runner,
  args: readonly string[],
  options: { cwd?: string; timeoutMs?: number } = {},
): Promise<string> {
  const done = await runner.run("git", args, options);
  if (done.code !== 0) {
    throw new HostUpdateReadError(
      `git ${args[0]} failed with exit code ${done.code}`,
    );
  }
  return done.stdout;
}

async function hasHead(clone: string): Promise<boolean> {
  try {
    await stat(join(clone, "HEAD"));
    return true;
  } catch (error) {
    const code = String((error as { code?: unknown }).code);
    if (code === "ENOENT") {
      return false;
    }
    throw new HostUpdateReadError(`could not read the bare clone (${code})`);
  }
}

async function transfer(runner: Runner, clone: string): Promise<void> {
  if (await hasHead(clone)) {
    await git(
      runner,
      ["fetch", "--no-tags", REPOSITORY_URL, `+${MAIN_REF}:${MAIN_REF}`],
      { cwd: clone, timeoutMs: TRANSFER_TIMEOUT_MS },
    );
    return;
  }
  await rm(clone, { recursive: true, force: true });
  await git(
    runner,
    [
      "clone",
      "--bare",
      "--single-branch",
      "--branch",
      MAIN_BRANCH,
      "--no-tags",
      REPOSITORY_URL,
      clone,
    ],
    { timeoutMs: TRANSFER_TIMEOUT_MS },
  );
}

export async function syncBareClone(
  runner: Runner,
  clone: string,
): Promise<string> {
  await transfer(runner, clone);
  const commit = await git(
    runner,
    ["rev-parse", "--verify", "--end-of-options", `${MAIN_REF}^{commit}`],
    { cwd: clone },
  );
  return commit.trim();
}
