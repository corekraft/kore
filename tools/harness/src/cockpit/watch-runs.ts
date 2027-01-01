import type { Clock, Runner } from "../runtime/index.js";
import { CALL_LIMIT_MS, TIMED_OUT } from "./call-limit.js";
import { LANE } from "./lane-record.js";

const REPO = "corekraft/kore";
const POLL_MS = 10_000;
const WAIT_MS = 600_000;
const COMMANDS: Record<string, string> = {
  "cockpit-factory-post.yml": "factory-publish",
  "cockpit-lane-post.yml": "lane-publish",
};
const RUN_NAMES: Record<string, string> = {
  "cockpit-lane-post.yml": `cockpit-lane-post ${LANE}`,
};

export interface Run {
  databaseId: number;
  status: string;
  conclusion: string;
  url: string;
  displayTitle: string;
  createdAt?: string;
}

export interface Unread {
  unread: string;
  command: string;
  retry?: string | undefined;
}

export type Answer = number | Unread | undefined;

export interface RunsInput {
  runner: Runner;
  clock: Pick<Clock, "now" | "sleep">;
  stderr(text: string): void;
  mode?: "watch" | "post";
}

const finished = (run: Run) => run.status === "completed";

function otherLaneOf(workflow: string, title = ""): string | undefined {
  const own = RUN_NAMES[workflow];
  const bare = `${workflow.replace(".yml", "")} `;
  return own !== undefined && title !== own && title.startsWith(bare)
    ? title.slice(bare.length)
    : undefined;
}

export function handPostOf(
  workflow: string,
  title?: string,
  runId?: number,
): string {
  const lane = otherLaneOf(workflow, title);
  if (lane !== undefined) {
    return `have the lane \`${lane}\` post again`;
  }
  const accept = runId === undefined ? "" : ` --accept-run ${runId}`;
  return `post once by hand with \`harness cockpit ${COMMANDS[workflow]}${accept}\``;
}

export function unreadRunsOf(runs: Run[], after: number | undefined): Run[] {
  if (after !== undefined) {
    return runs.filter((run) => run.databaseId > after);
  }
  return runs.filter(({ displayTitle }, at) => {
    const title = displayTitle ?? "";
    return (
      runs.findIndex((each) => (each.displayTitle ?? "") === title) === at &&
      (at === 0 || title.includes(" "))
    );
  });
}

export async function runsOf(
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
      "50",
      "--json",
      "databaseId,status,conclusion,url,displayTitle,createdAt",
    ],
    { timeoutMs: CALL_LIMIT_MS },
  );
  if (run.code === TIMED_OUT) {
    return `gh did not answer in 60 seconds, so the runs of ${workflow} are not known. Run \`gh auth status\`.`;
  }
  if (run.code !== 0) {
    return `gh could not list the runs of ${workflow}: ${run.stderr.trim()}. Run \`gh auth status\`.`;
  }
  try {
    const parsed = JSON.parse(run.stdout) as unknown;
    return Array.isArray(parsed)
      ? (parsed as Run[])
      : `gh printed no list of runs for ${workflow}. Run \`gh run list --workflow ${workflow} --json status\` to see what it prints.`;
  } catch {
    return `gh printed no JSON for the runs of ${workflow}. Run \`gh run list --workflow ${workflow} --json status\` to see what it prints.`;
  }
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
    .filter((run) => !finished(run));
}

const listOf = (workflow: string) => `gh run list --workflow ${workflow}`;

function ownRunsOf(
  runs: Run[],
  workflow: string,
  before: number | undefined,
): Run[] {
  const name = RUN_NAMES[workflow];
  return runs.filter(
    (run) =>
      run.databaseId > (before ?? 0) &&
      (name === undefined ||
        run.displayTitle === undefined ||
        run.displayTitle === name),
  );
}

function nameOf(workflow: string): string {
  const name = RUN_NAMES[workflow];
  return name === undefined ? workflow : `${workflow} named \`${name}\``;
}

function unlisted(cause: string, workflow: string): Unread {
  return { unread: cause, command: listOf(workflow) };
}

async function finishedRunsOf(
  input: RunsInput,
  workflow: string,
  before: number | undefined,
): Promise<Run[] | Unread> {
  const deadline = input.clock.now().getTime() + WAIT_MS;
  let own: Run[] = [];
  let failed: string | undefined;
  while (input.clock.now().getTime() < deadline) {
    await input.clock.sleep(POLL_MS);
    const runs = await runsOf(input.runner, workflow);
    if (typeof runs === "string") {
      failed = runs;
      continue;
    }
    failed = undefined;
    own = ownRunsOf(runs, workflow, before);
    if (own.length > 0 && own.every(finished)) {
      return own;
    }
  }
  if (failed !== undefined) {
    return unlisted(failed, workflow);
  }
  const waiting = own.find((run) => !finished(run));
  return waiting === undefined
    ? unlisted(
        `No new run of ${nameOf(workflow)} appeared in 10 minutes.`,
        workflow,
      )
    : {
        unread: `The ${workflow} run did not finish in 10 minutes.`,
        command: `gh run view ${waiting.databaseId}`,
      };
}

function stoppedLine(input: RunsInput): string {
  return input.mode === "post" ? "The post stops." : "The watch stops.";
}

function afterStop(
  input: RunsInput,
  workflow: string,
  title: string | undefined,
  runId: number,
): string {
  return input.mode === "post"
    ? `Fix the cause, then run the command again with \`--accept-run ${runId}\` to dispatch once. A start reads the newest run of each lane and of the factory, and stops while that run did not answer 202.`
    : `Then ${handPostOf(workflow, title, runId)} and start the watch again: a start reads the newest run of each lane and of the factory, and stops while that run did not answer 202.`;
}

async function verdictOf(
  input: RunsInput,
  workflow: string,
  run: Run,
): Promise<Answer> {
  if (run.conclusion === "skipped") {
    input.stderr(
      input.mode === "post"
        ? `The run ${run.url} was skipped, so nothing was posted. The post job of ${workflow} runs only on main while the repository variable COCKPIT_PUBLISH is 'true'. Ask owner-main; do not set it yourself. When the variable is 'true' again, run the command again with \`--accept-run ${run.databaseId}\` to dispatch once. The post stops.\n`
        : `The run ${run.url} was skipped, so nothing was posted. The post job of ${workflow} runs only on main while the repository variable COCKPIT_PUBLISH is 'true'. Read it with \`gh variable get COCKPIT_PUBLISH --repo ${REPO}\`. Ask owner-main; do not set it yourself. When the variable is 'true' again, ${handPostOf(workflow, run.displayTitle, run.databaseId)}, then start the watch again. The watch stops.\n`,
    );
    return 1;
  }
  return ingestAnswerOf(input, workflow, run);
}

export async function verdictsOf(
  input: RunsInput,
  workflow: string,
  runs: Run[],
): Promise<Answer> {
  let unread: Answer;
  for (const run of runs) {
    const answer = await verdictOf(input, workflow, run);
    if (typeof answer === "number") {
      return answer;
    }
    unread ??= answer;
  }
  return unread;
}

export async function answerOf(
  input: RunsInput,
  workflow: string,
  before: number | undefined,
): Promise<Answer> {
  const runs = await finishedRunsOf(input, workflow, before);
  return Array.isArray(runs) ? verdictsOf(input, workflow, runs) : runs;
}

export async function rereadOf(
  input: RunsInput,
  workflow: string,
  before: number | undefined,
): Promise<Answer> {
  const runs = await runsOf(input.runner, workflow);
  if (typeof runs === "string") {
    return unlisted(runs, workflow);
  }
  const own = ownRunsOf(runs, workflow, before);
  if (own.length === 0) {
    return unlisted(`No new run of ${nameOf(workflow)} is listed.`, workflow);
  }
  const waiting = own.find((run) => !finished(run));
  return waiting === undefined
    ? verdictsOf(input, workflow, own)
    : {
        unread: `The run ${waiting.url} has not finished.`,
        command: `gh run view ${waiting.databaseId}`,
      };
}

async function ingestAnswerOf(
  input: RunsInput,
  workflow: string,
  run: Run,
): Promise<Answer> {
  const view = `gh run view ${run.databaseId}`;
  const retry = handPostOf(workflow, run.displayTitle, run.databaseId);
  const unread = (cause: string, flag: string): Unread => ({
    unread: cause,
    command: `${view} ${flag}`,
    retry,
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
        `The ingest API answered 202 in ${run.url}, but the run ended with conclusion ${run.conclusion}. Read the failed steps with ${view} --log-failed. ${input.mode === "post" ? `After the fix, run the command again with \`--accept-run ${run.databaseId}\` to dispatch once. The post stops.` : `After the fix, ${handPostOf(workflow, run.displayTitle, run.databaseId)}, then start the watch again. The watch stops.`}\n`,
      );
      return 1;
    }
    return undefined;
  }
  input.stderr(
    `The ingest API answered with status ${answer} in ${run.url}. ${stoppedLine(input)} Read the run log with ${view} --log and fix the cause. ${afterStop(input, workflow, run.displayTitle, run.databaseId)}\n`,
  );
  return 1;
}
