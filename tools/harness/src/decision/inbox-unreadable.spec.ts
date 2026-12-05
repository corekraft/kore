import { beforeEach, describe, expect, it, vi } from "vitest";
import { readGraphIssues } from "../plan/index.js";
import type { Runner } from "../runtime/index.js";
import { digestWindowStart, windowDigest } from "./inbox-digest.js";
import { openDecisions, readIssue } from "./inbox-open.js";
import { inboxItemOf } from "./inbox-route.js";
import { numbersInboxOf, renderInbox, shorterInboxOf } from "./inbox-render.js";
import { runDecisionInbox } from "./inbox.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";
import {
  DECISION_2300,
  DECISION_2301,
  SINCE,
  digestOf,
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

beforeEach(() => {
  run.mockReset();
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
  vi.mocked(inboxItemOf).mockReset();
  vi.mocked(inboxItemOf).mockReturnValue(undefined);
  vi.mocked(digestWindowStart).mockReset();
  vi.mocked(digestWindowStart).mockReturnValue(SINCE);
  vi.mocked(windowDigest).mockReset();
  vi.mocked(windowDigest).mockResolvedValue(digestOf("DIGEST TEXT"));
  vi.mocked(renderInbox).mockReset();
  vi.mocked(renderInbox).mockReturnValue("INBOX TEXT");
  vi.mocked(shorterInboxOf).mockReset();
  vi.mocked(shorterInboxOf).mockReturnValue([]);
  vi.mocked(numbersInboxOf).mockReturnValue("NUMBERS");
  vi.mocked(writeIssueBlocks).mockReset();
  vi.mocked(writeIssueBlocks).mockResolvedValue({ ok: true, body: "written" });
});

describe("runDecisionInbox hands the unreadable verdict flag to each route", () => {
  it("hands the flag to the route of each brief, after the charter flag, while it is on", async () => {
    await runDecisionInbox(
      runner,
      input({ charterOn: false, unreadableOn: true }),
    );

    expect(inboxItemOf).toHaveBeenNthCalledWith(
      1,
      DECISION_2300,
      false,
      false,
      true,
    );
  });

  it("keeps the call main makes while the flag is off", async () => {
    await runDecisionInbox(runner, input({ charterOn: true }));

    expect(inboxItemOf).toHaveBeenNthCalledWith(1, DECISION_2300, false, true);
  });
});
