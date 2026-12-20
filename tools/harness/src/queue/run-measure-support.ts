import type { FileSystem } from "../runtime/index.js";

export type Raw = Record<string, unknown>;
export type Got<T> = { ok: true; value: T } | { ok: false; message: string };

export const MINUTE_MS = 60_000;
export const WORKFLOW_DIR = ".github/workflows";

export interface Total {
  runs: number;
  jobs: number;
  queueSecondsTotal: number;
  queueSecondsMax: number;
  minutes: number;
}

export interface Changed {
  paths: string[];
  complete: boolean;
}

export interface Row {
  run: number;
  workflow: string;
  job: string;
  pull: number;
  queueSeconds: number;
  minutes: number;
  docs: boolean;
}

export const records = (value: unknown): Raw[] =>
  Array.isArray(value)
    ? value.filter(
        (item): item is Raw => typeof item === "object" && item !== null,
      )
    : [];

export const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Raw)[key] : undefined;

export const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

export const instant = (value: unknown): number =>
  typeof value === "string" ? Date.parse(value) : NaN;

export const stamp = (date: Date): string =>
  date.toISOString().replace(/\.\d{3}Z$/, "Z");

function blocksOf(lines: string[], key: string): string[][] {
  return lines.flatMap((line, index) => {
    if (line.trim() !== `${key}:`) {
      return [];
    }
    const indent = line.search(/\S/);
    const body: string[] = [];
    for (const next of lines.slice(index + 1)) {
      if (next.trim() !== "" && next.search(/\S/) <= indent) {
        break;
      }
      body.push(next);
    }
    return [body];
  });
}

const triggersOnPull = (lines: string[]): boolean =>
  lines.some((line) => /^on:.*\bpull_request/.test(line)) ||
  blocksOf(lines, "on").some((body) =>
    body.some((line) => /^\s+(-\s*)?pull_request(_target)?\s*(:|$)/.test(line)),
  );

const cancelsSuperseded = (lines: string[]): boolean =>
  blocksOf(lines, "concurrency").some((body) =>
    body.some((line) => /^\s*cancel-in-progress:\s*true\s*$/.test(line)),
  );

export async function withoutCancel(
  files: Pick<FileSystem, "readdir" | "readFile">,
  root: string,
): Promise<Got<string[]>> {
  const dir = `${root}/${WORKFLOW_DIR}`;
  try {
    const names = (await files.readdir(dir))
      .filter((name) => /\.ya?ml$/.test(name))
      .sort();
    const missing: string[] = [];
    for (const name of names) {
      const lines = (await files.readFile(`${dir}/${name}`)).split("\n");
      if (triggersOnPull(lines) && !cancelsSuperseded(lines)) {
        missing.push(name);
      }
    }
    return { ok: true, value: missing };
  } catch {
    return {
      ok: false,
      message: `Cannot read the workflow folder ${dir}. Run the measure from the root of a kore checkout, which holds ${WORKFLOW_DIR}.`,
    };
  }
}

const docsPath = (path: string): boolean =>
  path.endsWith(".md") &&
  !path.startsWith(".claude/") &&
  !path.startsWith("skills/");

export const isDocsOnly = (changed: Changed | undefined): boolean =>
  changed !== undefined &&
  changed.complete &&
  changed.paths.length > 0 &&
  changed.paths.every(docsPath);

export function pullOf(run: Raw): number | undefined {
  const number = field(records(run["pull_requests"])[0], "number");
  return typeof number === "number" && Number.isSafeInteger(number)
    ? number
    : undefined;
}

export function rowsOf(
  run: Raw,
  pull: number,
  jobs: Raw[],
  pulls: Map<number, Changed>,
): Row[] {
  const workflow = text(run["path"]).split("/").at(-1) ?? "";
  const docs = isDocsOnly(pulls.get(pull));
  return jobs.flatMap((entry) => {
    const queued = instant(entry["created_at"]);
    const started = instant(entry["started_at"]);
    const done = instant(entry["completed_at"]);
    if (
      entry["conclusion"] === "skipped" ||
      Number.isNaN(queued) ||
      Number.isNaN(started) ||
      Number.isNaN(done)
    ) {
      return [];
    }
    return [
      {
        run: Number(run["id"]),
        workflow,
        job: text(entry["name"]),
        pull,
        queueSeconds: Math.max(0, Math.round((started - queued) / 1000)),
        minutes: Math.max(0, Math.ceil((done - started) / MINUTE_MS)),
        docs,
      },
    ];
  });
}

function totalOf(rows: Row[]): Total {
  const queue = rows.map((row) => row.queueSeconds);
  return {
    runs: new Set(rows.map((row) => row.run)).size,
    jobs: rows.length,
    queueSecondsTotal: queue.reduce((sum, value) => sum + value, 0),
    queueSecondsMax: Math.max(0, ...queue),
    minutes: rows.reduce((sum, row) => sum + row.minutes, 0),
  };
}

export function groupsOf<L extends object>(
  rows: Row[],
  label: (row: Row) => L,
): (L & Total)[] {
  const groups = new Map<string, { label: L; rows: Row[] }>();
  for (const row of rows) {
    const key = JSON.stringify(label(row));
    const group = groups.get(key) ?? { label: label(row), rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    ...group.label,
    ...totalOf(group.rows),
  }));
}

export const jobLabel = (row: Row) => ({
  workflow: row.workflow,
  job: row.job,
});

export const byJob = (
  a: { workflow: string; job: string },
  b: { workflow: string; job: string },
): number => a.workflow.localeCompare(b.workflow) || a.job.localeCompare(b.job);
