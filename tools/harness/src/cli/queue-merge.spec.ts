import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps, CommandContext } from "../runtime/index.js";
import {
  planMergeQueue,
  runMergeQueue,
  type MergeQueueActions,
  type MergeQueuePlan,
  type MergeQueueRun,
} from "../queue/index.js";
import { queueMergeCommand as queueMerge } from "./queue-merge.js";
import { QueueError } from "./queue-error.js";
import { repoName } from "./queue-gh.js";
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
vi.mock("./queue-gh.js", () => ({ repoName: vi.fn() }));
// judge merge's run is the land: a hoisted fake, so the spec can read it without naming a method.
const judgeRun = vi.hoisted(() =>
  vi.fn((_context: CommandContext) => Promise.resolve(0)),
);
vi.mock("./judge-merge-commands.js", () => ({
  mergeCommand: { summary: "merge", run: judgeRun },
}));

const PLAN: MergeQueuePlan = {
  steps: [
    {
      pr: 7,
      action: "land",
      reason: "approved, current, and proven at the head",
    },
    { pr: 9, action: "merge-main", reason: "behind main" },
  ],
  landing: 7,
};

/** The command's context, with its output captured and its gh runner a fake. */
function setup(options: Record<string, string | boolean> = {}, json = false) {
  const out: string[] = [];
  const err: string[] = [];
  const run = vi.fn(() => Promise.resolve({ code: 0, stdout: "", stderr: "" }));
  const deps = {
    runner: { run },
    root: () => Promise.resolve("/repo"),
    stdout: (text: string) => out.push(text),
    stderr: (text: string) => err.push(text),
  } as unknown as CliDeps;
  const context = { json, options, deps } as CommandContext;
  return {
    context,
    run,
    out: () => out.join(""),
    err: () => err.join(""),
  };
}

/** The actions the command handed the run, which the spec then drives as the run would. */
function actionsOf(): MergeQueueActions {
  return vi.mocked(runMergeQueue).mock.calls[0]?.[1] as MergeQueueActions;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repoName).mockResolvedValue("o/r");
  vi.mocked(readMergeQueue).mockResolvedValue({
    prs: [],
    priorities: new Map(),
    ranked: false,
  });
  vi.mocked(planMergeQueue).mockReturnValue(PLAN);
  vi.mocked(runMergeQueue).mockResolvedValue({
    steps: [
      { ...PLAN.steps[0]!, outcome: "landed" },
      { ...PLAN.steps[1]!, outcome: "not-run" },
    ],
    landed: 7,
  } as MergeQueueRun);
  vi.mocked(judgeRun).mockResolvedValue(0);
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
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "update-branch", "9", "--repo", "o/r"],
      { cwd: "/repo" },
    );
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

  it("names the pull request and gh's error when a branch update fails", async () => {
    const { context, run } = setup();
    await queueMerge.run(context);
    run.mockResolvedValueOnce({ code: 1, stdout: "", stderr: "conflicts\n" });
    expect(await actionsOf().updateBranch(9)).toEqual({
      ok: false,
      error: expect.stringContaining("PR #9"),
    });
  });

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
      steps: [{ ...PLAN.steps[0]!, outcome: "failed" }],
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
