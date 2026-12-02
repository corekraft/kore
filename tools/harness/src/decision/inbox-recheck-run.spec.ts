import { beforeEach, describe, expect, it, vi } from "vitest";
import { readGraphIssues } from "../plan/index.js";
import type { Runner } from "../runtime/index.js";
import { digestWindowStart, windowDigest } from "./inbox-digest.js";
import { mainHeadOf, type HeldBrief } from "./inbox-recheck.js";
import { openDecisions, readIssue } from "./inbox-open.js";
import { inboxItemOf } from "./inbox-route.js";
import { renderInbox } from "./inbox-render.js";
import { runDecisionInbox } from "./inbox.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";
import {
  CWD,
  DECISION_2300,
  DECISION_2301,
  REPO,
  SINCE,
  digestOf,
  graph,
  input,
} from "./inbox-support.js";

// The run is the unit, as in inbox.spec.ts: its reads, the re-check's main head and its block write are mocked.
// This spec covers what the run does with the re-check's answers: which main it passes to the open-decision read,
// which briefs it lists and holds, and what it refuses. The re-check's own checks are inbox-recheck.spec.ts's, and
// the open-decision read's holding is inbox-open.spec.ts's.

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
vi.mock("./inbox-recheck.js", () => ({
  mainHeadOf: vi.fn(),
}));

const run = vi.fn<Runner["run"]>();
const runner: Runner = { run };

const MAIN_SHA = "b".repeat(40);
const HELD_2300: HeldBrief = {
  issue: 2300,
  researcher: "researcher ada",
  checkedAgainst: "a".repeat(40),
  main: MAIN_SHA,
};

beforeEach(() => {
  run.mockReset();
  vi.mocked(readGraphIssues).mockReset();
  vi.mocked(readGraphIssues).mockResolvedValue(graph());
  vi.mocked(openDecisions).mockReset();
  vi.mocked(openDecisions).mockImplementation(
    async (_runner, _where, _graph, main) =>
      main === undefined
        ? { open: [DECISION_2300, DECISION_2301], held: [] }
        : { open: [DECISION_2301], held: [HELD_2300] },
  );
  vi.mocked(readIssue).mockReset();
  vi.mocked(readIssue).mockResolvedValue({
    title: "Owner items",
    comments: [],
  });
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
  vi.mocked(renderInbox).mockReset();
  vi.mocked(renderInbox).mockReturnValue("INBOX TEXT");
  vi.mocked(writeIssueBlocks).mockReset();
  vi.mocked(writeIssueBlocks).mockResolvedValue({ ok: true, body: "written" });
  vi.mocked(mainHeadOf).mockReset();
  vi.mocked(mainHeadOf).mockResolvedValue({ ok: true, value: MAIN_SHA });
});

describe("runDecisionInbox holds a stale brief out of the owner's list when the re-check is on", () => {
  it("reads main's head, passes it to the open-decision read, and lists only the briefs that read returns", async () => {
    await runDecisionInbox(runner, input({ recheckOn: true }));

    expect(mainHeadOf).toHaveBeenCalledWith(runner, REPO, CWD);
    expect(openDecisions).toHaveBeenCalledWith(
      runner,
      expect.objectContaining({ repo: REPO, cwd: CWD }),
      graph(),
      MAIN_SHA,
    );
    expect(renderInbox).toHaveBeenCalledWith({
      today: "2026-11-30",
      items: [expect.objectContaining({ issue: 2301 })],
      counterOn: false,
    });
  });

  it("returns the held brief with its researcher and commits, and still writes the inbox", async () => {
    const outcome = await runDecisionInbox(runner, input({ recheckOn: true }));

    expect(outcome).toEqual({
      ok: true,
      run: {
        since: SINCE,
        inbox: "INBOX TEXT",
        digest: digestOf("DIGEST TEXT"),
        held: [HELD_2300],
        written: true,
      },
    });
    expect(writeIssueBlocks).toHaveBeenCalledTimes(1);
  });
});

describe("runDecisionInbox holds nothing and reads no main head when the re-check is off", () => {
  it("lists every open brief, and makes no main read", async () => {
    const outcome = await runDecisionInbox(runner, input({ recheckOn: false }));

    expect(mainHeadOf).not.toHaveBeenCalled();
    expect(openDecisions).toHaveBeenCalledWith(
      runner,
      expect.anything(),
      graph(),
      undefined,
    );
    expect(renderInbox).toHaveBeenCalledWith({
      today: "2026-11-30",
      items: [
        expect.objectContaining({ issue: 2300 }),
        expect.objectContaining({ issue: 2301 }),
      ],
      counterOn: false,
    });
    expect(outcome).toMatchObject({ ok: true, run: { held: [] } });
  });
});

describe("runDecisionInbox refuses with nothing written when the re-check cannot read", () => {
  it("refuses when main's head cannot be read, and writes no block", async () => {
    const refusal =
      "gh api failed to read main's head commit: HTTP 401. Check gh auth status and the repository, then rerun the decision inbox.";
    vi.mocked(mainHeadOf).mockResolvedValue({ ok: false, error: refusal });

    const outcome = await runDecisionInbox(runner, input({ recheckOn: true }));

    expect(outcome).toEqual({ ok: false, error: refusal });
    expect(openDecisions).not.toHaveBeenCalled();
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });

  it("refuses when a brief's Resume state cannot be read, and writes no block", async () => {
    const refusal =
      "Brief #2301: its Resume state cannot be read. The Resume comment 9 cannot be read. Rewrite it with `harness plan resume write --issue <n>`, which replaces it in place.";
    vi.mocked(openDecisions).mockResolvedValue(refusal);

    const outcome = await runDecisionInbox(runner, input({ recheckOn: true }));

    expect(outcome).toEqual({ ok: false, error: refusal });
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });
});
