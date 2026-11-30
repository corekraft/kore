import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { readGraphIssues } from "./graph-gh.js";

const REPO = "corekraft/kore";
const OPEN = `repos/${REPO}/issues?state=open&per_page=100&page=1`;

const ok = (value: unknown): RunResult => ({
  stdout: JSON.stringify(value),
  stderr: "",
  code: 0,
});

const rest = (number: number, overrides: Record<string, unknown> = {}) => ({
  number,
  state: "open",
  body: `Body of ${number}`,
  labels: [],
  ...overrides,
});

/** A fake gh that answers the open list and the blocked-by reads, and fails the spec on any other endpoint. */
function fakeGh(open: unknown[]) {
  const run = vi.fn<Runner["run"]>((_command, args) => {
    const endpoint = args[3] ?? "";
    if (endpoint === OPEN) {
      return Promise.resolve(ok(open));
    }
    if (
      endpoint.startsWith(`repos/${REPO}/issues/`) &&
      endpoint.includes("/dependencies/blocked_by")
    ) {
      return Promise.resolve(ok([]));
    }
    throw new Error(`the reader asked for an unanswered endpoint: ${endpoint}`);
  });
  const runner: Runner = { run };
  return { run, runner };
}

describe("readGraphIssues assignees and creation time", () => {
  it("carries each issue's assignee logins and creation time into the graph input", async () => {
    const { runner } = fakeGh([
      rest(1, {
        assignees: [{ login: "junners" }, { login: "reviewer" }],
        created_at: "2026-11-01T00:00:00Z",
      }),
      rest(2, { assignees: [] }),
    ]);
    expect(await readGraphIssues(runner, REPO, { kind: "open" })).toEqual([
      {
        number: 1,
        state: "open",
        labels: [],
        body: "Body of 1",
        blockedBy: [],
        assignees: ["junners", "reviewer"],
        createdAt: "2026-11-01T00:00:00Z",
      },
      {
        number: 2,
        state: "open",
        labels: [],
        body: "Body of 2",
        blockedBy: [],
        assignees: [],
      },
    ]);
  });

  it("leaves the two fields out of the graph input when gh does not report them", async () => {
    const { runner } = fakeGh([rest(3)]);
    const [only] = await readGraphIssues(runner, REPO, { kind: "open" });
    expect(only).not.toHaveProperty("assignees");
    expect(only).not.toHaveProperty("createdAt");
  });
});
