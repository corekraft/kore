import { beforeEach, describe, expect, it, vi } from "vitest";
import { readGraphIssues } from "../plan/index.js";
import type { Runner } from "../runtime/index.js";
import { digestWindowStart, windowDigest } from "./inbox-digest.js";
import { openDecisions, readIssue } from "./inbox-open.js";
import { boardItemsOf, runPagesOf } from "./inbox-pages.js";
import { renderInbox, shorterInboxOf } from "./inbox-render.js";
import { SINCE, digestOf, graph, input } from "./inbox-support.js";
import { runDecisionInbox } from "./inbox.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";

vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("./inbox-open.js", () => ({
  openDecisions: vi.fn(),
  readIssue: vi.fn(),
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
vi.mock("./inbox-pages.js", () => ({
  boardItemsOf: vi.fn(),
  incompleteLineOf: vi.fn(),
  incompleteOf: vi.fn(() => []),
  runPagesOf: vi.fn(),
  unreadableLineOf: vi.fn(),
  withheldLineOf: vi.fn(),
}));
vi.mock("./issue-blocks-write.js", () => ({
  writeIssueBlocks: vi.fn(),
}));

const runner: Runner = { run: vi.fn() } as unknown as Runner;
const BOARD = { items: [], checks: [], withheld: [], unreadable: [] };
const SUMMARY = {
  checks: [],
  withheld: [2302],
  incomplete: [2300],
  wouldWithhold: [],
};

beforeEach(() => {
  vi.mocked(readGraphIssues).mockResolvedValue(graph());
  vi.mocked(openDecisions).mockResolvedValue({ open: [], held: [] });
  vi.mocked(readIssue).mockResolvedValue({ title: "Owner", comments: [] });
  vi.mocked(digestWindowStart).mockReturnValue(SINCE);
  vi.mocked(windowDigest).mockResolvedValue(digestOf("DIGEST TEXT"));
  vi.mocked(renderInbox).mockReturnValue("ROWS");
  vi.mocked(shorterInboxOf).mockReturnValue([]);
  vi.mocked(boardItemsOf).mockResolvedValue(BOARD as never);
  vi.mocked(runPagesOf).mockReturnValue(SUMMARY);
  vi.mocked(writeIssueBlocks).mockResolvedValue({ ok: true, body: "written" });
});

describe("what a run with page reads carries for the command", () => {
  it("puts the page summary of the board, the flag, the graph and the held briefs on the run", async () => {
    const outcome = await runDecisionInbox(
      runner,
      input({ pageState: vi.fn(), pageGateOn: true }),
    );

    expect(outcome).toMatchObject({ run: SUMMARY });
    expect(runPagesOf).toHaveBeenCalledWith(BOARD, true, graph(), []);
  });

  it("carries none of it when no page was read", async () => {
    const outcome = await runDecisionInbox(runner, input({}));

    expect(outcome.ok && Object.keys(outcome.run).sort()).toEqual([
      "digest",
      "held",
      "inbox",
      "since",
      "written",
    ]);
  });
});
