import { beforeEach, describe, expect, it, vi } from "vitest";
import { GraphReadError, readGraphIssues } from "../plan/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { Runner, RunResult } from "../runtime/index.js";
import { digestWindowStart, windowDigest } from "./inbox-digest.js";
import { inboxItemOf } from "./inbox-route.js";
import { renderInbox } from "./inbox-render.js";
import { runDecisionInbox } from "./inbox.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";
import { digestOf, graph, input, issueJson } from "./inbox-support.js";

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

const OK_READ: RunResult = {
  stdout: issueJson("Title", []),
  stderr: "",
  code: 0,
};

beforeEach(() => {
  run.mockReset();
  run.mockResolvedValue(OK_READ);
  vi.mocked(readGraphIssues).mockReset();
  vi.mocked(readGraphIssues).mockResolvedValue(graph());
  vi.mocked(unblockInputOf).mockReset();
  vi.mocked(unblockInputOf).mockReturnValue({
    edges: [],
    open: new Set<number>(),
  });
  vi.mocked(unblockOf).mockReset();
  vi.mocked(unblockOf).mockReturnValue({
    dependents: new Set<number>(),
    ready: new Set<number>(),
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

  it("names the issue and the next step when a read fails, and writes nothing", async () => {
    run.mockResolvedValueOnce({ stdout: "", stderr: "boom\n", code: 1 });

    const outcome = await runDecisionInbox(runner, input());

    expect(outcome).toEqual({
      ok: false,
      error:
        "gh issue view failed for issue #2300: boom. Check gh auth status and the issue number, then rerun the decision inbox.",
    });
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });

  it("names the issue when a read returns output it cannot read", async () => {
    run.mockResolvedValueOnce({ stdout: "not json", stderr: "", code: 0 });

    const outcome = await runDecisionInbox(runner, input());

    expect(outcome).toEqual({
      ok: false,
      error:
        "gh returned output for issue #2300 that the decision inbox cannot read as its title and comments; rerun the decision inbox, and if it repeats, check the issue with gh issue view 2300.",
    });
  });

  it("names the issue when an open decision has no creation time, since its age cannot be shown", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([
      {
        number: 2301,
        state: "open",
        labels: ["shape:decision"],
        body: "HOLD-2301",
        blockedBy: [],
      },
    ]);

    const outcome = await runDecisionInbox(runner, input());

    expect(outcome).toEqual({
      ok: false,
      error:
        "Issue #2301 has no creation time from GitHub, so its age cannot be shown. Rerun the decision inbox; if it repeats, check the issue with gh issue view 2301.",
    });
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
