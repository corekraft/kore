import type { Runner } from "../runtime/index.js";
import type { CheckRunFact, PullRequestFact } from "./accept-rule.js";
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

export type PathGetter = (path: string, what: string) => Promise<unknown>;

export function ghPathGetter(runner: Runner, root: string): PathGetter {
  return (path, what) =>
    ghJson(
      runner,
      root,
      ["api", "--method", "GET", path],
      `could not read ${what}`,
      `gh returned an unreadable answer for ${what}`,
    );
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

interface Listing {
  path: string;
  key: "check_runs" | "workflow_runs";
  what: string;
}

async function readListing(
  runner: Runner,
  root: string,
  sha: string,
  { path, key, what }: Listing,
): Promise<{ items: unknown[]; unread: string[] }> {
  const unreadable = `gh returned an unreadable answer for the ${what} of commit ${sha}`;
  const value = await ghJson(
    runner,
    root,
    ["api", "--method", "GET", path],
    `could not read the ${what} of commit ${sha}`,
    unreadable,
  );
  const items = record(value)?.[key];
  if (!Array.isArray(items)) {
    throw new HostUpdateReadError(`${unreadable}; rerun the command.`);
  }
  const total = record(value)?.["total_count"];
  if (total === items.length) {
    return { items, unread: [] };
  }
  const counted = typeof total === "number" ? total : "an unknown number of";
  return {
    items,
    unread: [
      `GitHub lists ${items.length} of ${counted} ${what}, so a failed run may be unlisted`,
    ],
  };
}

function workflowsBySuite(
  items: unknown[],
  sha: string,
): Map<number, Record<string, unknown>> {
  const suites = new Map<number, Record<string, unknown>>();
  for (const item of items) {
    const flow = record(item);
    const suite = flow?.["check_suite_id"];
    if (
      flow !== undefined &&
      typeof suite === "number" &&
      flow["head_sha"] === sha
    ) {
      suites.set(suite, flow);
    }
  }
  return suites;
}

export async function readCheckRuns(
  runner: Runner,
  root: string,
  repo: string,
  sha: string,
): Promise<{ runs: CheckRunFact[]; unread: string[] }> {
  const checks = await readListing(runner, root, sha, {
    path: `repos/${repo}/commits/${sha}/check-runs?filter=all&per_page=${PAGE_SIZE}`,
    key: "check_runs",
    what: "check runs",
  });
  const flows = await readListing(runner, root, sha, {
    path: `repos/${repo}/actions/runs?head_sha=${sha}&per_page=${PAGE_SIZE}`,
    key: "workflow_runs",
    what: "workflow runs",
  });
  const suites = workflowsBySuite(flows.items, sha);
  const unread = [...checks.unread, ...flows.unread];
  const runs: CheckRunFact[] = [];
  for (const item of checks.items) {
    const run = record(item);
    const job = text(run?.["name"]);
    if (run === undefined || job === undefined) {
      unread.push("GitHub listed a check run with no name");
      continue;
    }
    const suite = record(run["check_suite"])?.["id"];
    const flow = typeof suite === "number" ? suites.get(suite) : undefined;
    runs.push({
      job,
      conclusion: text(run["conclusion"]) ?? "pending",
      app: text(record(run["app"])?.["slug"]),
      sha: text(run["head_sha"]),
      workflow: text(flow?.["path"]),
      event: text(flow?.["event"]),
      branch: text(flow?.["head_branch"]),
    });
  }
  return { runs, unread };
}
