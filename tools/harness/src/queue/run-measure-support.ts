export type Raw = Record<string, unknown>;

export const MINUTE_MS = 60_000;

export interface WorkflowTotal {
  workflow: string;
  runs: number;
  reruns: number;
  measured: number;
  queueSecondsTotal: number;
  queueSecondsMax: number;
  wallMinutes: number;
}

export const records = (value: unknown): Raw[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is Raw => typeof item === "object" && item !== null,
      )
    : [];

export const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Raw)[key] : undefined;

export const instant = (value: unknown): number =>
  typeof value === "string" ? Date.parse(value) : NaN;

export const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

function addFirstAttempt(total: WorkflowTotal, run: Raw): void {
  const queued = instant(run["created_at"]);
  const started = instant(run["run_started_at"]);
  const done = instant(run["updated_at"]);
  if (Number.isNaN(queued) || Number.isNaN(started) || started < queued) {
    return;
  }
  const seconds = Math.round((started - queued) / 1000);
  total.measured += 1;
  total.queueSecondsTotal += seconds;
  total.queueSecondsMax = Math.max(total.queueSecondsMax, seconds);
  if (!Number.isNaN(done) && done >= started) {
    total.wallMinutes += Math.ceil((done - started) / MINUTE_MS);
  }
}

export function workflowsOf(runs: Raw[]): WorkflowTotal[] {
  const totals = new Map<string, WorkflowTotal>();
  for (const run of runs) {
    const workflow = text(run["path"]).split("/").at(-1) ?? "";
    const total = totals.get(workflow) ?? {
      workflow,
      runs: 0,
      reruns: 0,
      measured: 0,
      queueSecondsTotal: 0,
      queueSecondsMax: 0,
      wallMinutes: 0,
    };
    total.runs += 1;
    if (Number(run["run_attempt"] ?? 1) > 1) {
      total.reruns += 1;
    } else {
      addFirstAttempt(total, run);
    }
    totals.set(workflow, total);
  }
  return [...totals.values()].sort((a, b) =>
    a.workflow.localeCompare(b.workflow),
  );
}
