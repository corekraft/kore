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

export interface Unread {
  unread: string;
  command: string;
  id?: number | undefined;
}

export type Answer = number | Unread | undefined;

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

const listOf = (workflow: string) => `gh run list --workflow ${workflow}`;

function dispatchedRunOf(
  [newest, ...older]: Run[],
  before: number | undefined,
  id: number | undefined,
): Run | undefined {
  if (id !== undefined) {
    return [newest, ...older].find((run) => run?.databaseId === id);
  }
  return newest?.databaseId === before ? undefined : newest;
}

function unlisted(
  cause: string,
  workflow: string,
  id: number | undefined,
): Unread {
  return {
    unread: cause,
    command: id === undefined ? listOf(workflow) : `gh run view ${id} --log`,
    id,
  };
}

async function finishedRunOf(
  input: RunsInput,
  workflow: string,
  before: number | undefined,
): Promise<Run | Unread> {
  const deadline = input.clock.now().getTime() + WAIT_MS;
  let id: number | undefined;
  let failed: string | undefined;
  while (input.clock.now().getTime() < deadline) {
    await input.clock.sleep(POLL_MS);
    const runs = await runsOf(input.runner, workflow);
    if (typeof runs === "string") {
      failed = runs;
      continue;
    }
    failed = undefined;
    const run = dispatchedRunOf(runs, before, id);
    if (run?.status === "completed") {
      return run;
    }
    id = run?.databaseId ?? id;
  }
  if (failed !== undefined) {
    return unlisted(failed, workflow, id);
  }
  return id === undefined
    ? {
        unread: `No new run of ${workflow} appeared in 10 minutes.`,
        command: listOf(workflow),
      }
    : {
        unread: `The ${workflow} run did not finish in 10 minutes.`,
        command: `gh run view ${id}`,
        id,
      };
}

async function verdictOf(
  input: RunsInput,
  workflow: string,
  run: Run,
): Promise<Answer> {
  if (run.conclusion === "skipped") {
    input.stderr(
      `The run ${run.url} was skipped, so nothing was posted. The post job of ${workflow} runs only on main while the repository variable COCKPIT_PUBLISH is 'true'. Read it with \`gh variable get COCKPIT_PUBLISH --repo ${REPO}\`. When posts must run, set it to true, then start the watch again. The watch stops.\n`,
    );
    return 1;
  }
  return ingestAnswerOf(input, run);
}

export async function answerOf(
  input: RunsInput,
  workflow: string,
  before: number | undefined,
): Promise<Answer> {
  const run = await finishedRunOf(input, workflow, before);
  return "unread" in run ? run : verdictOf(input, workflow, run);
}

export async function rereadOf(
  input: RunsInput,
  workflow: string,
  before: number | undefined,
  id: number | undefined,
): Promise<Answer> {
  const runs = await runsOf(input.runner, workflow);
  if (typeof runs === "string") {
    return unlisted(runs, workflow, id);
  }
  const run = dispatchedRunOf(runs, before, id);
  if (run === undefined) {
    return {
      unread: `No new run of ${workflow} is listed.`,
      command: listOf(workflow),
      id,
    };
  }
  return run.status === "completed"
    ? verdictOf(input, workflow, run)
    : {
        unread: `The run ${run.url} has not finished.`,
        command: `gh run view ${run.databaseId}`,
        id: run.databaseId,
      };
}

async function ingestAnswerOf(input: RunsInput, run: Run): Promise<Answer> {
  const view = `gh run view ${run.databaseId}`;
  const unread = (cause: string, flag: string): Unread => ({
    unread: cause,
    command: `${view} ${flag}`,
    id: run.databaseId,
  });
  const log = await input.runner.run(
    "gh",
    ["run", "view", String(run.databaseId), "--repo", REPO, "--log"],
    { timeoutMs: CALL_LIMIT_MS },
  );
  if (log.code === TIMED_OUT) {
    return unread(
      `gh did not answer in 60 seconds, so the log of the run ${run.url} is not read. Run \`gh auth status\`.`,
      "--log",
    );
  }
  if (log.code !== 0) {
    return unread(
      `gh could not read the log of the run ${run.url}: ${log.stderr.trim()}. Run \`gh auth status\`.`,
      "--log",
    );
  }
  const answer = /The ingest API answered with status (\d{3}|none)\./.exec(
    log.stdout,
  )?.[1];
  if (answer === undefined) {
    return unread(
      `The run ${run.url} has no ingest answer; its conclusion is ${run.conclusion}.`,
      "--log-failed",
    );
  }
  if (answer === "202") {
    if (run.conclusion !== "success") {
      input.stderr(
        `The ingest API answered 202 in ${run.url}, but the run ended with conclusion ${run.conclusion}. Read the failed steps with ${view} --log-failed. The watch stops.\n`,
      );
      return 1;
    }
    return undefined;
  }
  input.stderr(
    `The ingest API answered with status ${answer} in ${run.url}. The watch stops. Read the run log with ${view} --log, fix the cause, then start the watch again.\n`,
  );
  return 1;
}
