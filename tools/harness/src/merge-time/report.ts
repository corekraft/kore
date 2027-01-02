import type { Runner } from "../runtime/index.js";

const QUERY = `query($owner: String!, $name: String!, $first: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: MERGED, first: $first, orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes {
        number
        mergedAt
        commits(last: 1) {
          nodes {
            commit {
              statusCheckRollup {
                contexts(first: 100) {
                  totalCount
                  nodes {
                    __typename
                    ... on CheckRun { startedAt }
                    ... on StatusContext { createdAt }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}`;

const SLOWEST_SHARE_PERCENT = 90;

export class ReadError extends Error {}

export interface PushedMerge {
  number: number;
  pushedAt: string;
  mergedAt: string;
}

export interface MergeTimeRead {
  merges: PushedMerge[];
  skipped: number;
}

export interface MergeTimeReport {
  counted: number;
  skipped: number;
  middleMs: number | null;
  slowestMs: number | null;
}

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function field(value: unknown, key: string): unknown {
  return isRow(value) ? value[key] : undefined;
}

function rowsOf(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter(isRow) : [];
}

function pullsOf(stdout: string): Row[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout) as unknown;
  } catch {
    throw new ReadError(
      "gh could not read the merged pull requests: it printed no JSON. Check `gh auth status`, then rerun `harness merge-time report`.",
    );
  }
  const pulls = field(
    field(field(parsed, "data"), "repository"),
    "pullRequests",
  );
  if (!Array.isArray(field(pulls, "nodes"))) {
    throw new ReadError(
      "gh could not read the merged pull requests: its answer holds no pullRequests list. Check `gh auth status`, then rerun `harness merge-time report`.",
    );
  }
  return rowsOf(field(pulls, "nodes"));
}

function rollupOf(pull: Row): unknown {
  const last = rowsOf(field(field(pull, "commits"), "nodes")).at(-1);
  return field(field(last, "commit"), "statusCheckRollup");
}

function pushedAtOf(rollup: unknown): string | undefined {
  const contexts = field(rollup, "contexts");
  const nodes = rowsOf(field(contexts, "nodes"));
  const total = Number(field(contexts, "totalCount"));
  if (!(total <= nodes.length)) {
    return undefined;
  }
  const starts = nodes
    .map((node) => field(node, "startedAt") ?? field(node, "createdAt"))
    .filter((time): time is string => typeof time === "string");
  if (starts.length === 0) {
    return undefined;
  }
  return starts.reduce((earliest, time) =>
    Date.parse(time) < Date.parse(earliest) ? time : earliest,
  );
}

export async function readMergeTimes(
  runner: Runner,
  root: string,
  repo: string,
  limit: number,
): Promise<MergeTimeRead> {
  const [owner = "", name = ""] = repo.split("/");
  const done = await runner.run(
    "gh",
    [
      "api",
      "graphql",
      "-f",
      `query=${QUERY}`,
      "-f",
      `owner=${owner}`,
      "-f",
      `name=${name}`,
      "-F",
      `first=${limit}`,
    ],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new ReadError(
      `gh could not read the merged pull requests: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun \`harness merge-time report\`.`,
    );
  }
  const merges: PushedMerge[] = [];
  let skipped = 0;
  for (const pull of pullsOf(done.stdout)) {
    const pushedAt = pushedAtOf(rollupOf(pull));
    const mergedAt = field(pull, "mergedAt");
    if (pushedAt === undefined || typeof mergedAt !== "string") {
      skipped += 1;
    } else {
      merges.push({ number: Number(pull["number"]), pushedAt, mergedAt });
    }
  }
  return { merges, skipped };
}

function middleOf(sorted: readonly number[]): number | null {
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid];
  if (upper === undefined) {
    return null;
  }
  if (sorted.length % 2 === 1) {
    return upper;
  }
  return ((sorted[mid - 1] ?? upper) + upper) / 2;
}

function slowestOf(sorted: readonly number[]): number | null {
  const rank = Math.ceil((SLOWEST_SHARE_PERCENT * sorted.length) / 100);
  return sorted[rank - 1] ?? null;
}

export function durationMs(merge: PushedMerge): number {
  return Date.parse(merge.mergedAt) - Date.parse(merge.pushedAt);
}

export function mergeTimeReport(
  merges: readonly PushedMerge[],
  skipped: number,
): MergeTimeReport {
  const sorted = merges.map(durationMs).sort((a, b) => a - b);
  return {
    counted: sorted.length,
    skipped,
    middleMs: middleOf(sorted),
    slowestMs: slowestOf(sorted),
  };
}
