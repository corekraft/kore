import { beforeEach, describe, expect, it, vi } from "vitest";
import { GraphReadError, readGraphIssues } from "../plan/index.js";
import type { Runner } from "../runtime/index.js";
import { digestWindowStart, windowDigest } from "./inbox-digest.js";
import { openDecisions, readIssue } from "./inbox-open.js";
import { inboxItemOf } from "./inbox-route.js";
import { renderInbox } from "./inbox-render.js";
import { runDecisionInbox } from "./inbox.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";
import { digestOf, graph, input } from "./inbox-support.js";

// The run is the unit, as in inbox.spec.ts: its reads are mocked, so each test asserts what the run returns and
// writes when a read refuses. The reads' own messages are their specs' (inbox-open.spec.ts).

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
  vi.mocked(openDecisions).mockResolvedValue({ open: [], held: [] });
  vi.mocked(readIssue).mockReset();
  vi.mocked(readIssue).mockResolvedValue({
    title: "Owner items",
    comments: [],
  });
  vi.mocked(inboxItemOf).mockReset();
  vi.mocked(inboxItemOf).mockReturnValue(undefined);
  vi.mocked(digestWindowStart).mockReset();
  vi.mocked(digestWindowStart).mockReturnValue("2026-11-23");
  vi.mocked(windowDigest).mockReset();
  vi.mocked(windowDigest).mockResolvedValue(digestOf("DIGEST TEXT"));
  vi.mocked(renderInbox).mockReset();
  vi.mocked(renderInbox).mockReturnValue("INBOX TEXT");
  vi.mocked(writeIssueBlocks).mockReset();
  vi.mocked(writeIssueBlocks).mockResolvedValue({ ok: true, body: "written" });
});

describe("runDecisionInbox refuses a time it cannot count from, with nothing read or written", () => {
  it("refuses a time that is not ISO 8601, naming the time and the fix", async () => {
    const outcome = await runDecisionInbox(
      runner,
      input({ now: "not-a-time" }),
    );

    expect(outcome).toEqual({
      ok: false,
      error:
        'The inbox time "not-a-time" is not an ISO 8601 time, so the digest window and the ages cannot be counted. Pass the current time, such as new Date().toISOString(), then rerun.',
    });
    expect(run).not.toHaveBeenCalled();
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });
});

describe("runDecisionInbox stops at a read it cannot finish, and names the next step", () => {
  it("returns a graph read error's own message, which already names what to fix", async () => {
    vi.mocked(readGraphIssues).mockRejectedValue(
      new GraphReadError(
        "gh returned an unreadable answer for the open issues; rerun the command.",
      ),
    );

    const outcome = await runDecisionInbox(runner, input());

    expect(outcome).toEqual({
      ok: false,
      error:
        "gh returned an unreadable answer for the open issues; rerun the command.",
    });
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });

  it("rethrows an error that is not a graph read error", async () => {
    vi.mocked(readGraphIssues).mockRejectedValue(new Error("unexpected"));

    await expect(runDecisionInbox(runner, input())).rejects.toThrow(
      "unexpected",
    );
  });

  it("returns the open-decisions read's refusal as its message, and writes nothing", async () => {
    const refusal =
      "Issue #2301 has no creation time from GitHub, so its age cannot be shown. Rerun the decision inbox; if it repeats, check the issue with gh issue view 2301.";
    vi.mocked(openDecisions).mockResolvedValue(refusal);

    const outcome = await runDecisionInbox(runner, input());

    expect(outcome).toEqual({ ok: false, error: refusal });
    expect(renderInbox).not.toHaveBeenCalled();
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });

  it("returns the owner-items read's refusal, which names the issue and the fix, and writes nothing", async () => {
    const refusal =
      "gh issue view failed for issue #1923: boom. Check gh auth status and the issue number, then rerun the decision inbox.";
    vi.mocked(readIssue).mockResolvedValue(refusal);

    const outcome = await runDecisionInbox(runner, input());

    expect(outcome).toEqual({ ok: false, error: refusal });
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });
});

describe("runDecisionInbox stops when the digest cannot be built, and writes nothing", () => {
  it("returns the digest's refusal as its message, and writes nothing", async () => {
    vi.mocked(windowDigest).mockResolvedValue(
      "gh api could not read the status; rerun.",
    );

    const outcome = await runDecisionInbox(runner, input());

    expect(outcome).toEqual({
      ok: false,
      error: "gh api could not read the status; rerun.",
    });
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });
});
