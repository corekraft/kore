import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { send, type Answer } from "./graph-graphql.js";
import { readOpenGraph } from "./graph-open.js";
import { GraphReadError } from "./graph-read-shared.js";

vi.mock("./graph-graphql.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./graph-graphql.js")>();
  return { ...actual, send: vi.fn(), clean: vi.fn(actual.clean) };
});
vi.mock("./graph-read-shared.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("./graph-read-shared.js")>();
  return {
    ...actual,
    record: vi.fn(actual.record),
    unreadable: vi.fn(actual.unreadable),
  };
});

const REPO = "corekraft/kore";
const CREATED = "2026-11-01T00:00:00Z";
const UNREADABLE_OPEN =
  "gh returned an unreadable answer for the open issues; rerun the command.";
const UNREADABLE_BLOCKERS =
  "gh returned an unreadable answer for the issues that block them; rerun the command.";

interface Stored {
  readonly number: number;
  readonly state: "OPEN" | "CLOSED";
  readonly labels?: readonly string[];
  readonly assignees?: readonly string[];
  readonly blockedBy?: readonly number[];
  readonly createdAt?: string | null;
  readonly raw?: Record<string, unknown>;
}

const openIssue = (
  number: number,
  fields: Omit<Stored, "number" | "state"> = {},
): Stored => ({ number, state: "OPEN", ...fields });
const closedIssue = (
  number: number,
  fields: Omit<Stored, "number" | "state"> = {},
): Stored => ({ number, state: "CLOSED", ...fields });
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
const connection = (nodes: unknown[], totalCount = nodes.length) => ({
  totalCount,
  nodes,
});

const nodeOf = (issue: Stored) => ({
  number: issue.number,
  state: issue.state,
  body: `Body of ${issue.number}`,
  createdAt: issue.createdAt === undefined ? CREATED : issue.createdAt,
  labels: connection((issue.labels ?? []).map((name) => ({ name }))),
  assignees: connection((issue.assignees ?? []).map((login) => ({ login }))),
  blockedBy: connection((issue.blockedBy ?? []).map((number) => ({ number }))),
  ...issue.raw,
});

const answer = (data: unknown, errors: unknown[] = []): Answer => ({
  data: data as Record<string, unknown>,
  errors,
});

function pageAnswer(
  issues: readonly Stored[],
  cursor: string | undefined,
): Answer {
  const listed = issues.filter((issue) => issue.state === "OPEN");
  const start = cursor === undefined ? 0 : Number(cursor.slice(1));
  const end = start + 100;
  return answer({
    repository: {
      issues: {
        totalCount: listed.length,
        pageInfo: { hasNextPage: end < listed.length, endCursor: `c${end}` },
        nodes: listed.slice(start, end).map(nodeOf),
      },
    },
  });
}

function lookupAnswer(issues: readonly Stored[], query: string): Answer {
  const repository: Record<string, unknown> = {};
  const errors: unknown[] = [];
  for (const [, alias = "", number = ""] of query.matchAll(
    /(i\d+): issue\(number: (\d+)\)/g,
  )) {
    const found = issues.find((issue) => issue.number === Number(number));
    repository[alias] = found === undefined ? null : nodeOf(found);
    if (found === undefined) {
      errors.push({
        type: "NOT_FOUND",
        path: ["repository", alias],
        message: "Could not resolve",
      });
    }
  }
  return answer({ repository }, errors);
}

const sendMock = vi.mocked(send);
const runner = { run: vi.fn() } as unknown as Runner;

beforeEach(() => {
  sendMock.mockReset();
});

function route(issues: readonly Stored[]): void {
  sendMock.mockImplementation(async (_reader, query, variables) =>
    query.includes("issues(states: OPEN")
      ? pageAnswer(issues, variables["cursor"])
      : lookupAnswer(issues, query),
  );
}

const lookedUp = () =>
  sendMock.mock.calls
    .map(([, query]) => query)
    .filter((query) => !query.includes("issues(states: OPEN"))
    .map((query) =>
      [...query.matchAll(/i\d+: issue\(number: (\d+)\)/g)].map(([, n = ""]) =>
        Number(n),
      ),
    );

describe("readOpenGraph pages the open list", () => {
  it("reads one page per cursor until GitHub has no next page", async () => {
    route(range(1, 250).map((n) => openIssue(n)));
    const graph = await readOpenGraph(runner, REPO);
    expect(graph.map((issue) => issue.number)).toEqual(range(1, 250));
    expect(sendMock.mock.calls.map(([, , variables]) => variables)).toEqual([
      {},
      { cursor: "c100" },
      { cursor: "c200" },
    ]);
  });

  it("maps each page field to the graph input, with lower-case state", async () => {
    route([
      openIssue(1, {
        labels: ["plan-18"],
        assignees: ["junners"],
        blockedBy: [2],
      }),
      closedIssue(2),
    ]);
    expect(await readOpenGraph(runner, REPO)).toEqual([
      {
        number: 1,
        state: "open",
        labels: ["plan-18"],
        body: "Body of 1",
        blockedBy: [2],
        assignees: ["junners"],
        createdAt: CREATED,
      },
      {
        number: 2,
        state: "closed",
        labels: [],
        body: "Body of 2",
        blockedBy: [],
        assignees: [],
        createdAt: CREATED,
      },
    ]);
  });

  it("never looks up an open issue the list already read", async () => {
    route([openIssue(1), openIssue(2, { blockedBy: [1] })]);
    await readOpenGraph(runner, REPO);
    expect(lookedUp()).toEqual([]);
  });
});

describe("readOpenGraph reads blockers in batches of 50", () => {
  it("reads a closed blocker, then the blockers of that blocker", async () => {
    route([
      openIssue(2, { blockedBy: [1] }),
      closedIssue(1, { blockedBy: [7] }),
      closedIssue(7),
    ]);
    const graph = await readOpenGraph(runner, REPO);
    expect(graph.map((issue) => issue.number)).toEqual([2, 1, 7]);
    expect(lookedUp()).toEqual([[1], [7]]);
  });

  it("asks for at most 50 blockers in one query, and the rest in the next", async () => {
    route([
      ...range(1, 60).map((n) => openIssue(n, { blockedBy: [1000 + n] })),
      ...range(1001, 1060).map((n) => closedIssue(n)),
    ]);
    await readOpenGraph(runner, REPO);
    expect(lookedUp()).toEqual([range(1001, 1050), range(1051, 1060)]);
  });
});

describe("readOpenGraph refuses a partial graph", () => {
  it.each([
    [
      "blocked-by links",
      {
        raw: {
          blockedBy: connection(
            range(2, 51).map((number) => ({ number })),
            51,
          ),
        },
      },
      "Issue #1 has 51 blocked-by links, and the graph reads at most 50, so it cannot be read whole. Page its blocked-by links in graph-open.ts, then rerun.",
    ],
    [
      "labels",
      { raw: { labels: connection([{ name: "a" }], 51) } },
      "Issue #1 has 51 labels, and the graph reads at most 50, so it cannot be read whole. Page its labels in graph-open.ts, then rerun.",
    ],
    [
      "assignees",
      { raw: { assignees: connection([{ login: "a" }], 11) } },
      "Issue #1 has 11 assignees, and the graph reads at most 10, so it cannot be read whole. Page its assignees in graph-open.ts, then rerun.",
    ],
  ])(
    "refuses an issue with more %s than the read covers",
    async (_noun, fields, message) => {
      route([{ number: 1, state: "OPEN", ...fields }]);
      await expect(readOpenGraph(runner, REPO)).rejects.toThrow(
        new GraphReadError(message),
      );
    },
  );

  it("names a blocker GitHub says does not exist, by number", async () => {
    route([openIssue(2, { blockedBy: [77] })]);
    await expect(readOpenGraph(runner, REPO)).rejects.toThrow(
      "Issue #77 was not found in corekraft/kore. Check the issue number and the repository, then read the graph again.",
    );
  });

  it("reports GitHub's own message for a blocker it refuses, not a missing issue", async () => {
    sendMock.mockImplementation(async (_reader, query, variables) =>
      query.includes("issues(states: OPEN")
        ? pageAnswer([openIssue(2, { blockedBy: [5] })], variables["cursor"])
        : answer({ repository: { i0: null } }, [
            {
              type: "FORBIDDEN",
              path: ["repository", "i0"],
              message: "Resource not accessible by integration",
            },
          ]),
    );
    await expect(readOpenGraph(runner, REPO)).rejects.toThrow(
      "gh could not read the issues that block them: Resource not accessible by integration. Check `gh auth status`, then rerun.",
    );
  });

  it("refuses a null blocker with no error to say why", async () => {
    sendMock.mockImplementation(async (_reader, query, variables) =>
      query.includes("issues(states: OPEN")
        ? pageAnswer([openIssue(2, { blockedBy: [5] })], variables["cursor"])
        : answer({ repository: { i0: null } }),
    );
    await expect(readOpenGraph(runner, REPO)).rejects.toThrow(
      UNREADABLE_BLOCKERS,
    );
  });
});

describe("readOpenGraph refuses an unreadable page", () => {
  it("refuses a next page with no cursor to read it with", async () => {
    sendMock.mockResolvedValue(
      answer({
        repository: {
          issues: {
            totalCount: 150,
            pageInfo: { hasNextPage: true, endCursor: null },
            nodes: [],
          },
        },
      }),
    );
    await expect(readOpenGraph(runner, REPO)).rejects.toThrow(UNREADABLE_OPEN);
  });

  it("refuses a cursor that does not advance, rather than read the same page forever", async () => {
    sendMock.mockResolvedValue(
      answer({
        repository: {
          issues: {
            totalCount: 200,
            pageInfo: { hasNextPage: true, endCursor: "c100" },
            nodes: [],
          },
        },
      }),
    );
    await expect(readOpenGraph(runner, REPO)).rejects.toThrow(UNREADABLE_OPEN);
    expect(sendMock).toHaveBeenCalledTimes(2);
  });

  it("refuses an answer with no repository in it", async () => {
    sendMock.mockResolvedValue(answer({ viewer: null }));
    await expect(readOpenGraph(runner, REPO)).rejects.toThrow(UNREADABLE_OPEN);
  });

  it("refuses an issue whose creation time GitHub does not report", async () => {
    route([openIssue(3, { createdAt: null })]);
    await expect(readOpenGraph(runner, REPO)).rejects.toThrow(UNREADABLE_OPEN);
  });

  it("passes a failed read to the caller unchanged, with no second attempt", async () => {
    const failure = new GraphReadError("boom");
    sendMock.mockRejectedValueOnce(failure);
    await expect(readOpenGraph(runner, REPO)).rejects.toBe(failure);
    expect(sendMock).toHaveBeenCalledTimes(1);
  });
});
