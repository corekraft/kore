import type { Runner } from "../runtime/index.js";
import { dayRange } from "./counters.js";

export interface DayFileRange {
  context: string;
  namespace: string;
  fromDay: string;
  toDay: string;
}

const LOG_DIRECTORY = "/var/lib/canary/logs";
const DAY_FILE = /^\d{4}-\d{2}-\d{2}$/;

function requireContext(context: string): void {
  if (context.trim() === "") {
    throw new Error(
      "The canary log reader needs a kubectl context name. Pass it with --context <name>, the context this environment is configured with. The current context is never used.",
    );
  }
}

export async function listDayFiles(
  runner: Runner,
  range: DayFileRange,
): Promise<string[]> {
  requireContext(range.context);
  const result = await runner.run("kubectl", [
    "--context",
    range.context,
    "-n",
    range.namespace,
    "exec",
    "deploy/canary-log-reader",
    "--",
    "ls",
    LOG_DIRECTORY,
  ]);
  if (result.code !== 0) {
    const detail = result.stderr.trim();
    const failure = `kubectl failed with exit code ${result.code} listing ${LOG_DIRECTORY}.`;
    throw new Error(
      `${detail === "" ? "" : `${detail}\n`}${failure} If the log reader pod is not running, the flag canary-prober must be on in this environment. If the log reader pod is not running although the flag is on, a pod that is Pending, evicted or on a drained node has a cause: find it with kubectl --context ${range.context} -n ${range.namespace} describe pod -l app.kubernetes.io/name=canary-log-reader, and correct the cause it shows.`,
    );
  }
  return result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((name) => DAY_FILE.test(name))
    .filter((day) => day >= range.fromDay && day <= range.toDay)
    .sort();
}

export interface DayLines {
  day: string;
  lines: string[];
}

export async function readDayFiles(
  runner: Runner,
  range: DayFileRange,
): Promise<DayLines[]> {
  const listed = new Set(await listDayFiles(runner, range));
  const days: DayLines[] = [];
  for (const day of dayRange(range.fromDay, range.toDay)) {
    const lines = listed.has(day) ? await readDay(runner, range, day) : [];
    days.push({ day, lines });
  }
  return days;
}

async function readDay(
  runner: Runner,
  range: DayFileRange,
  day: string,
): Promise<string[]> {
  const result = await runner.run("kubectl", [
    "--context",
    range.context,
    "-n",
    range.namespace,
    "exec",
    "deploy/canary-log-reader",
    "--",
    "cat",
    `${LOG_DIRECTORY}/${day}`,
  ]);
  if (result.code !== 0) {
    const detail = result.stderr.trim();
    const failure = `kubectl failed with exit code ${result.code} reading ${LOG_DIRECTORY}/${day}. Find the cause with kubectl --context ${range.context} -n ${range.namespace} describe pod -l app.kubernetes.io/name=canary-log-reader, correct it, and run the command again.`;
    throw new Error(`${detail === "" ? "" : `${detail}\n`}${failure}`);
  }
  const lines = result.stdout.split("\n");
  if (lines.at(-1) === "") {
    lines.pop();
  }
  return lines;
}
