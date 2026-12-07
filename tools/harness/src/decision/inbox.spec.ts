import { beforeEach, describe, expect, it, vi } from "vitest";
import { readGraphIssues } from "../plan/index.js";
import type { Runner } from "../runtime/index.js";
import { digestWindowStart, windowDigest } from "./inbox-digest.js";
import { openDecisions, readIssue, type Commented } from "./inbox-open.js";
import { inboxItemOf } from "./inbox-route.js";
import { numbersInboxOf, renderInbox, shorterInboxOf } from "./inbox-render.js";
import { runDecisionInbox } from "./inbox.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";
import {
  CWD,
  DECISION_2300,
  DECISION_2301,
  FLOOR,
  NOW,
  OWNER,
  REPO,
  SINCE,
  digestOf,
  fakeDigest,
  graph,
  input,
} from "./inbox-support.js";

vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("./inbox-open.js", () => ({
  openDecisions: vi.fn(),
  readIssue: vi.fn(),
}));
vi.mock("./inbox-recheck.js", () => ({
  mainHeadOf: vi.fn(),
}));
vi.mock("./inbox-render.js", () => ({
  renderInbox: vi.fn(),
  shorterInboxOf: vi.fn(),
  numbersInboxOf: vi.fn(),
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

const OWNER_COMMENT: Commented = {
  id: 7,
  login: OWNER,
  body: "approve",
  at: "2026-11-10T09:00:00Z",
};

function arrangeReads(): void {
  vi.mocked(readGraphIssues).mockReset();
  vi.mocked(readGraphIssues).mockResolvedValue(graph());
  vi.mocked(openDecisions).mockReset();
  vi.mocked(openDecisions).mockResolvedValue({
    open: [DECISION_2300, DECISION_2301],
    held: [],
  });
  vi.mocked(readIssue).mockReset();
  vi.mocked(readIssue).mockResolvedValue({
    title: "Owner items",
    comments: [],
  });
}

function arrangeRouting(): void {
  vi.mocked(inboxItemOf).mockReset();
  vi.mocked(inboxItemOf).mockImplementation((decision) => ({
    route: "one-way",
    issue: decision.issue,
    title: decision.title,
    opened: decision.opened,
    unblocks: decision.unblocks,
    counter: { kind: "none" },
  }));
  vi.mocked(digestWindowStart).mockReset();
  vi.mocked(digestWindowStart).mockReturnValue(SINCE);
  vi.mocked(windowDigest).mockReset();
  vi.mocked(windowDigest).mockResolvedValue(digestOf("DIGEST TEXT"));
}

function arrangeOutput(): void {
  vi.mocked(renderInbox).mockReset();
  vi.mocked(renderInbox).mockReturnValue("INBOX TEXT");
  vi.mocked(shorterInboxOf).mockReset();
  vi.mocked(shorterInboxOf).mockReturnValue([]);
  vi.mocked(numbersInboxOf).mockReturnValue("NUMBERS");
  vi.mocked(writeIssueBlocks).mockReset();
  vi.mocked(writeIssueBlocks).mockResolvedValue({ ok: true, body: "written" });
}

beforeEach(() => {
  run.mockReset();
  arrangeReads();
  arrangeRouting();
  arrangeOutput();
});

describe("runDecisionInbox hands the inbox's shorter texts to the block writer", () => {
  it("hands the inbox block its shorter texts, then the numbers-only text last, so an oversized body can shorten the rows after the digest", async () => {
    vi.mocked(shorterInboxOf).mockReturnValue(["ROWS ONE", "ROWS TWO"]);

    await runDecisionInbox(runner, input());

    expect(writeIssueBlocks).toHaveBeenCalledWith(
      runner,
      { repo: REPO, issue: 1923, cwd: CWD },
      [
        expect.objectContaining({ name: "two-way-digest" }),
        {
          name: "decision-inbox",
          content: "INBOX TEXT",
          shorter: ["ROWS ONE", "ROWS TWO", "NUMBERS"],
        },
      ],
    );
  });
});

describe("runDecisionInbox writes the inbox and the folded digest through the block writer", () => {
  it("writes both blocks to the owner-items issue, with the inbox text and the folded digest", async () => {
    const outcome = await runDecisionInbox(runner, input());

    expect(writeIssueBlocks).toHaveBeenCalledTimes(1);
    expect(writeIssueBlocks).toHaveBeenCalledWith(
      runner,
      { repo: REPO, issue: 1923, cwd: CWD },
      [
        {
          name: "two-way-digest",
          content: "<details>DIGEST TEXT</details>",
          shorter: [],
        },
        { name: "decision-inbox", content: "INBOX TEXT", shorter: ["NUMBERS"] },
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

  it("hands the digest's shorter texts to the block writer with the digest block first, so an oversized body shortens the digest before the rows", async () => {
    vi.mocked(windowDigest).mockResolvedValue(
      digestOf("DIGEST TEXT", ["SHORT ONE", "SHORT TWO"]),
    );

    await runDecisionInbox(runner, input());

    expect(writeIssueBlocks).toHaveBeenCalledWith(
      runner,
      { repo: REPO, issue: 1923, cwd: CWD },
      [
        {
          name: "two-way-digest",
          content: "<details>DIGEST TEXT</details>",
          shorter: ["SHORT ONE", "SHORT TWO"],
        },
        { name: "decision-inbox", content: "INBOX TEXT", shorter: ["NUMBERS"] },
      ],
    );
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

describe("runDecisionInbox routes the open decisions it reads", () => {
  it("reads the open decisions from the open graph, and routes each one that openDecisions returns, in its order", async () => {
    await runDecisionInbox(runner, input());

    expect(openDecisions).toHaveBeenCalledWith(
      runner,
      expect.objectContaining({ repo: REPO, cwd: CWD }),
      graph(),
      undefined,
    );
    expect(inboxItemOf).toHaveBeenCalledTimes(2);
    expect(inboxItemOf).toHaveBeenNthCalledWith(1, DECISION_2300, false);
    expect(inboxItemOf).toHaveBeenNthCalledWith(2, DECISION_2301, false);
  });

  it("passes the two-way flag to each route as the caller set it", async () => {
    await runDecisionInbox(runner, input({ twoWayOn: false }));

    expect(inboxItemOf).toHaveBeenCalledWith(expect.anything(), false);
  });

  it("hands the charter matcher flag to the route of each brief while it is on", async () => {
    await runDecisionInbox(runner, input({ charterOn: true }));

    expect(inboxItemOf).toHaveBeenNthCalledWith(1, DECISION_2300, false, true);
  });

  it("passes the counter flag to the renderer as the caller set it, so the counter line shows only when it is on", async () => {
    await runDecisionInbox(runner, input({ counterOn: true }));

    expect(renderInbox).toHaveBeenCalledWith(
      expect.objectContaining({ counterOn: true }),
    );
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
            counter: { kind: "none" },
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
          counter: { kind: "none" },
        },
      ],
      counterOn: false,
      withheld: 0,
    });
  });
});

describe("runDecisionInbox takes the digest window from the owner-items issue", () => {
  it("reads the owner-items issue through readIssue, and starts the window from its owner comments", async () => {
    vi.mocked(readIssue).mockResolvedValue({
      title: "Owner items",
      comments: [OWNER_COMMENT],
    });

    await runDecisionInbox(runner, input());

    expect(readIssue).toHaveBeenCalledWith(
      runner,
      expect.objectContaining({ repo: REPO, cwd: CWD }),
      1923,
    );
    expect(digestWindowStart).toHaveBeenCalledWith([OWNER_COMMENT], OWNER, NOW);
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
  it("makes no runner call of its own: its reads go through the domain's reads, and its only write is the block writer", async () => {
    await runDecisionInbox(runner, input());

    expect(run).not.toHaveBeenCalled();
    expect(openDecisions).toHaveBeenCalledWith(
      runner,
      expect.anything(),
      expect.anything(),
      undefined,
    );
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
