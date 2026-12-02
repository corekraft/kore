import { FULL_JOB, FULL_WORKFLOW } from "../judge/index.js";
import type { WriteResult } from "../queue/index.js";
import type { CommandContext } from "../runtime/index.js";
import { QueueError } from "./queue-error.js";
import { gh, listRows } from "./queue-gh.js";

export const FULL_POLL_MS = 30_000;
export const FULL_POLLS = 120;

export interface FullScope {
  readonly context: CommandContext;
  readonly root: string;
  readonly repo: string;
}

interface RunRow {
  readonly id: number;
  readonly headSha: string;
  readonly url: string;
}

interface Job {
  readonly name: string;
  readonly conclusion: string | null;
}

interface RunView {
  readonly status: string;
  readonly headSha: string;
  readonly url: string;
  readonly jobs: readonly Job[];
}

const minutes = (polls: number) => (polls * FULL_POLL_MS) / 60_000;

const short = (sha: string) => sha.slice(0, 7);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const recordOf = (value: unknown): Record<string, unknown> =>
  isRecord(value) ? value : {};

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : "";

function parsed(text: string, what: string): unknown {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    throw new QueueError(`gh returned unreadable ${what}; rerun the command.`);
  }
}

async function runsOf(
  { context, root, repo }: FullScope,
  branch: string,
): Promise<RunRow[]> {
  const rows = await listRows(
    context,
    repo,
    root,
    [
      "run",
      "list",
      "--workflow",
      FULL_WORKFLOW,
      "--branch",
      branch,
      "--event",
      "workflow_dispatch",
      "--json",
      "databaseId,headSha,url",
    ],
    "run list",
  );
  return rows.flatMap((row) =>
    typeof row["databaseId"] === "number" && typeof row["headSha"] === "string"
      ? [
          {
            id: row["databaseId"],
            headSha: row["headSha"],
            url: textOf(row["url"]),
          },
        ]
      : [],
  );
}

function jobsOf(value: unknown): Job[] {
  return Array.isArray(value)
    ? value.filter(isRecord).map((job) => ({
        name: textOf(job["name"]),
        conclusion:
          typeof job["conclusion"] === "string" ? job["conclusion"] : null,
      }))
    : [];
}

async function viewOf(
  { context, root, repo }: FullScope,
  id: number,
): Promise<RunView> {
  const value = recordOf(
    parsed(
      await gh(
        context,
        [
          "run",
          "view",
          String(id),
          "--repo",
          repo,
          "--json",
          "status,headSha,url,jobs",
        ],
        root,
      ),
      "run view",
    ),
  );
  return {
    status: textOf(value["status"]),
    headSha: textOf(value["headSha"]),
    url: textOf(value["url"]),
    jobs: jobsOf(value["jobs"]),
  };
}

async function dispatch(
  { context, root, repo }: FullScope,
  branch: string,
): Promise<void> {
  await gh(
    context,
    ["workflow", "run", FULL_WORKFLOW, "--repo", repo, "--ref", branch],
    root,
  );
}

async function findNewRun(
  scope: FullScope,
  branch: string,
  before: ReadonlySet<number>,
  head: string,
  pr: number,
): Promise<RunRow> {
  for (let poll = 0; poll < FULL_POLLS; poll += 1) {
    const fresh = (await runsOf(scope, branch)).filter(
      (run) => !before.has(run.id),
    );
    const own = fresh.find((run) => run.headSha === head);
    if (own !== undefined) {
      return own;
    }
    const other = fresh[0];
    if (other !== undefined) {
      throw new QueueError(
        `the full run ${other.url} for PR #${pr} is for another head (${short(other.headSha)}, not ${short(head)}): the branch moved during the dispatch. Rerun \`harness queue merge\` to plan it again.`,
      );
    }
    await scope.context.deps.clock.sleep(FULL_POLL_MS);
  }
  throw new QueueError(
    `no full run appeared for PR #${pr} at ${short(head)} within ${minutes(FULL_POLLS)} minutes: check that ${FULL_WORKFLOW} dispatches from ${branch}, then rerun \`harness queue merge\`.`,
  );
}

async function settledView(
  scope: FullScope,
  id: number,
  pr: number,
): Promise<RunView> {
  let view = await viewOf(scope, id);
  for (let poll = 0; poll < FULL_POLLS; poll += 1) {
    if (view.status === "completed") {
      return view;
    }
    await scope.context.deps.clock.sleep(FULL_POLL_MS);
    view = await viewOf(scope, id);
  }
  if (view.status === "completed") {
    return view;
  }
  throw new QueueError(
    `the full run ${view.url} for PR #${pr} is still running after ${minutes(FULL_POLLS)} minutes: wait for it, then rerun \`harness queue merge\`.`,
  );
}

function greenOn(view: RunView, head: string): boolean {
  return (
    view.status === "completed" &&
    view.headSha === head &&
    view.jobs.some(
      (job) => job.name === FULL_JOB && job.conclusion === "success",
    )
  );
}

async function reusableRun(
  scope: FullScope,
  runs: readonly RunRow[],
  head: string,
): Promise<RunRow | undefined> {
  for (const run of runs) {
    if (run.headSha === head) {
      const view = await viewOf(scope, run.id);
      if (view.status !== "completed" || greenOn(view, head)) {
        return run;
      }
    }
  }
  return undefined;
}

function verdictOf(view: RunView, pr: number, head: string): WriteResult {
  if (view.headSha !== head) {
    throw new QueueError(
      `the full run ${view.url} for PR #${pr} is for another head (${short(view.headSha)}, not ${short(head)}): nothing lands from it. Rerun \`harness queue merge\` to plan it again.`,
    );
  }
  const job = view.jobs.find((candidate) => candidate.name === FULL_JOB);
  if (job === undefined) {
    throw new QueueError(
      `the full run ${view.url} for PR #${pr} has no ${FULL_JOB} job, so the full suites did not run on ${short(head)}: check the dispatch gate in ${FULL_WORKFLOW}, then rerun \`harness queue merge\`.`,
    );
  }
  if (job.conclusion !== "success") {
    throw new QueueError(
      `the full suites failed on PR #${pr} at ${short(head)}: the ${FULL_JOB} job concluded ${job.conclusion ?? "without a conclusion"}. See ${view.url}, fix it, push, then rerun \`harness queue merge\`.`,
    );
  }
  return { ok: true };
}

async function branchAt(
  scope: FullScope,
  pr: number,
  head: string,
): Promise<string> {
  const pull = recordOf(
    parsed(
      await gh(
        scope.context,
        [
          "pr",
          "view",
          String(pr),
          "--repo",
          scope.repo,
          "--json",
          "headRefName,headRefOid",
        ],
        scope.root,
      ),
      `PR #${pr}`,
    ),
  );
  const branch = textOf(pull["headRefName"]);
  const current = textOf(pull["headRefOid"]);
  if (branch === "" || current === "") {
    throw new QueueError(
      `gh returned no branch or head for PR #${pr}; rerun the command.`,
    );
  }
  if (current !== head) {
    throw new QueueError(
      `PR #${pr} moved from ${short(head)} to ${short(current)} since the queue planned it, so no full run would test the planned head. Rerun \`harness queue merge\` to plan it again.`,
    );
  }
  return branch;
}

async function dispatchAndWait(
  scope: FullScope,
  pr: number,
  head: string,
): Promise<WriteResult> {
  const branch = await branchAt(scope, pr, head);
  const existing = await runsOf(scope, branch);
  const reused = await reusableRun(scope, existing, head);
  if (reused !== undefined) {
    return verdictOf(await settledView(scope, reused.id, pr), pr, head);
  }
  const before = new Set(existing.map((run) => run.id));
  await dispatch(scope, branch);
  const run = await findNewRun(scope, branch, before, head, pr);
  return verdictOf(await settledView(scope, run.id, pr), pr, head);
}

export async function runFullSuites(
  scope: FullScope,
  pr: number,
  head: string,
): Promise<WriteResult> {
  try {
    return await dispatchAndWait(scope, pr, head);
  } catch (error) {
    if (error instanceof QueueError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}

export async function dispatchFull(
  scope: FullScope,
  pr: number,
  head: string,
): Promise<WriteResult> {
  try {
    await dispatch(scope, await branchAt(scope, pr, head));
    return { ok: true };
  } catch (error) {
    if (error instanceof QueueError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
}
