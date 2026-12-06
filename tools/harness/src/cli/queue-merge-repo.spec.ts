import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { planMergeQueue, runMergeQueue } from "../queue/index.js";
import { fakeContext } from "./command-support.js";
import { queueMergeCommand as queueMerge } from "./queue-merge.js";
import { readMergeQueue } from "./queue-merge-read.js";

vi.mock("../queue/index.js", () => ({
  planMergeQueue: vi.fn(),
  runMergeQueue: vi.fn(),
}));
vi.mock("./queue-merge-read.js", () => ({ readMergeQueue: vi.fn() }));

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
});

describe("queue merge --repo without --dry-run", () => {
  it("refuses with exit code 1 and names the --dry-run fix, before any read or gh call", async () => {
    const { context, run, err } = setup({ repo: REPO });
    expect(await queueMerge.run(context)).toBe(1);
    expect(err()).toContain("--dry-run");
    expect(readMergeQueue).not.toHaveBeenCalled();
    expect(planMergeQueue).not.toHaveBeenCalled();
    expect(runMergeQueue).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});
