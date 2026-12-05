import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { readGraphIssues } from "./graph-gh.js";

vi.mock("./graph-read-shared.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("./graph-read-shared.js")>();
  return {
    GraphReadError: actual.GraphReadError,
    record: vi.fn((value: unknown) =>
      typeof value === "object" && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : undefined,
    ),
    unreadable: vi.fn(
      (what: string) =>
        new actual.GraphReadError(
          `gh returned an unreadable answer for ${what}; rerun the command.`,
        ),
    ),
  };
});

const REPO = "corekraft/kore";
const LABEL = "shape:impl";
const LISTED = `repos/${REPO}/issues?state=open&labels=shape%3Aimpl&per_page=100&page=1`;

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

function fakeGh(listed: unknown[]) {
  const run = vi.fn<Runner["run"]>((_command, args) => {
    const endpoint = args[3] ?? "";
    if (endpoint === LISTED) {
      return Promise.resolve(ok(listed));
    }
    if (endpoint.includes("/dependencies/blocked_by")) {
      return Promise.resolve(ok([]));
    }
    throw new Error(`the reader asked for an unanswered endpoint: ${endpoint}`);
  });
  const runner: Runner = { run };
  return { run, runner };
}

describe("readGraphIssues label carries assignees and creation time", () => {
  it("carries each issue's assignee logins and creation time into the graph input", async () => {
    const { runner } = fakeGh([
      rest(1, {
        assignees: [{ login: "junners" }, { login: "reviewer" }],
        created_at: "2026-11-01T00:00:00Z",
      }),
      rest(2, { assignees: [] }),
    ]);
    expect(
      await readGraphIssues(runner, REPO, { kind: "label", label: LABEL }),
    ).toEqual([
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

  it("leaves both out when gh does not report them", async () => {
    const { runner } = fakeGh([rest(3)]);
    const [only] = await readGraphIssues(runner, REPO, {
      kind: "label",
      label: LABEL,
    });
    expect(only).not.toHaveProperty("assignees");
    expect(only).not.toHaveProperty("createdAt");
  });
});
