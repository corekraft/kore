import type { Runner, RunResult } from "../runtime/index.js";
import { JudgeError } from "./errors.js";

const TOO_LARGE = /exceeded the maximum number of files|HTTP 406/i;

/** A pull request's diff text, and whether it was read from local git because gh refused it as too large. */
export interface PrDiff {
  text: string;
  local: boolean;
}

/** A pull request's diff text, and whether it came from local git because gh refused it as too large. */
export interface PrDiff {
  text: string;
  local: boolean;
}

/** The commits a pull request's diff runs between. */
export interface PrCommits {
  base: string;
  head: string;
}

/** Which pull request's diff to read, from where, and the fix its errors end with. */
export interface PrDiffInput {
  root: string;
  repo: string;
  pr: number;
  fix: string;
  commits?: PrCommits;
}

function refusedAsTooLarge(input: PrDiffInput, reason: string): JudgeError {
  return new JudgeError(
    `gh refused the diff of PR #${input.pr} as too large, and ${reason} ${input.fix}`,
  );
}

function isCommitsView(
  value: unknown,
): value is { baseRefOid: string; headRefOid: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "baseRefOid" in value &&
    typeof value.baseRefOid === "string" &&
    "headRefOid" in value &&
    typeof value.headRefOid === "string"
  );
}

async function commitsOf(
  runner: Runner,
  input: PrDiffInput,
): Promise<PrCommits> {
  if (input.commits !== undefined) {
    return input.commits;
  }
  const done = await runner.run(
    "gh",
    [
      "pr",
      "view",
      String(input.pr),
      "--json",
      "baseRefOid,headRefOid",
      "--repo",
      input.repo,
    ],
    { cwd: input.root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh pr view failed for PR #${input.pr}: ${done.stderr.trim()}. ${input.fix}`,
    );
  }
  const parsed: unknown = (() => {
    try {
      return JSON.parse(done.stdout);
    } catch (error) {
      if (error instanceof SyntaxError) {
        return undefined;
      }
      throw error;
    }
  })();
  if (!isCommitsView(parsed)) {
    throw new JudgeError(
      `gh returned unreadable commits for PR #${input.pr}, so its too-large diff cannot be read locally. ${input.fix}`,
    );
  }
  return { base: parsed.baseRefOid, head: parsed.headRefOid };
}

async function localDiff(runner: Runner, input: PrDiffInput): Promise<string> {
  const { base, head } = await commitsOf(runner, input);
  const git = (args: readonly string[]): Promise<RunResult> =>
    runner.run("git", args, { cwd: input.root });
  const fetched = await git([
    "fetch",
    "--quiet",
    `https://github.com/${input.repo}.git`,
    base,
    head,
  ]);
  if (fetched.code !== 0) {
    throw refusedAsTooLarge(
      input,
      `git could not fetch its base ${base} and head ${head} to read it locally: ${fetched.stderr.trim()}. Fix access to github.com/${input.repo}.`,
    );
  }
  const found = await git(["merge-base", base, head]);
  const mergeBase = found.stdout.trim();
  if (found.code !== 0 || mergeBase === "") {
    throw refusedAsTooLarge(
      input,
      `git finds no merge base of ${base} and ${head} to read it locally. Fetch the history of the PR's base branch.`,
    );
  }
  const diff = await git([
    "diff",
    "--no-color",
    "--no-ext-diff",
    "-M",
    mergeBase,
    head,
  ]);
  if (diff.code !== 0) {
    throw refusedAsTooLarge(
      input,
      `git could not write it locally: ${diff.stderr.trim()}.`,
    );
  }
  return diff.stdout;
}

/**
 * A pull request's diff through gh. When gh refuses it as too large (over 300 files), the diff
 * is read from local git between the PR's merge base and head, fetching both commits first.
 */
export async function readPrDiff(
  runner: Runner,
  input: PrDiffInput,
): Promise<PrDiff> {
  const done = await runner.run(
    "gh",
    ["pr", "diff", String(input.pr), "--repo", input.repo],
    { cwd: input.root },
  );
  if (done.code === 0) {
    return { text: done.stdout, local: false };
  }
  if (TOO_LARGE.test(done.stderr)) {
    return { text: await localDiff(runner, input), local: true };
  }
  throw new JudgeError(
    `gh pr diff failed for PR #${input.pr}: ${done.stderr.trim()}. ${input.fix}`,
  );
}
