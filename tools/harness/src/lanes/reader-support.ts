import { vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import {
  enumOf,
  fieldOf,
  labelNames,
  numberOf,
  rowsIn,
  rowsOf,
  subIssueTotalOf,
  type Row,
} from "./reader-rows.js";

// Shared by the reader specs. Each spec mocks ./reader-rows.js with plain stubs;
// this file sets what those stubs return and holds the GitHub and bd fixtures.

/** The rows a test sets for each read, keyed by the name the reader gives the read. */
export type RowsByRead = Record<string, Row[]>;

/** Sets the stubbed row helpers to answer from `byRead`: an unnamed read holds no rows, and each field is what the row carries. */
export function answerRowsFrom(byRead: RowsByRead): void {
  vi.mocked(rowsOf).mockImplementation((_output, what) => byRead[what] ?? []);
  vi.mocked(rowsIn).mockImplementation(
    (value) => (value as Row[] | undefined) ?? [],
  );
  vi.mocked(enumOf).mockImplementation((value) => value as never);
  vi.mocked(numberOf).mockImplementation((row) => row["number"] as number);
  vi.mocked(labelNames).mockImplementation((value) =>
    ((value as { name: string }[] | undefined) ?? []).map(
      (label) => label.name,
    ),
  );
  vi.mocked(fieldOf).mockImplementation(
    (row, key) => (row[key] as string | undefined) ?? "",
  );
  vi.mocked(subIssueTotalOf).mockImplementation(
    (row) => (row["subIssuesSummary"] as { total: number }).total,
  );
}

/** A runner that answers each command from a table keyed by its first arguments, and fails any call the table omits. */
export function runnerAnswering(answers: Record<string, Partial<RunResult>>) {
  const run = vi.fn<Runner["run"]>((command, args) => {
    const key = [command, ...args].join(" ");
    const hit = Object.entries(answers).find(([prefix]) =>
      key.startsWith(prefix),
    );
    if (hit === undefined) {
      return Promise.reject(new Error(`unexpected call: ${key}`));
    }
    return Promise.resolve({ stdout: "", stderr: "", code: 0, ...hit[1] });
  });
  const runner: Runner = { run };
  return { runner, run };
}

export const DB = "/repo/.beads/embeddeddolt";
/** The bd read's key: the database is named on the call, never left for bd to find. */
export const BD_LIST = `bd --db ${DB} list`;
export const BLOCKED_BY_1 = "gh api blocked_by of #1";

export const ISSUE_ROWS: Row[] = [
  {
    number: 1,
    title: "open one",
    state: "OPEN",
    labels: [{ name: "plan18-graph" }],
    body: "The ticket.",
    subIssuesSummary: { total: 0 },
  },
  {
    number: 2,
    title: "done",
    state: "CLOSED",
    labels: [],
    body: null,
    subIssuesSummary: { total: 3 },
  },
];
export const PR_ROWS: Row[] = [
  {
    number: 10,
    title: "a pr",
    state: "OPEN",
    body: "Refs #1",
    labels: [{ name: "reviewed" }],
    mergeStateStatus: "CLEAN",
  },
];
// bd lists each item's edges on the item itself, as `dependencies`, in the same read.
export const BD_ROWS: Row[] = [
  {
    id: "kore-1",
    status: "open",
    priority: 2,
    labels: ["lane-plan18-graph"],
    dependencies: [
      { issue_id: "kore-1", depends_on_id: "kore-9", type: "blocks" },
      { issue_id: "kore-1", depends_on_id: "kore-8", type: "parent-child" },
    ],
  },
];
export const FULL_ROWS: RowsByRead = {
  "gh issue list": ISSUE_ROWS,
  "gh pr list": PR_ROWS,
  [BLOCKED_BY_1]: [{ number: 2, state: "closed" }],
  "bd list": BD_ROWS,
};

/** The runner's answers for a full read; the rows come from the stubs, so the list commands answer with no output. */
export const FULL = {
  "gh repo view": {
    stdout: JSON.stringify({ nameWithOwner: "corekraft/kore" }),
  },
  "gh issue list": {},
  "gh pr list": {},
  "gh api repos/corekraft/kore/issues/1/dependencies/blocked_by": {},
  [BD_LIST]: {},
};
