import { beforeEach, describe, expect, it, vi } from "vitest";
import { BranchReview } from "../judge/index.js";
import type { Ledger } from "../ledger/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";
import { FakeTerminals, type Terminals } from "../terminal/index.js";
import {
  endOnHc,
  terminalsFor,
  type SessionRegistry,
} from "../session/index.js";
import { fakeContext, fakeLedger } from "./command-support.js";
import { openJudgeLedger } from "./judge-shared.js";
import { branchReviewPorts } from "./review-run-io.js";

vi.mock("./review-gh.js", () => ({ ghReviewIo: vi.fn() }));
vi.mock("./review-delta-flag.js", () => ({ reviewDeltaOn: vi.fn() }));
vi.mock("./judge-shared.js", () => ({
  openJudgeLedger: vi.fn<(context: CommandContext) => Promise<Ledger>>(),
}));
vi.mock("../session/index.js", () => ({
  briefArgs: vi.fn(() => Promise.resolve(["--brief", "BRIEF"])),
  terminalsFor: vi.fn<(deps: unknown) => Terminals>(),
  endOnHc: vi.fn<(...args: unknown[]) => Promise<string>>(),
  SessionRegistry: { open: vi.fn<() => Promise<SessionRegistry>>() },
}));

const HEAD = "b".repeat(40);
const WORKTREE = "/repo/.claude/worktrees/writer";
const DONE_SUMMARY = "Clean.\nVERDICT: none\nEND VERDICT";

let run: ReturnType<typeof vi.fn<Runner["run"]>>;
let record: ReturnType<typeof fakeLedger>["write"];
let context: CommandContext;

function reviewerSettlesDone(): void {
  run.mockImplementation((command, args) => {
    if (command === "git" && args[0] === "rev-parse") {
      return Promise.resolve({ stdout: `${HEAD}\n`, stderr: "", code: 0 });
    }
    if (command === "git") {
      return Promise.resolve({ stdout: "DIFF\n", stderr: "", code: 0 });
    }
    const stdout = args.includes("wait")
      ? JSON.stringify({
          name: "branch-bbbbbbbbbbbb-reviewer",
          model: "claude-sonnet-5-5",
          outcome: "done",
          summary: DONE_SUMMARY,
          seq: 1,
        })
      : "";
    return Promise.resolve({ stdout, stderr: "", code: 0 });
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  run = vi.fn<Runner["run"]>();
  const ledger = fakeLedger();
  record = ledger.write;
  vi.mocked(openJudgeLedger).mockResolvedValue(ledger.ledger);
  vi.mocked(terminalsFor).mockReturnValue(new FakeTerminals());
  vi.mocked(endOnHc).mockResolvedValue("ended");
  const base = fakeContext();
  context = {
    ...base.context,
    deps: { ...base.deps, runner: { run } },
  };
});

describe("a branch review settles on the reviewer's report wherever it was written", () => {
  it("settles a reviewer that reports done in its worktree with its verdict, not blocked, and records review.run for the branch", async () => {
    reviewerSettlesDone();

    const done = await new BranchReview(
      await branchReviewPorts(context, "HEAD", WORKTREE),
    ).run();

    expect(done).toEqual({ head: HEAD, verdict: "none", findings: [] });
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "review.run",
        label: `branch:${HEAD}`,
        findings: 0,
      }),
    );
  });

  it("spawns and waits the reviewer in the worktree it reviews, so its report is read where it was written", async () => {
    reviewerSettlesDone();

    await new BranchReview(
      await branchReviewPorts(context, "HEAD", WORKTREE),
    ).run();

    const sessionCalls = run.mock.calls.filter(([, args]) =>
      args.includes("session"),
    );
    expect(sessionCalls.length).toBeGreaterThanOrEqual(2);
    for (const [, , options] of sessionCalls) {
      expect(options).toEqual({ cwd: WORKTREE });
    }
  });
});
