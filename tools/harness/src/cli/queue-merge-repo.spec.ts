import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { planMergeQueue, runMergeQueue } from "../queue/index.js";
import { fakeContext } from "./command-support.js";
import { originOf } from "./judge-target.js";
import { queueMergeCommand as queueMerge } from "./queue-merge.js";
import { rerunOf } from "./queue-error.js";
import { repoName } from "./queue-gh.js";
import { readMergeQueue } from "./queue-merge-read.js";

vi.mock("../queue/index.js", () => ({
  planMergeQueue: vi.fn(),
  runMergeQueue: vi.fn(),
}));
vi.mock("./queue-merge-land.js", () => ({
  land: vi.fn(),
  requireLander: vi.fn(),
}));
vi.mock("./queue-error.js", async () => {
  const actual = await vi.importActual<{ QueueError: typeof Error }>(
    "./queue-error.js",
  );
  return {
    QueueError: actual.QueueError,
    rerunOf: vi.fn((named: string | undefined) => `RERUN ${named ?? "bare"}`),
    repoFlagOf: vi.fn(
      (named: string | undefined) => ` FLAG ${named ?? "bare"}`,
    ),
  };
});
vi.mock("./queue-merge-read.js", () => ({
  readMergeQueue: vi.fn(),
  judgeRead: (read: () => Promise<unknown>) => read(),
}));
vi.mock("./judge-target.js", () => ({ originOf: vi.fn() }));
vi.mock("./queue-gh.js", () => ({ repoName: vi.fn() }));

const REPO = "corekraft/undercurrent";

function setup(options: Record<string, string | boolean> = {}) {
  const base = fakeContext({ options });
  const run = vi.fn<Runner["run"]>(() =>
    Promise.resolve({ code: 0, stdout: "", stderr: "" }),
  );
  const context: CommandContext = {
    ...base.context,
    deps: { ...base.deps, runner: { run } },
  };
  return { context, run, err: base.err };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(originOf).mockResolvedValue("corekraft/kore");
  vi.mocked(repoName).mockResolvedValue("o/r");
  vi.mocked(readMergeQueue).mockResolvedValue({
    prs: [],
    priorities: new Map(),
    ranked: false,
  });
  vi.mocked(planMergeQueue).mockReturnValue({ steps: [], landing: undefined });
  vi.mocked(runMergeQueue).mockResolvedValue({ steps: [] });
});

describe("queue merge --repo without --dry-run", () => {
  it("runs the write against the named repository, with no refusal", async () => {
    const { context, err } = setup({ repo: REPO });
    expect(await queueMerge.run(context)).toBe(0);
    expect(err()).toBe("");
    expect(readMergeQueue).toHaveBeenCalledWith(
      expect.anything(),
      "/repo",
      REPO,
      expect.objectContaining({ app: true }),
    );
    expect(runMergeQueue).toHaveBeenCalled();
  });

  it("names the repository in the rerun of a failed branch update", async () => {
    vi.mocked(runMergeQueue).mockImplementationOnce(async (_plan, actions) => {
      const result = await actions.updateBranch(7);
      return result.ok
        ? { steps: [] }
        : { steps: [], failed: { pr: 7, error: result.error } };
    });
    const { context, run, err } = setup({ repo: REPO });
    run.mockResolvedValueOnce({ code: 1, stdout: "", stderr: "boom" });
    expect(await queueMerge.run(context)).toBe(1);
    expect(err()).toContain(`RERUN ${REPO}`);
    expect(rerunOf).toHaveBeenCalledWith(REPO);
  });
});
