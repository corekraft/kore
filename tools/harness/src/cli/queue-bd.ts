// bd's priority for each GitHub issue, read for `queue lanes-ready`. lanes sync gives every
// item it creates a `gh-<n>` label naming its issue, and bd's priority rides on that item.
// One read, against the database lanes sync names; nothing is written.
import { LanesError, resolveBdDatabase } from "../lanes/index.js";
import type { Runner } from "../runtime/index.js";
import { QueueError } from "./queue-error.js";

/** The priority of an item bd reports none for: the default lanes sync gives an item it creates. */
const DEFAULT_PRIORITY = 2;
const GH_LABEL = /^gh-(\d+)$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * bd's priority by GitHub issue number, from bd list rows. An item with no `gh-<n>`
 * label is not mirrored from GitHub, so it is skipped; the first item named for an
 * issue keeps the answer.
 */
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

/** The rows of a bd list read; anything else is unreadable, and the error says what to run by hand. */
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

/** bd's priority by GitHub issue number, read from the bd database lanes sync names for the checkout. */
export async function bdPriorities(
  runner: Runner,
  root: string,
): Promise<Map<number, number>> {
  let database: string;
  try {
    database = await resolveBdDatabase(runner, root);
  } catch (error) {
    if (error instanceof LanesError) {
      throw new QueueError(error.message);
    }
    throw error;
  }
  const done = await runner.run(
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
