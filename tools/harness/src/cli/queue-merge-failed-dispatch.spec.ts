import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  planMergeQueue,
  runMergeQueue,
  type MergeQueuePlan,
  type MergeQueueRun,
  type QueueStep,
} from "../queue/index.js";
import { queueMergeCommand as queueMerge } from "./queue-merge.js";
import { fakeContext } from "./command-support.js";
import { repoName } from "./queue-gh.js";
import { dispatchFull } from "./queue-merge-full.js";
import { readMergeQueue } from "./queue-merge-read.js";

// A failed full dispatch is reported on its pull request's line and the run goes on (ticket #2971).
// The planner, the run, the reads and the writes are each another unit's (ADR 0098): this spec fixes
// what the command prints for a run that ended as the run returns it, and nothing here touches GitHub.
vi.mock("../queue/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  planMergeQueue: vi.fn(),
  runMergeQueue: vi.fn(),
}));
vi.mock("./queue-merge-read.js", () => ({ readMergeQueue: vi.fn() }));
vi.mock("./queue-merge-full.js", () => ({
  runFullSuites: vi.fn(),
  dispatchFull: vi.fn(),
}));
vi.mock("./queue-gh.js", () => ({ repoName: vi.fn() }));
vi.mock("./judge-merge-commands.js", () => ({
  mergeCommand: { summary: "merge", run: vi.fn() },
}));

const DISPATCH: QueueStep = {
  pr: 2150,
  action: "dispatch-full",
  reason:
    "CI, scan, principles review and kore/evidence pass and coverage is missing: dispatch full.yml's full job for the head",
};
const NEXT: QueueStep = { ...DISPATCH, pr: 2946 };
const PLAN: MergeQueuePlan = { steps: [DISPATCH, NEXT], landing: undefined };
const HEAD = "a".repeat(40);
const REFUSAL =
  "PR #2150 cannot be dispatched: its branch predates full.yml's workflow_dispatch trigger. Next step: gh pr update-branch it, then rerun `harness queue merge`.";

/** The command's context, with its output captured and its gh runner a fake. */
function setup(options: Record<string, string | boolean> = {}) {
  const base = fakeContext({ json: false, options });
  const run = vi.fn<Runner["run"]>(() =>
    Promise.resolve({ code: 0, stdout: "", stderr: "" }),
  );
  const context: CommandContext = {
    ...base.context,
    deps: { ...base.deps, runner: { run } },
  };
  return { context, out: base.out, err: base.err };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repoName).mockResolvedValue("o/r");
  vi.mocked(readMergeQueue).mockResolvedValue({
    prs: [
      {
        number: 2150,
        head: HEAD,
        approved: false,
        behindMain: false,
        evidenceHead: undefined,
        issue: 2000,
        readyExceptCoverage: true,
        fullRunInFlight: false,
      },
    ],
    priorities: new Map(),
    ranked: false,
  });
  vi.mocked(planMergeQueue).mockReturnValue(PLAN);
});

describe("queue merge, a failed full dispatch is reported and the run goes on", () => {
  it("reports both pull requests' lines when the first dispatch fails and the next one dispatches", async () => {
    const run: MergeQueueRun = {
      steps: [
        { ...DISPATCH, outcome: "failed", error: REFUSAL },
        { ...NEXT, outcome: "full-dispatched" },
      ],
    };
    vi.mocked(runMergeQueue).mockResolvedValue(run);
    const { context, out, err } = setup();

    expect(await queueMerge.run(context)).toBe(0);
    expect(out()).toContain(`#2150 failed: ${REFUSAL}`);
    expect(out()).toContain("#2946 full dispatched:");
    expect(out().indexOf("#2150")).toBeLessThan(out().indexOf("#2946"));
    expect(out()).toContain("nothing landed");
    expect(err()).toBe("");
  });

  it("names update-branch, not gh's 422, when the branch predates full.yml's workflow_dispatch trigger", async () => {
    vi.mocked(dispatchFull).mockResolvedValueOnce({
      ok: false,
      error:
        "gh workflow run failed: could not create workflow dispatch event: HTTP 422: Workflow does not have 'workflow_dispatch' trigger",
    });
    vi.mocked(runMergeQueue).mockResolvedValue({ steps: [] });
    const { context } = setup();
    await queueMerge.run(context);
    const actions = vi.mocked(runMergeQueue).mock.calls[0]?.[1];
    const result = await actions?.dispatchFull(2150);
    expect(result?.ok).toBe(false);
    expect(result).toMatchObject({
      error: expect.stringContaining("PR #2150"),
    });
    expect(result).toMatchObject({
      error: expect.stringContaining("needs update-branch"),
    });
  });
});
