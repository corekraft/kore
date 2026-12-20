import type { FileSystem, Runner } from "../runtime/index.js";
import { ghJson, repositoryGraphql } from "../ledger/index.js";
import {
  byJob,
  field,
  groupsOf,
  instant,
  jobLabel,
  MINUTE_MS,
  pullOf,
  records,
  rowsOf,
  stamp,
  text,
  withoutCancel,
  type Changed,
  type Got,
  type Raw,
  type Row,
  type Total,
} from "./run-measure-support.js";

const WINDOW_MS = 24 * 60 * MINUTE_MS;
const REPO = /^[\w.-]+\/[\w.-]+$/;
const CORE_RESERVE = 1500;
const PULL_PAGE = 50;
const MAX_PULL_PAGES = 20;

export interface RunMeasureDeps {
  runner: Runner;
  files: Pick<FileSystem, "readdir" | "readFile">;
}

export interface RunMeasureInput {
  repo: string;
  root: string;
  now: Date;
}

export interface RunMeasure {
  window: { since: string; until: string };
  ghCalls: number;
  pullRequestRuns: number;
  pullRequests: (Total & { pull: number })[];
  workflows: (Total & { workflow: string })[];
  jobs: (Total & { workflow: string; job: string })[];
  docsOnly: (Total & { workflow: string; job: string })[];
  withoutCancel: string[];
}

interface Listed {
  runs: { run: Raw; pull: number }[];
  pulls: Map<number, Changed>;
  missing: string[];
}

function counted(runner: Runner): { runner: Runner; calls: () => number } {
  let calls = 0;
  return {
    runner: {
      run: (command, args, options) => {
        if (command === "gh") {
          calls += 1;
        }
        return runner.run(command, args, options);
      },
    },
    calls: () => calls,
  };
}

async function read(
  runner: Runner,
  what: string,
  args: string[],
): Promise<Got<unknown>> {
  const value = await ghJson(runner, what, args);
  return typeof value === "string"
    ? { ok: false, message: value }
    : { ok: true, value };
}

async function coreRemaining(runner: Runner): Promise<Got<number>> {
  const got = await read(runner, "api rate_limit", ["api", "rate_limit"]);
  if (!got.ok) {
    return got;
  }
  const core = field(field(got.value, "resources"), "core");
  const remaining = field(core, "remaining");
  return typeof remaining === "number"
    ? { ok: true, value: remaining }
    : {
        ok: false,
        message:
          "gh api rate_limit did not print the core requests left; the gh version may have changed its output.",
      };
}

async function listRuns(
  runner: Runner,
  repo: string,
  since: string,
): Promise<Got<Raw[]>> {
  const query = new URLSearchParams({
    event: "pull_request",
    status: "completed",
    created: `>=${since}`,
    per_page: "100",
  });
  const got = await read(runner, "api actions runs", [
    "api",
    `repos/${repo}/actions/runs?${query}`,
    "--paginate",
    "--slurp",
  ]);
  if (!got.ok) {
    return got;
  }
  const pages = records(got.value);
  const listed = pages.flatMap((page) => records(page["workflow_runs"]));
  const total = Number(field(pages[0], "total_count"));
  if (Number.isFinite(total) && listed.length < total) {
    return {
      ok: false,
      message: `gh api actions runs reports ${total} runs in this window but its pages hold ${listed.length}, so some may be missing. Rerun the measure once the listing settles.`,
    };
  }
  return { ok: true, value: listed };
}

function pullsSelection(cursor: string | undefined): string {
  const after = cursor === undefined ? "null" : JSON.stringify(cursor);
  return `pullRequests(first: ${PULL_PAGE}, after: ${after}, orderBy: {field: UPDATED_AT, direction: DESC}) { pageInfo { hasNextPage endCursor } nodes { number updatedAt files(first: 100) { totalCount nodes { path } } } }`;
}

async function listPulls(
  runner: Runner,
  repo: string,
  since: string,
): Promise<Got<Map<number, Changed>>> {
  const pulls = new Map<number, Changed>();
  let cursor: string | undefined;
  for (let page = 1; page <= MAX_PULL_PAGES; page++) {
    const got = await repositoryGraphql(
      runner,
      "api graphql pulls",
      repo,
      pullsSelection(cursor),
    );
    if (typeof got === "string") {
      return { ok: false, message: got };
    }
    const connection = field(got, "pullRequests");
    const nodes = records(field(connection, "nodes"));
    for (const node of nodes) {
      const files = field(node, "files");
      const listed = records(field(files, "nodes"));
      pulls.set(Number(node["number"]), {
        paths: listed.map((file) => text(file["path"])),
        complete: Number(field(files, "totalCount")) === listed.length,
      });
    }
    const info = field(connection, "pageInfo");
    const oldest = instant(field(nodes.at(-1), "updatedAt"));
    if (field(info, "hasNextPage") !== true || oldest < Date.parse(since)) {
      return { ok: true, value: pulls };
    }
    cursor = text(field(info, "endCursor"));
  }
  return {
    ok: false,
    message: `The pull requests updated since ${since} run past ${MAX_PULL_PAGES * PULL_PAGE} of them, the most this read reads (MAX_PULL_PAGES in run-measure.ts). Raise MAX_PULL_PAGES in run-measure.ts, then rerun the measure.`,
  };
}

async function listJobs(
  runner: Runner,
  repo: string,
  id: number,
): Promise<Got<Raw[]>> {
  const got = await read(runner, `api run ${id} jobs`, [
    "api",
    `repos/${repo}/actions/runs/${id}/jobs?per_page=100`,
    "--paginate",
    "--slurp",
  ]);
  if (!got.ok) {
    return got;
  }
  return {
    ok: true,
    value: records(got.value).flatMap((page) => records(page["jobs"])),
  };
}

async function listAll(
  deps: RunMeasureDeps,
  input: RunMeasureInput,
  since: string,
): Promise<Got<Listed>> {
  const remaining = await coreRemaining(deps.runner);
  if (!remaining.ok) {
    return remaining;
  }
  const listed = await listRuns(deps.runner, input.repo, since);
  if (!listed.ok) {
    return listed;
  }
  const runs = listed.value.flatMap((run) => {
    const pull = pullOf(run);
    return pull === undefined ? [] : [{ run, pull }];
  });
  if (remaining.value - runs.length < CORE_RESERVE) {
    return {
      ok: false,
      message: `This read makes one call for each of the ${runs.length} pull request runs, but GitHub has ${remaining.value} core requests left, and that would leave fewer than the ${CORE_RESERVE} kept for the other sessions on this login. Rerun after the limit resets (gh api rate_limit shows the reset time).`,
    };
  }
  const pulls = await listPulls(deps.runner, input.repo, since);
  if (!pulls.ok) {
    return pulls;
  }
  const missing = await withoutCancel(deps.files, input.root);
  if (!missing.ok) {
    return missing;
  }
  return {
    ok: true,
    value: { runs, pulls: pulls.value, missing: missing.value },
  };
}

async function jobRows(
  runner: Runner,
  repo: string,
  listed: Listed,
): Promise<Got<Row[]>> {
  const rows: Row[] = [];
  for (const { run, pull } of listed.runs) {
    const jobs = await listJobs(runner, repo, Number(run["id"]));
    if (!jobs.ok) {
      return jobs;
    }
    rows.push(...rowsOf(run, pull, jobs.value, listed.pulls));
  }
  return { ok: true, value: rows };
}

function reportOf(
  rows: Row[],
  listed: Listed,
  window: { since: string; until: string },
  ghCalls: number,
): RunMeasure {
  return {
    window,
    ghCalls,
    pullRequestRuns: listed.runs.length,
    pullRequests: groupsOf(rows, (row) => ({ pull: row.pull })).sort(
      (a, b) => a.pull - b.pull,
    ),
    workflows: groupsOf(rows, (row) => ({ workflow: row.workflow })).sort(
      (a, b) => a.workflow.localeCompare(b.workflow),
    ),
    jobs: groupsOf(rows, jobLabel).sort(byJob),
    docsOnly: groupsOf(
      rows.filter((row) => row.docs),
      jobLabel,
    ).sort(byJob),
    withoutCancel: listed.missing,
  };
}

export async function measureRuns(
  deps: RunMeasureDeps,
  input: RunMeasureInput,
): Promise<RunMeasure | string> {
  if (!REPO.test(input.repo)) {
    return `No repository named "${input.repo}". Pass owner/name, for example corekraft/kore.`;
  }
  const gh = counted(deps.runner);
  const since = stamp(new Date(input.now.getTime() - WINDOW_MS));
  const listed = await listAll({ ...deps, runner: gh.runner }, input, since);
  if (!listed.ok) {
    return listed.message;
  }
  const rows = await jobRows(gh.runner, input.repo, listed.value);
  if (!rows.ok) {
    return rows.message;
  }
  return reportOf(
    rows.value,
    listed.value,
    { since, until: stamp(input.now) },
    gh.calls(),
  );
}
