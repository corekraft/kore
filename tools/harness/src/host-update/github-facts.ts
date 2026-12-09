import type { Runner } from "../runtime/index.js";
import type { PullRequestFact } from "./accept-rule.js";
import { MAIN_BRANCH } from "./allowlist.js";
import { HostUpdateReadError } from "./read-error.js";

const PAGE_SIZE = 100;

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const text = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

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

export async function readRepositoryName(
  runner: Runner,
  root: string,
): Promise<string> {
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

export async function readPullRequests(
  runner: Runner,
  root: string,
  repo: string,
  sha: string,
): Promise<{ pullRequests: PullRequestFact[]; unread: string[] }> {
  const unread: string[] = [];
  const unreadable = `gh returned an unreadable answer for the pull requests of commit ${sha}`;
  const value = await ghJson(
    runner,
    root,
    [
      "api",
      "--method",
      "GET",
      `repos/${repo}/commits/${sha}/pulls?per_page=${PAGE_SIZE}`,
    ],
    `could not read the pull requests of commit ${sha}`,
    unreadable,
  );
  if (!Array.isArray(value)) {
    throw new HostUpdateReadError(`${unreadable}; rerun the command.`);
  }
  if (value.length >= PAGE_SIZE) {
    unread.push(`the pull request list may be cut off at ${PAGE_SIZE} entries`);
  }
  const facts: PullRequestFact[] = [];
  for (const item of value) {
    const pull = record(item);
    if (pull === undefined) {
      unread.push("GitHub listed an unreadable pull request");
      continue;
    }
    const base = text(record(pull["base"])?.["ref"]) ?? "";
    const mergeCommitSha = text(pull["merge_commit_sha"]) ?? "";
    const mergedBy =
      base === MAIN_BRANCH && mergeCommitSha === sha
        ? await mergerOf(runner, root, repo, pull["number"])
        : undefined;
    facts.push({ base, mergeCommitSha, mergedBy });
  }
  return { pullRequests: facts, unread };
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

export async function readChecks(
  runner: Runner,
  root: string,
  repo: string,
  sha: string,
): Promise<{ checks: Record<string, string>; unread: string[] }> {
  const unread: string[] = [];
  const value = await ghJson(
    runner,
    root,
    [
      "api",
      "--method",
      "GET",
      `repos/${repo}/commits/${sha}/check-runs?filter=latest&per_page=${PAGE_SIZE}`,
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
  const total = record(value)?.["total_count"];
  if (total !== runs.length) {
    const counted = typeof total === "number" ? total : "an unknown number of";
    unread.push(
      `GitHub lists ${runs.length} of ${counted} check runs, so a failed run may be unlisted`,
    );
  }
  const checks = new Map<string, string>();
  for (const item of runs) {
    const run = record(item);
    const name = text(run?.["name"]);
    if (name === undefined) {
      unread.push("GitHub listed a check run with no name");
    } else if (!checks.has(name) || checks.get(name) === "success") {
      checks.set(name, text(run?.["conclusion"]) ?? "pending");
    }
  }
  return { checks: Object.fromEntries(checks), unread };
}
