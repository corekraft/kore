import type { Clock, Runner } from "../runtime/index.js";
import { CALL_LIMIT_MS, TIMED_OUT } from "./call-limit.js";

const REPO = "corekraft/kore";
const LIVE = ["queued", "in_progress"];
const POLL_MS = 10_000;
const WAIT_MS = 600_000;

export interface Run {
  databaseId: number;
  status: string;
  conclusion: string;
  url: string;
}

export interface RunsInput {
  runner: Runner;
  clock: Pick<Clock, "now" | "sleep">;
  stderr(text: string): void;
}

async function runsOf(
  runner: Runner,
  workflow: string,
): Promise<Run[] | string> {
  const run = await runner.run(
    "gh",
    [
      "run",
      "list",
      "--repo",
      REPO,
      "--workflow",
      workflow,
      "--limit",
      "5",
      "--json",
      "databaseId,status,conclusion,url",
    ],
    { timeoutMs: CALL_LIMIT_MS },
  );
  if (run.code === TIMED_OUT) {
    return `gh did not answer in 60 seconds, so the runs of ${workflow} are not known. Run \`gh auth status\`.`;
  }
  return run.code === 0
    ? (JSON.parse(run.stdout) as Run[])
    : `gh could not list the runs of ${workflow}: ${run.stderr.trim()}. Run \`gh auth status\`.`;
}

export async function listingsOf(
  runner: Runner,
  workflows: readonly string[],
): Promise<Record<string, Run[]> | string> {
  const listed: Record<string, Run[]> = {};
  for (const workflow of workflows) {
    const runs = await runsOf(runner, workflow);
    if (typeof runs === "string") {
      return `${runs} The post is tried again at its next turn.`;
    }
    listed[workflow] = runs;
  }
  return listed;
}

export function liveRunsOf(listed: Record<string, Run[]>): Run[] {
  return Object.values(listed)
    .flat()
    .filter((run) => LIVE.includes(run.status));
}

async function finishedRunOf(
  input: RunsInput,
  workflow: string,
  before: number | undefined,
): Promise<Run | string> {
  const deadline = input.clock.now().getTime() + WAIT_MS;
  let appeared = false;
  let unread: string | undefined;
  while (input.clock.now().getTime() < deadline) {
    await input.clock.sleep(POLL_MS);
    const runs = await runsOf(input.runner, workflow);
    if (typeof runs === "string") {
      unread = runs;
      continue;
    }
    unread = undefined;
    const [newest] = runs;
    if (newest !== undefined && newest.databaseId !== before) {
      appeared = true;
      if (newest.status === "completed") {
        return newest;
      }
    }
  }
  if (unread !== undefined) {
    return `${unread} The answer of the dispatched ${workflow} run was not read. Find the run with gh run list --workflow ${workflow}, then read its answer with gh run view <run-id> --log. The watch goes on.`;
  }
  return appeared
    ? `The ${workflow} run did not finish in 10 minutes. Read its status with gh run list --workflow ${workflow}. No post starts while it is queued or in progress.`
    : `No new run of ${workflow} appeared in 10 minutes. Read the runs with gh run list --workflow ${workflow}. The post is tried again at its next turn.`;
}

export async function answerOf(
  input: RunsInput,
  workflow: string,
  before: number | undefined,
): Promise<number | undefined> {
  const run = await finishedRunOf(input, workflow, before);
  if (typeof run === "string") {
    input.stderr(`${run}\n`);
    return undefined;
  }
  if (run.conclusion === "skipped") {
    input.stderr(
      `The run ${run.url} was skipped, so nothing was posted. The post job of ${workflow} runs only on main while the repository variable COCKPIT_PUBLISH is 'true'. Read it with \`gh variable get COCKPIT_PUBLISH --repo ${REPO}\`. When posts must run, set it to true, then start the watch again. The watch stops.\n`,
    );
    return 1;
  }
  return ingestAnswerOf(input, run);
}

async function ingestAnswerOf(
  input: RunsInput,
  run: Run,
): Promise<number | undefined> {
  const log = await input.runner.run(
    "gh",
    ["run", "view", String(run.databaseId), "--repo", REPO, "--log"],
    { timeoutMs: CALL_LIMIT_MS },
  );
  if (log.code === TIMED_OUT) {
    input.stderr(
      `gh did not answer in 60 seconds, so the log of the run ${run.url} is not read. Run \`gh auth status\`, then read the answer with \`gh run view ${run.databaseId} --log\`. The watch goes on.\n`,
    );
    return undefined;
  }
  if (log.code !== 0) {
    input.stderr(
      `gh could not read the log of the run ${run.url}: ${log.stderr.trim()}. Run \`gh auth status\`. The watch goes on.\n`,
    );
    return undefined;
  }
  const answer = /The ingest API answered with status (\d{3}|none)\./.exec(
    log.stdout,
  )?.[1];
  if (answer === undefined) {
    input.stderr(
      `The run ${run.url} has no ingest answer; its conclusion is ${run.conclusion}. Read the failed steps with gh run view ${run.databaseId} --log-failed. The watch goes on.\n`,
    );
    return undefined;
  }
  if (answer === "202") {
    if (run.conclusion !== "success") {
      input.stderr(
        `The ingest API answered 202 in ${run.url}, but the run ended with conclusion ${run.conclusion}. Read the failed steps with gh run view ${run.databaseId} --log-failed. The watch stops.\n`,
      );
      return 1;
    }
    return undefined;
  }
  input.stderr(
    `The ingest API answered with status ${answer} in ${run.url}. The watch stops. Read the run log with gh run view ${run.databaseId} --log, fix the cause, then start the watch again.\n`,
  );
  return 1;
}
