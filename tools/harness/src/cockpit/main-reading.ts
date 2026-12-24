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

const AGAIN = "then run the command again.";

export type MainState = "red" | "unknown" | "green";

export interface MainReading {
  state: MainState;
  causes: readonly string[];
}

type Note = (cause: string) => void;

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

const look = (path: string) => `Look with \`gh api '${path}'\``;

async function answerOf(
  runner: Runner,
  path: string,
  note: Note,
): Promise<unknown> {
  const done = await runner.run("gh", ["api", path]);
  if (done.code !== 0) {
    note(
      `gh could not read ${path}: ${done.stderr.trim()}. Run \`gh auth status\`, ${AGAIN}`,
    );
    return undefined;
  }
  try {
    const answer: unknown = JSON.parse(done.stdout);
    return answer;
  } catch {
    note(`gh printed no JSON for ${path}. ${look(path)}, ${AGAIN}`);
    return undefined;
  }
}

async function wholePageOf(
  runner: Runner,
  path: string,
  key: string,
  note: Note,
): Promise<Row[] | undefined> {
  const paged = `${path}&per_page=${PAGE}`;
  const answer = await answerOf(runner, paged, note);
  if (answer === undefined) {
    return undefined;
  }
  const rows = isRow(answer) ? rowsOf(answer[key]) : undefined;
  if (isRow(answer) && rows?.length === answer["total_count"]) {
    return rows;
  }
  note(`GitHub gave no complete list of ${key}. ${look(paged)}, ${AGAIN}`);
  return undefined;
}

async function requiredNamesOf(
  runner: Runner,
  repo: string,
  note: Note,
): Promise<string[]> {
  const path = `repos/${repo}/rules/branches/main`;
  const answer = await answerOf(runner, path, note);
  const rules = rowsOf(answer);
  const names = (rules ?? [])
    .filter((rule) => rule["type"] === "required_status_checks")
    .flatMap((rule) => {
      const { parameters } = rule;
      const checks = isRow(parameters) && parameters["required_status_checks"];
      return rowsOf(checks) ?? [];
    })
    .map((check) => String(check["context"]));
  if (answer !== undefined && rules === undefined) {
    note(`gh gave no list of rules for ${path}. ${look(path)}, ${AGAIN}`);
  }
  if (rules !== undefined && names.length === 0) {
    note(
      `The rules of main name no required check, so nothing can show main green. ${look(path)}, ${AGAIN}`,
    );
  }
  return names;
}

function stateOf(runs: readonly Row[], unsettled: boolean): MainState {
  if (runs.some((run) => FAILED.has(String(run["conclusion"])))) {
    return "red";
  }
  const counted = runs.filter(
    (run) => !NOT_COUNTED.has(String(run["conclusion"])),
  );
  const passed =
    !unsettled &&
    counted.length > 0 &&
    counted.every((run) => run["conclusion"] === "success");
  return passed ? "green" : "unknown";
}

function noteNotPassed(
  { repo, head, name, path }: Record<"repo" | "head" | "name" | "path", string>,
  runs: readonly Row[] | undefined,
  pushed: readonly Row[],
  note: Note,
): void {
  const own = pushed.filter((run) => run["name"] === name);
  const running = own.some((run) => run["status"] !== "completed");
  const ended = own.filter(
    (run) => run["status"] === "completed" && run["conclusion"] !== "success",
  );
  for (const run of ended) {
    const id = String(run["id"]);
    note(
      `The push workflow \`${name}\` of commit ${head} ended as \`${String(run["conclusion"])}\`, so a passed check of that name does not count. Look at the run with \`gh run view ${id} --repo ${repo}\` (${String(run["html_url"])}), rerun it with \`gh run rerun ${id} --repo ${repo}\`, ${AGAIN}`,
    );
  }
  if (ended.length > 0 || runs === undefined) {
    return;
  }
  const [cause, step] =
    runs.length === 0 && !running
      ? [
          "has no check run",
          "wait for the workflow that posts it or rerun that workflow",
        ]
      : [
          "has not passed: not every run of it has passed, or the workflow of that name still runs",
          "wait for a run that still goes or rerun one with no verdict",
        ];
  note(
    `The required check \`${name}\` of commit ${head} ${cause}. ${look(path)}, ${step}, ${AGAIN}`,
  );
}

async function headChecksOf(
  runner: Runner,
  repo: string,
  head: string,
  note: Note,
): Promise<MainState> {
  const names = await requiredNamesOf(runner, repo, note);
  const pushed = await wholePageOf(
    runner,
    `repos/${repo}/actions/runs?head_sha=${head}&event=push`,
    "workflow_runs",
    note,
  );
  const states: MainState[] = [];
  for (const name of names) {
    const path = `repos/${repo}/commits/${head}/check-runs?check_name=${encodeURIComponent(name)}&filter=latest`;
    const runs = await wholePageOf(runner, path, "check_runs", note);
    const unsettled =
      pushed === undefined ||
      pushed.some(
        (run) => run["name"] === name && run["conclusion"] !== "success",
      );
    const state = runs === undefined ? "unknown" : stateOf(runs, unsettled);
    if (pushed !== undefined && state === "unknown") {
      const check = { repo, head, name, path: `${path}&per_page=${PAGE}` };
      noteNotPassed(check, runs, pushed, note);
    }
    states.push(state);
  }
  if (states.includes("red")) {
    return "red";
  }
  return states.length > 0 && states.every((state) => state === "green")
    ? "green"
    : "unknown";
}

function withGate(gate: MainRedRead, head: MainState, note: Note): MainState {
  if (!gate.ok) {
    note(
      `The merge gate cannot read main: ${gate.error.replace(/\.$/, "")}. Run \`harness main-red status\` to see its reading.`,
    );
  }
  if (head === "red" || (gate.ok && gate.red.length > 0)) {
    return "red";
  }
  return gate.ok ? head : "unknown";
}

export async function mainStateOf(
  { runner, clock, root }: MainReadingInput,
  repo: string,
  head: string,
): Promise<MainReading> {
  const causes: string[] = [];
  const note: Note = (cause) => void causes.push(cause);
  await clock.sleep(CALL_GAP_MS);
  const gate = await readMainRed(runner, root, repo);
  await clock.sleep(CALL_GAP_MS);
  const checks = await headChecksOf(runner, repo, head, note);
  const state = withGate(gate, checks, note);
  return { state, causes: state === "unknown" ? causes : [] };
}
