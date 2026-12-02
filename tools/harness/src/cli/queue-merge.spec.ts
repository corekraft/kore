import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  planMergeQueue,
  runMergeQueue,
  type MergeQueueActions,
  type MergeQueuePlan,
  type MergeQueueRun,
  type QueueStep,
} from "../queue/index.js";
import { queueMergeCommand as queueMerge } from "./queue-merge.js";
import { fakeContext } from "./command-support.js";
import { QueueError } from "./queue-error.js";
import { repoName } from "./queue-gh.js";
import { dispatchFull, runFullSuites } from "./queue-merge-full.js";
import { readMergeQueue } from "./queue-merge-read.js";

// The reads, the planner, the run and judge merge are each another unit's (ADR 0098): this spec
// fixes what each returns and checks what the command asks of each, and that every write goes
// through the run's two actions. Nothing here touches GitHub or merges anything.
vi.mock("../queue/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  planMergeQueue: vi.fn(),
  runMergeQueue: vi.fn(),
}));
vi.mock("./queue-merge-read.js", () => ({ readMergeQueue: vi.fn() }));
// The full suites are another unit's (#2238): this spec fixes what the step returns and what the land waits for.
vi.mock("./queue-merge-full.js", () => ({
  runFullSuites: vi.fn(),
  dispatchFull: vi.fn(),
}));
vi.mock("./queue-gh.js", () => ({ repoName: vi.fn() }));
// judge merge's run is the land: a hoisted fake, so the spec can read it without naming a method.
const judgeRun = vi.hoisted(() =>
  vi.fn((_context: CommandContext) => Promise.resolve(0)),
);
vi.mock("./judge-merge-commands.js", () => ({
  mergeCommand: { summary: "merge", run: judgeRun },
}));

const LANDS: QueueStep = {
  pr: 7,
  action: "land",
  reason: "approved, current, and proven at the head",
};
const BEHIND: QueueStep = {
  pr: 9,
  action: "merge-main",
  reason: "behind main",
};
const HEAD = "a".repeat(40);
const PLAN: MergeQueuePlan = { steps: [LANDS, BEHIND], landing: 7 };
const RUN: MergeQueueRun = {
  steps: [
    { ...LANDS, outcome: "landed" },
    { ...BEHIND, outcome: "not-run" },
  ],
  landed: 7,
};

/** The command's context, with its output captured and its gh runner a fake. */
function setup(options: Record<string, string | boolean> = {}, json = false) {
  const base = fakeContext({ json, options });
  const run = vi.fn<Runner["run"]>(() =>
    Promise.resolve({ code: 0, stdout: "", stderr: "" }),
  );
  const context: CommandContext = {
    ...base.context,
    deps: { ...base.deps, runner: { run } },
  };
  return { context, run, out: base.out, err: base.err };
}

/** The actions the command handed the run, which the spec then drives as the run would. */
function actionsOf(): MergeQueueActions {
  const call = vi.mocked(runMergeQueue).mock.calls[0];
  if (call === undefined) {
    throw new Error("runMergeQueue was not called");
  }
  return call[1];
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repoName).mockResolvedValue("o/r");
  vi.mocked(readMergeQueue).mockResolvedValue({
    prs: [
      {
        number: 7,
        head: HEAD,
        approved: true,
        behindMain: false,
        evidenceHead: HEAD,
        issue: 2238,
        readyExceptCoverage: false,
        fullRunInFlight: false,
      },
    ],
    priorities: new Map(),
    ranked: false,
  });
  vi.mocked(planMergeQueue).mockReturnValue(PLAN);
  vi.mocked(runMergeQueue).mockResolvedValue(RUN);
  vi.mocked(runFullSuites).mockResolvedValue({ ok: true });
  vi.mocked(dispatchFull).mockResolvedValue({ ok: true });
  vi.mocked(judgeRun).mockResolvedValue(0);
});

/** The planned step that dispatches the full job for PR #3, which is ready except coverage. */
const DISPATCH: QueueStep = {
  pr: 3,
  action: "dispatch-full",
  reason:
    "CI, scan, principles review and kore/evidence pass and coverage is missing: dispatch full.yml's full job for the head",
};

describe("queue merge, full dispatch step (#2940)", () => {
  it("shows the dispatch step in the dry run, and dispatches nothing", async () => {
    vi.mocked(planMergeQueue).mockReturnValue({
      steps: [DISPATCH],
      landing: undefined,
    });
    const { context, out } = setup({ "dry-run": true });
    expect(await queueMerge.run(context)).toBe(0);
    expect(out()).toContain(
      "#3 dispatch-full: CI, scan, principles review and kore/evidence pass and coverage is missing: dispatch full.yml's full job for the head",
    );
    expect(dispatchFull).not.toHaveBeenCalled();
    expect(runMergeQueue).not.toHaveBeenCalled();
  });

  it("dispatches the full job for the head the plan read, through the dispatch action", async () => {
    const { context } = setup();
    await queueMerge.run(context);
    expect(await actionsOf().dispatchFull(7)).toEqual({ ok: true });
    expect(dispatchFull).toHaveBeenCalledWith(
      expect.objectContaining({ root: expect.any(String), repo: "o/r" }),
      7,
      HEAD,
    );
  });

  it("reports a dispatch that ran as full dispatched", async () => {
    vi.mocked(runMergeQueue).mockResolvedValue({
      steps: [{ ...DISPATCH, outcome: "full-dispatched" }],
    });
    const { context, out } = setup();
    expect(await queueMerge.run(context)).toBe(0);
    expect(out()).toContain("#3 full dispatched:");
    expect(out()).toContain("nothing landed");
  });
});

describe("queue merge, dry run", () => {
  it("prints the plan and writes nothing: no run, no update, no land", async () => {
    const { context, run, out } = setup({ "dry-run": true });
    expect(await queueMerge.run(context)).toBe(0);
    expect(runMergeQueue).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    expect(judgeRun).not.toHaveBeenCalled();
    expect(out()).toContain("#7 land:");
    expect(out()).toContain("dry run");
  });

  it("prints the plan as JSON with the dry-run flag set", async () => {
    const { context, out } = setup({ "dry-run": true }, true);
    await queueMerge.run(context);
    expect(JSON.parse(out())).toEqual({
      dryRun: true,
      landing: 7,
      steps: PLAN.steps,
    });
  });
});

describe("queue merge, real run", () => {
  it("runs the plan with the writes as its actions, and reports what landed", async () => {
    const { context, out } = setup();
    expect(await queueMerge.run(context)).toBe(0);
    expect(runMergeQueue).toHaveBeenCalledWith(PLAN, expect.any(Object));
    expect(out()).toContain("landed #7");
  });

  it("brings a behind pull request up to main with gh pr update-branch, and nothing else", async () => {
    const { context, run } = setup();
    await queueMerge.run(context);
    expect(await actionsOf().updateBranch(9)).toEqual({ ok: true });
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "update-branch", "9", "--repo", "o/r"],
      { cwd: "/repo" },
    );
    expect(judgeRun).not.toHaveBeenCalled();
  });

  it("lands only through judge merge for that pull request, never gh pr merge", async () => {
    const { context, run } = setup();
    await queueMerge.run(context);
    expect(await actionsOf().land(7)).toEqual({ ok: true });
    expect(judgeRun).toHaveBeenCalledWith(
      expect.objectContaining({ operand: "7", json: false }),
    );
    expect(run).not.toHaveBeenCalledWith(
      "gh",
      expect.arrayContaining(["merge"]),
      expect.anything(),
    );
  });
});

describe("queue merge, a landing waits for the full suites", () => {
  it("runs the full suites on the planned head before judge merge, and lands only after they pass", async () => {
    const { context } = setup();
    await queueMerge.run(context);
    expect(await actionsOf().land(7)).toEqual({ ok: true });
    expect(runFullSuites).toHaveBeenCalledWith(
      { context: expect.any(Object), root: "/repo", repo: "o/r" },
      7,
      HEAD,
    );
    expect(vi.mocked(runFullSuites).mock.invocationCallOrder[0]).toBeLessThan(
      judgeRun.mock.invocationCallOrder[0] ?? Infinity,
    );
  });

  it("refuses to land, and never runs judge merge, when the full suites refuse", async () => {
    const { context } = setup();
    await queueMerge.run(context);
    vi.mocked(runFullSuites).mockResolvedValueOnce({
      ok: false,
      error: "the full suites failed on PR #7 at aaaaaaa.",
    });
    expect(await actionsOf().land(7)).toEqual({
      ok: false,
      error: "the full suites failed on PR #7 at aaaaaaa.",
    });
    expect(judgeRun).not.toHaveBeenCalled();
  });

  it("refuses a pull request the read gave no planned head, without dispatching anything", async () => {
    const { context } = setup();
    await queueMerge.run(context);
    const result = await actionsOf().land(9);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("no planned head"),
    });
    expect(runFullSuites).not.toHaveBeenCalled();
    expect(judgeRun).not.toHaveBeenCalled();
  });
});

describe("queue merge, a failed land", () => {
  it("keeps judge merge's own refusal as the error of a failed land", async () => {
    const { context } = setup();
    await queueMerge.run(context);
    vi.mocked(judgeRun).mockImplementationOnce(async (judge) => {
      judge.deps.stderr("PR #7 was not merged: its branch is behind main.\n");
      return 1;
    });
    expect(await actionsOf().land(7)).toEqual({
      ok: false,
      error: "PR #7 was not merged: its branch is behind main.",
    });
  });

  it("names the pull request and error, and exits 1, when the run stops on a failed land", async () => {
    vi.mocked(runMergeQueue).mockResolvedValueOnce({
      steps: [{ ...LANDS, outcome: "failed" }],
      failed: {
        pr: 7,
        error: "PR #7 was not merged: the precheck did not pass.",
      },
    });
    const { context, err, out } = setup();
    expect(await queueMerge.run(context)).toBe(1);
    expect(err()).toContain("queue merge stopped at PR #7");
    expect(err()).toContain("the precheck did not pass.");
    expect(out()).toContain("#7 failed");
  });
});

describe("queue merge, a failed branch update names its next step", () => {
  /** Runs the command, then has gh fail the next update-branch with this stderr; returns the error. */
  async function updateError(stderr: string): Promise<string> {
    const { context, run } = setup();
    await queueMerge.run(context);
    run.mockResolvedValueOnce({ code: 1, stdout: "", stderr });
    const result = await actionsOf().updateBranch(9);
    if (result.ok) {
      throw new Error("the update was expected to fail");
    }
    return result.error;
  }

  it("names the conflict and the next step, never gh auth status, when main cannot merge in", async () => {
    const error = await updateError("merge conflict between base and head\n");
    expect(error).toContain("PR #9");
    expect(error).toContain("conflicts with main");
    expect(error).toContain("never rebase");
    expect(error).toContain("remove its approval");
    expect(error).not.toContain("gh auth status");
  });

  it("suggests gh auth status for an authentication failure", async () => {
    const error = await updateError("HTTP 401: Bad credentials\n");
    expect(error).toContain("PR #9");
    expect(error).toContain("gh auth status");
  });

  it("names gh's own error and says to rerun, for any other failure", async () => {
    const error = await updateError("network unreachable\n");
    expect(error).toContain("PR #9");
    expect(error).toContain("network unreachable");
    expect(error).toContain("rerun");
    expect(error).not.toContain("gh auth status");
  });
});

describe("queue merge, refusals", () => {
  it("names a read that fails and exits 1, with nothing written", async () => {
    vi.mocked(readMergeQueue).mockRejectedValueOnce(
      new QueueError("gh returned unreadable PR list; rerun the command."),
    );
    const { context, run, err } = setup();
    expect(await queueMerge.run(context)).toBe(1);
    expect(err()).toContain("gh returned unreadable PR list");
    expect(run).not.toHaveBeenCalled();
  });
});
