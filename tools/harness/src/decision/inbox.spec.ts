import { beforeEach, describe, expect, it, vi } from "vitest";
import { readGraphIssues } from "../plan/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { Runner } from "../runtime/index.js";
import { digestWindowStart, windowDigest } from "./inbox-digest.js";
import { inboxItemOf } from "./inbox-route.js";
import { renderInbox } from "./inbox-render.js";
import { runDecisionInbox } from "./inbox.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";
import {
  BRIEF_2300,
  CWD,
  FLOOR,
  HOLD_2301,
  OWNER,
  REPO,
  SINCE,
  digestOf,
  fakeDigest,
  graph,
  input,
  issueJson,
} from "./inbox-support.js";

vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("../queue/index.js", () => ({
  unblockInputOf: vi.fn(),
  unblockOf: vi.fn(),
}));
vi.mock("./post.js", () => ({
  BRIEF_LABEL: "shape:decision",
}));
vi.mock("./inbox-render.js", () => ({
  renderInbox: vi.fn(),
}));
vi.mock("./inbox-digest.js", () => ({
  OWNER_ISSUE: 1923,
  digestWindowStart: vi.fn(),
  windowDigest: vi.fn(),
}));
vi.mock("./inbox-route.js", () => ({
  inboxItemOf: vi.fn(),
}));
vi.mock("./issue-blocks-write.js", () => ({
  writeIssueBlocks: vi.fn(),
}));

const run = vi.fn<Runner["run"]>();
const runner: Runner = { run };

/** The comments each issue holds, keyed by issue number; an issue not listed holds none. */
let commentsOn: Record<
  number,
  { login: string; body: string; createdAt: string }[]
>;

const OWNER_LINE = {
  login: OWNER,
  body: "approve",
  createdAt: "2026-11-10T09:00:00Z",
};

function arrangeReads(): void {
  commentsOn = {};
  run.mockReset();
  run.mockImplementation(async (_command, args) => {
    const number = Number(args[2]);
    return {
      stdout: issueJson(`Title of #${number}`, commentsOn[number] ?? []),
      stderr: "",
      code: 0,
    };
  });
  vi.mocked(readGraphIssues).mockReset();
  vi.mocked(readGraphIssues).mockResolvedValue(graph());
  vi.mocked(unblockInputOf).mockReset();
  vi.mocked(unblockInputOf).mockReturnValue({
    edges: [],
    open: new Set<number>(),
  });
  vi.mocked(unblockOf).mockReset();
  vi.mocked(unblockOf).mockImplementation((item) => ({
    dependents: new Set(item === 2300 ? [1, 2, 3] : [4]),
    ready: new Set<number>(),
  }));
}

function arrangeRouting(): void {
  vi.mocked(inboxItemOf).mockReset();
  vi.mocked(inboxItemOf).mockImplementation((decision) => ({
    route: "one-way",
    issue: decision.issue,
    title: decision.title,
    opened: decision.opened,
    unblocks: decision.unblocks,
  }));
  vi.mocked(digestWindowStart).mockReset();
  vi.mocked(digestWindowStart).mockReturnValue(SINCE);
  vi.mocked(windowDigest).mockReset();
  vi.mocked(windowDigest).mockResolvedValue(digestOf("DIGEST TEXT"));
}

function arrangeOutput(): void {
  vi.mocked(renderInbox).mockReset();
  vi.mocked(renderInbox).mockReturnValue("INBOX TEXT");
  vi.mocked(writeIssueBlocks).mockReset();
  vi.mocked(writeIssueBlocks).mockResolvedValue({ ok: true, body: "written" });
}

beforeEach(() => {
  arrangeReads();
  arrangeRouting();
  arrangeOutput();
});

describe("runDecisionInbox writes the inbox and the folded digest through the block writer", () => {
  it("writes both blocks to the owner-items issue, with the inbox text and the folded digest", async () => {
    const outcome = await runDecisionInbox(runner, input());

    expect(writeIssueBlocks).toHaveBeenCalledTimes(1);
    expect(writeIssueBlocks).toHaveBeenCalledWith(
      runner,
      { repo: REPO, issue: 1923, cwd: CWD },
      [
        { name: "decision-inbox", content: "INBOX TEXT" },
        { name: "two-way-digest", content: "<details>DIGEST TEXT</details>" },
      ],
    );
    expect(outcome).toEqual({
      ok: true,
      run: {
        since: SINCE,
        inbox: "INBOX TEXT",
        digest: digestOf("DIGEST TEXT"),
        held: [],
        written: true,
      },
    });
  });

  it("returns the block writer's refusal and reports nothing written", async () => {
    const refusal =
      'The issue body has no marker for block "decision-inbox". Nothing was written.';
    vi.mocked(writeIssueBlocks).mockResolvedValue({
      ok: false,
      error: refusal,
    });

    const outcome = await runDecisionInbox(runner, input());

    expect(outcome).toEqual({ ok: false, error: refusal });
  });
});

describe("runDecisionInbox routes the open decisions and counts what each unblocks", () => {
  it("reads only the open shape:decision issues, in issue order, each with its unblock count", async () => {
    await runDecisionInbox(runner, input());

    expect(inboxItemOf).toHaveBeenCalledTimes(2);
    expect(inboxItemOf).toHaveBeenNthCalledWith(
      1,
      {
        issue: 2300,
        title: "Title of #2300",
        opened: "2026-11-20",
        labels: ["shape:decision"],
        body: BRIEF_2300,
        comments: [],
        unblocks: 3,
      },
      false,
    );
    expect(inboxItemOf).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        issue: 2301,
        body: HOLD_2301,
        opened: "2026-11-21",
        unblocks: 1,
      }),
      false,
    );
    expect(unblockOf).not.toHaveBeenCalledWith(2302, expect.anything());
  });

  it("passes the two-way flag to each route as the caller set it", async () => {
    await runDecisionInbox(runner, input({ twoWayOn: false }));

    expect(inboxItemOf).toHaveBeenCalledWith(expect.anything(), false);
  });

  it("renders the items that routing gives, and leaves out a question the advisor decides", async () => {
    vi.mocked(inboxItemOf).mockImplementation((decision) =>
      decision.issue === 2300
        ? undefined
        : {
            route: "one-way",
            issue: decision.issue,
            title: decision.title,
            opened: decision.opened,
            unblocks: decision.unblocks,
          },
    );

    await runDecisionInbox(runner, input());

    expect(renderInbox).toHaveBeenCalledWith({
      today: "2026-11-30",
      items: [
        {
          route: "one-way",
          issue: 2301,
          title: "Title of #2301",
          opened: "2026-11-21",
          unblocks: 1,
        },
      ],
    });
  });
});

describe("runDecisionInbox takes the digest window from the owner-items issue", () => {
  it("reads the owner-items issue with gh, and starts the window from its owner comments", async () => {
    commentsOn[1923] = [OWNER_LINE];

    await runDecisionInbox(runner, input());

    expect(run).toHaveBeenCalledWith(
      "gh",
      ["issue", "view", "1923", "--repo", REPO, "--json", "title,comments"],
      { cwd: CWD },
    );
    expect(digestWindowStart).toHaveBeenCalledWith(
      [
        {
          id: 0,
          login: OWNER,
          body: "approve",
          at: "2026-11-10T09:00:00Z",
        },
      ],
      OWNER,
      "2026-11-30T12:00:00.000Z",
    );
  });

  it("hands the window's first day to the digest and reports it as the run's window", async () => {
    vi.mocked(digestWindowStart).mockReturnValue(FLOOR);

    const outcome = await runDecisionInbox(runner, input());

    expect(windowDigest).toHaveBeenCalledWith(
      runner,
      expect.objectContaining({ repo: REPO, owner: OWNER }),
      FLOOR,
    );
    expect(outcome).toMatchObject({ ok: true, run: { since: FLOOR } });
  });
});

describe("runDecisionInbox never posts a comment", () => {
  it("makes only gh issue view reads, and writes only through the block writer", async () => {
    commentsOn[2300] = [
      { login: OWNER, body: "a question?", createdAt: "2026-11-22T10:00:00Z" },
    ];

    await runDecisionInbox(runner, input());

    const everyArg = run.mock.calls.flatMap(([, args]) => args);
    expect(everyArg).not.toContain("comment");
    expect(
      run.mock.calls.every(
        ([command, args]) =>
          command === "gh" && args[0] === "issue" && args[1] === "view",
      ),
    ).toBe(true);
    expect(writeIssueBlocks).toHaveBeenCalledTimes(1);
  });
});

describe("runDecisionInbox with a dry run prints and writes nothing", () => {
  it("returns the inbox and digest text with written false, and never calls the block writer", async () => {
    const outcome = await runDecisionInbox(runner, input({ dryRun: true }));

    expect(writeIssueBlocks).not.toHaveBeenCalled();
    expect(outcome).toEqual({
      ok: true,
      run: {
        since: SINCE,
        inbox: "INBOX TEXT",
        digest: digestOf("DIGEST TEXT"),
        held: [],
        written: false,
      },
    });
  });
});

describe("runDecisionInbox passes the digest source through to the digest", () => {
  it("passes the caller's readDigest, owner and repo to the window's digest", async () => {
    const readDigest = vi.fn(async () => fakeDigest());

    await runDecisionInbox(runner, input({ readDigest }));

    expect(windowDigest).toHaveBeenCalledWith(
      runner,
      expect.objectContaining({ readDigest, owner: OWNER, repo: REPO }),
      SINCE,
    );
  });
});
