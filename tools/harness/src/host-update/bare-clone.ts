import { rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_REPOSITORY, type Runner } from "../runtime/index.js";
import { MAIN_BRANCH } from "./allowlist.js";
import { HostUpdateReadError } from "./read-error.js";

export const REPOSITORY_URL = `https://github.com/${DEFAULT_REPOSITORY}.git`;
export const MAIN_REF = `refs/heads/${MAIN_BRANCH}`;
export const RELEASE_TAG = /^v\d+\.\d+\.\d+$/;

const TRANSFER_TIMEOUT_MS = 300_000;

const TIMEOUT_EXIT_CODE = 124;
const SPAWN_FAILURE_EXIT_CODE = 127;

function cause(code: number): string {
  if (code === TIMEOUT_EXIT_CODE) {
    return `The command ran past the ${TRANSFER_TIMEOUT_MS / 1000} second timeout.`;
  }
  if (code === SPAWN_FAILURE_EXIT_CODE) {
    return "git could not be started.";
  }
  return "git stopped with an error.";
}

async function git(
  runner: Runner,
  clone: string,
  args: readonly string[],
  options: { cwd?: string; timeoutMs?: number } = {},
): Promise<string> {
  const done = await runner.run("git", args, options);
  if (done.code !== 0) {
    throw new HostUpdateReadError(
      `git ${args[0]} failed with exit code ${done.code}. ${cause(done.code)} Check that git is installed and that github.com is reachable, then rerun. If it fails again, remove ${clone}.`,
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
    throw new HostUpdateReadError(
      `could not read the bare clone (${code}) at ${clone}. Check the permissions of ${clone}, or remove it, then rerun.`,
    );
  }
}

async function transfer(runner: Runner, clone: string): Promise<void> {
  if (await hasHead(clone)) {
    await git(
      runner,
      clone,
      ["fetch", "--no-tags", REPOSITORY_URL, `+${MAIN_REF}:${MAIN_REF}`],
      { cwd: clone, timeoutMs: TRANSFER_TIMEOUT_MS },
    );
    return;
  }
  await rm(clone, { recursive: true, force: true });
  await git(
    runner,
    clone,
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

export async function fetchReleaseTag(
  runner: Runner,
  clone: string,
  tag: string,
): Promise<void> {
  if (!RELEASE_TAG.test(tag)) {
    throw new HostUpdateReadError(
      `the release tag ${tag} is not vX.Y.Z. Pass the tag of the newest release.`,
    );
  }
  const ref = `refs/tags/${tag}`;
  await git(
    runner,
    clone,
    ["fetch", "--no-tags", REPOSITORY_URL, `+${ref}:${ref}`],
    { cwd: clone, timeoutMs: TRANSFER_TIMEOUT_MS },
  );
}

export async function syncBareClone(
  runner: Runner,
  clone: string,
): Promise<string> {
  await transfer(runner, clone);
  const commit = await git(
    runner,
    clone,
    ["rev-parse", "--verify", "--end-of-options", `${MAIN_REF}^{commit}`],
    { cwd: clone },
  );
  return commit.trim();
}
