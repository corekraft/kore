import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IssueInput } from "../plan/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { Runner } from "../runtime/index.js";
import { briefRecheck, type HeldBrief } from "./inbox-recheck.js";
import { openDecisions, readIssue } from "./inbox-open.js";

vi.mock("../queue/index.js", () => ({
  unblockInputOf: vi.fn(),
  unblockOf: vi.fn(),
}));
vi.mock("./post.js", () => ({
  BRIEF_LABEL: "shape:decision",
}));
vi.mock("./inbox-recheck.js", () => ({
  briefRecheck: vi.fn(),
}));

const REPO = "corekraft/kore";
const CWD = "/repo";
const WHERE = { repo: REPO, cwd: CWD };
const MAIN = "b".repeat(40);

const run = vi.fn<Runner["run"]>();
const runner: Runner = { run };

function issueFixture(
  number: number,
  overrides: Partial<IssueInput> = {},
): IssueInput {
  return {
    number,
    state: "open",
    labels: ["shape:decision"],
    body: `BRIEF-${number}`,
    createdAt: "2026-11-20T08:00:00Z",
    ...overrides,
  } as IssueInput;
}

function viewJson(title: string): string {
  return JSON.stringify({
    title,
    comments: [
      {
        url: "https://github.com/corekraft/kore/issues/5#issuecomment-42",
        author: { login: "ada" },
        body: "a comment",
        createdAt: "2026-11-21T09:00:00Z",
      },
    ],
  });
}

beforeEach(() => {
  run.mockReset();
  run.mockImplementation(async (_command, args) => ({
    stdout: viewJson(`Title of #${args[2]}`),
    stderr: "",
    code: 0,
  }));
  vi.mocked(unblockInputOf).mockReset();
  vi.mocked(unblockInputOf).mockReturnValue({
    edges: [],
    open: new Set<number>(),
  });
  vi.mocked(unblockOf).mockReset();
  vi.mocked(unblockOf).mockImplementation((issue) => ({
    dependents: new Set<number>(issue === 3 ? [1, 2] : []),
    ready: new Set<number>(),
  }));
  vi.mocked(briefRecheck).mockReset();
  vi.mocked(briefRecheck).mockResolvedValue({ ok: true, value: undefined });
});

describe("readIssue reads one issue's title and comments with gh", () => {
  it("returns the title, and each comment with the id its URL names", async () => {
    const read = await readIssue(runner, WHERE, 5);

    expect(read).toEqual({
      title: "Title of #5",
      comments: [
        {
          id: 42,
          login: "ada",
          body: "a comment",
          at: "2026-11-21T09:00:00Z",
        },
      ],
    });
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["issue", "view", "5", "--repo", REPO, "--json", "title,comments"],
      { cwd: CWD },
    );
  });

  it("gives a comment with no URL the id 0", async () => {
    run.mockResolvedValue({
      stdout: JSON.stringify({
        title: "t",
        comments: [{ body: "no url", author: {}, createdAt: "" }],
      }),
      stderr: "",
      code: 0,
    });

    await expect(readIssue(runner, WHERE, 5)).resolves.toMatchObject({
      comments: [{ id: 0, body: "no url" }],
    });
  });

  it("refuses with gh's stderr and the fix when gh fails", async () => {
    run.mockResolvedValue({ stdout: "", stderr: "HTTP 404", code: 1 });

    const read = await readIssue(runner, WHERE, 5);

    expect(read).toEqual(
      expect.stringMatching(
        /^gh issue view failed for issue #5: HTTP 404\. Check gh auth status/,
      ),
    );
  });

  it("refuses output it cannot read as a title and comments, naming the issue", async () => {
    run.mockResolvedValue({ stdout: "not json", stderr: "", code: 0 });

    await expect(readIssue(runner, WHERE, 5)).resolves.toEqual(
      expect.stringContaining(
        "gh returned output for issue #5 that the decision inbox cannot read",
      ),
    );
  });
});

describe("openDecisions lists the open decisions in issue order", () => {
  const graph = [
    issueFixture(9),
    issueFixture(3),
    issueFixture(7, { state: "closed" }),
    issueFixture(4, { labels: ["ready-for-agent"] }),
  ];

  it("lists each open brief decision, in issue order, with its title and unblock count", async () => {
    const board = await openDecisions(runner, WHERE, graph, undefined);

    expect(board).toMatchObject({
      open: [
        { issue: 3, title: "Title of #3", opened: "2026-11-20", unblocks: 2 },
        { issue: 9, title: "Title of #9", opened: "2026-11-20", unblocks: 0 },
      ],
      held: [],
    });
    expect(briefRecheck).not.toHaveBeenCalled();
  });

  it("holds back a stale brief and lists the current one when main is given", async () => {
    const held: HeldBrief = {
      issue: 3,
      researcher: "researcher ada",
      checkedAgainst: "a".repeat(40),
      main: MAIN,
    };
    vi.mocked(briefRecheck).mockImplementation(async (issue) => ({
      ok: true,
      value: issue === 3 ? held : undefined,
    }));

    const board = await openDecisions(runner, WHERE, graph, MAIN);

    expect(briefRecheck).toHaveBeenCalledWith(3, expect.any(Array), MAIN);
    expect(board).toMatchObject({
      open: [{ issue: 9 }],
      held: [held],
    });
  });
});

describe("openDecisions refuses the whole read when a decision cannot be read", () => {
  it("refuses, naming the brief, when its Resume state cannot be read", async () => {
    vi.mocked(briefRecheck).mockResolvedValue({
      ok: false,
      error: "Brief #3: its Resume state cannot be read. Rewrite it.",
    });

    await expect(
      openDecisions(runner, WHERE, [issueFixture(3)], MAIN),
    ).resolves.toBe("Brief #3: its Resume state cannot be read. Rewrite it.");
  });

  it("refuses an issue with no creation time, naming the fix", async () => {
    const undated = issueFixture(3);
    delete (undated as { createdAt?: string }).createdAt;

    await expect(
      openDecisions(runner, WHERE, [undated], undefined),
    ).resolves.toEqual(
      expect.stringContaining("Issue #3 has no creation time from GitHub"),
    );
  });

  it("refuses when a decision's issue cannot be read", async () => {
    run.mockResolvedValue({ stdout: "", stderr: "HTTP 500", code: 1 });

    await expect(
      openDecisions(runner, WHERE, [issueFixture(3)], undefined),
    ).resolves.toEqual(
      expect.stringContaining("gh issue view failed for issue #3: HTTP 500"),
    );
  });
});

describe("openDecisions gives each comment its body, time and link", () => {
  it("gives a comment its time and the link of its id on the decision's issue", async () => {
    await expect(
      openDecisions(runner, WHERE, [issueFixture(3)], undefined),
    ).resolves.toMatchObject({
      open: [
        {
          issue: 3,
          comments: [
            {
              body: "a comment",
              at: "2026-11-21T09:00:00Z",
              url: "https://github.com/corekraft/kore/issues/3#issuecomment-42",
            },
          ],
        },
      ],
    });
  });

  it("links a comment gh gives no URL to the issue itself", async () => {
    run.mockResolvedValue({
      stdout: JSON.stringify({
        title: "t",
        comments: [
          { body: "no url", author: {}, createdAt: "2026-11-21T09:00:00Z" },
        ],
      }),
      stderr: "",
      code: 0,
    });

    await expect(
      openDecisions(runner, WHERE, [issueFixture(3)], undefined),
    ).resolves.toMatchObject({
      open: [
        {
          comments: [
            {
              body: "no url",
              url: "https://github.com/corekraft/kore/issues/3",
            },
          ],
        },
      ],
    });
  });
});

describe("openDecisions routes a superseding brief on its chain's round", () => {
  const graph = [issueFixture(5)];

  it("puts the round carried to a decision on it", async () => {
    const carried = { from: 4, verdicts: ["v"] };
    const carriedOf = vi.fn().mockResolvedValue({ value: carried });

    const board = await openDecisions(
      runner,
      { ...WHERE, carriedOf },
      graph,
      undefined,
    );

    expect(board).toMatchObject({ open: [{ issue: 5, carried }] });
    expect(carriedOf).toHaveBeenCalledWith(5);
  });

  it("fails the read when a chain cannot be read", async () => {
    const carriedOf = vi.fn().mockResolvedValue({ error: "gh failed" });

    await expect(
      openDecisions(runner, { ...WHERE, carriedOf }, graph, undefined),
    ).resolves.toBe("gh failed");
  });
});
