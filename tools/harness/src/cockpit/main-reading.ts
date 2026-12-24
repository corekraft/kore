import { readMainRed, type MainRedRead } from "../judge/index.js";
import type { Clock, Runner } from "../runtime/index.js";

const CALL_GAP_MS = 2000;
const PAGE = 100;
const FAILED = new Set([
  "failure",
  "timed_out",
  "cancelled",
  "startup_failure",
  "action_required",
]);
const NOT_COUNTED = new Set(["skipped", "neutral"]);

export type MainState = "red" | "unknown" | "green";

interface MainReadingInput {
  runner: Runner;
  clock: Pick<Clock, "sleep">;
  root: string;
}

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const rowsOf = (value: unknown): Row[] | undefined =>
  Array.isArray(value) ? value.filter(isRow) : undefined;

async function answerOf(runner: Runner, path: string): Promise<unknown> {
  const done = await runner.run("gh", ["api", path]);
  if (done.code !== 0) {
    return undefined;
  }
  try {
    return JSON.parse(done.stdout) as unknown;
  } catch {
    return undefined;
  }
}

async function wholePageOf(
  runner: Runner,
  path: string,
  key: string,
): Promise<Row[] | undefined> {
  const answer = await answerOf(runner, `${path}&per_page=${PAGE}`);
  if (!isRow(answer)) {
    return undefined;
  }
  const rows = rowsOf(answer[key]);
  return rows?.length === answer["total_count"] ? rows : undefined;
}

async function requiredNamesOf(
  runner: Runner,
  repo: string,
): Promise<string[]> {
  const path = `repos/${repo}/rules/branches/main`;
  return (rowsOf(await answerOf(runner, path)) ?? [])
    .filter((rule) => rule["type"] === "required_status_checks")
    .flatMap((rule) => {
      const { parameters } = rule;
      const checks = isRow(parameters) && parameters["required_status_checks"];
      return rowsOf(checks) ?? [];
    })
    .map((check) => String(check["context"]));
}

function stateOf(runs: readonly Row[], stillRuns: boolean): MainState {
  if (runs.some((run) => FAILED.has(String(run["conclusion"])))) {
    return "red";
  }
  const counted = runs.filter(
    (run) => !NOT_COUNTED.has(String(run["conclusion"])),
  );
  const passed =
    !stillRuns &&
    counted.length > 0 &&
    counted.every((run) => run["conclusion"] === "success");
  return passed ? "green" : "unknown";
}

async function headChecksOf(
  runner: Runner,
  repo: string,
  head: string,
): Promise<MainState> {
  const names = await requiredNamesOf(runner, repo);
  const pushed = await wholePageOf(
    runner,
    `repos/${repo}/actions/runs?head_sha=${head}&event=push`,
    "workflow_runs",
  );
  const states: MainState[] = [];
  for (const name of names) {
    const runs = await wholePageOf(
      runner,
      `repos/${repo}/commits/${head}/check-runs?check_name=${encodeURIComponent(name)}&filter=latest`,
      "check_runs",
    );
    const stillRuns =
      pushed === undefined ||
      pushed.some(
        (run) => run["name"] === name && run["status"] !== "completed",
      );
    states.push(runs === undefined ? "unknown" : stateOf(runs, stillRuns));
  }
  if (states.includes("red")) {
    return "red";
  }
  return states.length > 0 && states.every((state) => state === "green")
    ? "green"
    : "unknown";
}

function withGate(gate: MainRedRead, head: MainState): MainState {
  if (head === "red" || (gate.ok && gate.red.length > 0)) {
    return "red";
  }
  return gate.ok ? head : "unknown";
}

export async function mainStateOf(
  { runner, clock, root }: MainReadingInput,
  repo: string,
  head: string,
): Promise<MainState> {
  await clock.sleep(CALL_GAP_MS);
  const gate = await readMainRed(runner, root, repo);
  await clock.sleep(CALL_GAP_MS);
  return withGate(gate, await headChecksOf(runner, repo, head));
}
