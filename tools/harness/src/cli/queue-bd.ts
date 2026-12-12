import {
  LanesError,
  NoBdDatabaseError,
  resolveBdDatabase,
} from "../lanes/index.js";
import type { CliDeps } from "../runtime/index.js";
import { QueueError } from "./queue-error.js";

const DEFAULT_PRIORITY = 2;
const GH_LABEL = /^gh-(\d+)$/;
const NO_WORKSPACE_LINE = `no bd workspace on this host; ranking by GitHub data only, bd priority treated as ${DEFAULT_PRIORITY}\n`;

type BdDeps = Pick<CliDeps, "runner" | "stderr">;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function priorityByIssue(rows: readonly unknown[]): Map<number, number> {
  const priorities = new Map<number, number>();
  for (const row of rows) {
    if (!isRecord(row) || !Array.isArray(row["labels"])) {
      continue;
    }
    const priority =
      typeof row["priority"] === "number" ? row["priority"] : DEFAULT_PRIORITY;
    for (const label of row["labels"]) {
      const named = typeof label === "string" ? GH_LABEL.exec(label) : null;
      if (named !== null && !priorities.has(Number(named[1]))) {
        priorities.set(Number(named[1]), priority);
      }
    }
  }
  return priorities;
}

function rowsOf(output: string): unknown[] {
  let value: unknown;
  try {
    value = JSON.parse(output);
  } catch {
    value = undefined;
  }
  if (!Array.isArray(value)) {
    throw new QueueError(
      "bd list returned unreadable output, not a JSON list; run bd list --all --flat --brief --json by hand to see what it printed, then rerun.",
    );
  }
  return value;
}

export async function bdPriorities(
  deps: BdDeps,
  root: string,
): Promise<Map<number, number>> {
  let database: string;
  try {
    database = await resolveBdDatabase(deps.runner, root);
  } catch (error) {
    if (error instanceof NoBdDatabaseError) {
      deps.stderr(NO_WORKSPACE_LINE);
      return new Map();
    }
    if (error instanceof LanesError) {
      throw new QueueError(error.message);
    }
    throw error;
  }
  const done = await deps.runner.run(
    "bd",
    [
      "--db",
      database,
      "list",
      "--all",
      "--flat",
      "--brief",
      "--json",
      "--limit",
      "0",
    ],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new QueueError(
      `bd list failed in bd database ${database}: ${done.stderr.trim() || "no output"}. Check that bd where in the checkout still names ${database} and that bd can open it, then rerun.`,
    );
  }
  return priorityByIssue(rowsOf(done.stdout));
}
