import type { Runner } from "../runtime/index.js";
import {
  touchesHostInput,
  type CommitFact,
  type PullRequestFact,
} from "./accept-rule.js";
import { MAIN_BRANCH } from "./allowlist.js";

export class HostUpdateReadError extends Error {}

export interface ReadOptions {
  main: string;
  since?: string;
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const lines = (output: string): string[] =>
  output.split("\n").filter((line) => line !== "");

function parseJson(output: string): unknown {
  try {
    return JSON.parse(output) as unknown;
  } catch {
    return undefined;
  }
}

async function ghJson(
  runner: Runner,
  root: string,
  args: readonly string[],
  failure: string,
  unreadable: string,
): Promise<unknown> {
  const done = await runner.run("gh", args, { cwd: root });
  if (done.code !== 0) {
    throw new HostUpdateReadError(
      `${failure}: ${done.stderr.trim() || "no output"}. Check \`gh auth status\`, then rerun.`,
    );
  }
  const value = parseJson(done.stdout);
  if (value === undefined) {
    throw new HostUpdateReadError(`${unreadable}; rerun the command.`);
  }
  return value;
}

async function repositoryOf(runner: Runner, root: string): Promise<string> {
  const view = await ghJson(
    runner,
    root,
    ["repo", "view", "--json", "nameWithOwner"],
    "could not name the repository",
    "gh returned an unreadable answer for the repository name",
  );
  const name = text(record(view)?.["nameWithOwner"]);
  if (name === undefined) {
    throw new HostUpdateReadError(
      "gh returned no repository name; rerun the command.",
    );
  }
  return name;
}

async function commitsOf(
  runner: Runner,
  root: string,
  options: ReadOptions,
): Promise<string[]> {
  const range =
    options.since === undefined
      ? options.main
      : `${options.since}..${options.main}`;
  const done = await runner.run(
    "git",
    ["rev-list", "--first-parent", "--reverse", range],
    { cwd: root },
  );
  if (done.code !== 0) {
    const since = options.since === undefined ? "" : ` since ${options.since}`;
    throw new HostUpdateReadError(
      `could not read the commits of ${options.main}${since}: ${done.stderr.trim() || "no output"}`,
    );
  }
  return lines(done.stdout);
}

async function pathsOf(
  runner: Runner,
  root: string,
  sha: string,
): Promise<string[]> {
  const done = await runner.run(
    "git",
    [
      "diff-tree",
      "--root",
      "--no-commit-id",
      "--name-only",
      "-r",
      "-m",
      "--first-parent",
      sha,
    ],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new HostUpdateReadError(
      `could not read the changed paths of commit ${sha}: ${done.stderr.trim() || "no output"}`,
    );
  }
  return lines(done.stdout);
}

async function pullRequestsOf(
  runner: Runner,
  root: string,
  repo: string,
  sha: string,
): Promise<PullRequestFact[]> {
  const value = await ghJson(
    runner,
    root,
    ["api", "--method", "GET", `repos/${repo}/commits/${sha}/pulls`],
    `could not read the pull requests of commit ${sha}`,
    `gh returned an unreadable answer for the pull requests of commit ${sha}`,
  );
  if (!Array.isArray(value)) {
    throw new HostUpdateReadError(
      `gh returned an unreadable answer for the pull requests of commit ${sha}; rerun the command.`,
    );
  }
  const facts: PullRequestFact[] = [];
  for (const item of value) {
    const pull = record(item);
    const base = text(record(pull?.["base"])?.["ref"]) ?? "";
    const mergeCommitSha = text(pull?.["merge_commit_sha"]) ?? "";
    const mergedBy =
      base === MAIN_BRANCH && mergeCommitSha === sha
        ? await mergerOf(runner, root, repo, pull?.["number"])
        : undefined;
    facts.push({ base, mergeCommitSha, mergedBy });
  }
  return facts;
}

async function mergerOf(
  runner: Runner,
  root: string,
  repo: string,
  number: unknown,
): Promise<string | undefined> {
  if (typeof number !== "number") {
    throw new HostUpdateReadError(
      "gh returned a pull request with no number; rerun the command.",
    );
  }
  const value = await ghJson(
    runner,
    root,
    ["api", "--method", "GET", `repos/${repo}/pulls/${number}`],
    `could not read pull request ${number}`,
    `gh returned an unreadable answer for pull request ${number}`,
  );
  return text(record(record(value)?.["merged_by"])?.["login"]);
}

async function checksOf(
  runner: Runner,
  root: string,
  repo: string,
  sha: string,
): Promise<Record<string, string>> {
  const value = await ghJson(
    runner,
    root,
    [
      "api",
      "--method",
      "GET",
      `repos/${repo}/commits/${sha}/check-runs?filter=latest&per_page=100`,
    ],
    `could not read the check runs of commit ${sha}`,
    `gh returned an unreadable answer for the check runs of commit ${sha}`,
  );
  const runs = record(value)?.["check_runs"];
  if (!Array.isArray(runs)) {
    throw new HostUpdateReadError(
      `gh returned an unreadable answer for the check runs of commit ${sha}; rerun the command.`,
    );
  }
  const checks = new Map<string, string>();
  for (const item of runs) {
    const run = record(item);
    const name = text(run?.["name"]);
    if (name !== undefined && !checks.has(name)) {
      checks.set(name, text(run?.["conclusion"]) ?? "pending");
    }
  }
  return Object.fromEntries(checks);
}

export async function readCommitFacts(
  runner: Runner,
  root: string,
  options: ReadOptions,
): Promise<CommitFact[]> {
  const repo = await repositoryOf(runner, root);
  const shas = await commitsOf(runner, root, options);
  const facts: CommitFact[] = [];
  for (const sha of shas) {
    const paths = await pathsOf(runner, root, sha);
    if (!touchesHostInput(paths)) {
      facts.push({ sha, paths, pullRequests: [], checks: {} });
      continue;
    }
    facts.push({
      sha,
      paths,
      pullRequests: await pullRequestsOf(runner, root, repo, sha),
      checks: await checksOf(runner, root, repo, sha),
    });
  }
  return facts;
}
