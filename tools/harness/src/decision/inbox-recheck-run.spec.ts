import { beforeEach, describe, expect, it, vi } from "vitest";
import { readGraphIssues } from "../plan/index.js";
import { unblockInputOf, unblockOf } from "../queue/index.js";
import type { Runner } from "../runtime/index.js";
import { digestWindowStart, windowDigest } from "./inbox-digest.js";
import { inboxItemOf } from "./inbox-route.js";
import { renderInbox } from "./inbox-render.js";
import { briefRecheck, mainHeadOf, type HeldBrief } from "./inbox-recheck.js";
import { runDecisionInbox } from "./inbox.js";
import { writeIssueBlocks } from "./issue-blocks-write.js";
import {
  CWD,
  REPO,
  SINCE,
  digestOf,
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
vi.mock("./inbox-recheck.js", () => ({
  briefRecheck: vi.fn(),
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
  run.mockResolvedValue({
    stdout: issueJson("Title", []),
    stderr: "",
    code: 0,
  });
  vi.mocked(readGraphIssues).mockReset();
  vi.mocked(readGraphIssues).mockResolvedValue(graph());
  vi.mocked(unblockInputOf).mockReset();
  vi.mocked(unblockInputOf).mockReturnValue({
    edges: [],
    open: new Set<number>(),
  });
  vi.mocked(unblockOf).mockReset();
  vi.mocked(unblockOf).mockImplementation(() => ({
    dependents: new Set<number>(),
    ready: new Set<number>(),
  }));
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
  vi.mocked(renderInbox).mockReset();
  vi.mocked(renderInbox).mockReturnValue("INBOX TEXT");
  vi.mocked(writeIssueBlocks).mockReset();
  vi.mocked(writeIssueBlocks).mockResolvedValue({ ok: true, body: "written" });
  vi.mocked(mainHeadOf).mockReset();
  vi.mocked(mainHeadOf).mockResolvedValue({ ok: true, value: MAIN_SHA });
  vi.mocked(briefRecheck).mockReset();
  vi.mocked(briefRecheck).mockImplementation(async (issue) => ({
    ok: true,
    value: issue === 2300 ? HELD_2300 : undefined,
  }));
});

describe("runDecisionInbox holds a stale brief out of the owner's list when the re-check is on", () => {
  it("checks each open brief against main, and lists only the current one", async () => {
    await runDecisionInbox(runner, input({ recheckOn: true }));

    expect(mainHeadOf).toHaveBeenCalledWith(runner, REPO, CWD);
    expect(briefRecheck).toHaveBeenCalledWith(
      2300,
      expect.any(Array),
      MAIN_SHA,
    );
    expect(briefRecheck).toHaveBeenCalledWith(
      2301,
      expect.any(Array),
      MAIN_SHA,
    );
    expect(renderInbox).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [expect.objectContaining({ issue: 2301 })],
      }),
    );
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
  it("lists every open brief, and makes no main or Resume read", async () => {
    const outcome = await runDecisionInbox(runner, input({ recheckOn: false }));

    expect(mainHeadOf).not.toHaveBeenCalled();
    expect(briefRecheck).not.toHaveBeenCalled();
    expect(renderInbox).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [
          expect.objectContaining({ issue: 2300 }),
          expect.objectContaining({ issue: 2301 }),
        ],
      }),
    );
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
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });

  it("refuses when a brief's Resume state cannot be read, and writes no block", async () => {
    const refusal =
      "Brief #2301: its Resume state cannot be read. The Resume comment 9 cannot be read. Rewrite it with `harness plan resume write --issue <n>`, which replaces it in place.";
    vi.mocked(briefRecheck).mockImplementation(async (issue) =>
      issue === 2301
        ? { ok: false, error: refusal }
        : { ok: true, value: undefined },
    );

    const outcome = await runDecisionInbox(runner, input({ recheckOn: true }));

    expect(outcome).toEqual({ ok: false, error: refusal });
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });
});
