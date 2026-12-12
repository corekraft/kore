import type { Runner } from "../runtime/index.js";
import { dayRange } from "./counters.js";
import { listDayFiles, type DayFileRange } from "./list-day-files.js";

export { listDayFiles, type DayFileRange };

const LOG_DIRECTORY = "/var/lib/canary/logs";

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
