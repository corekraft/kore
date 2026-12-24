import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { fullWorkflowPresent } from "../judge/index.js";
import { fakeContext } from "./command-support.js";
import { rerunOf } from "./queue-error.js";
import type { FullScope } from "./queue-merge-full.js";
import { plannedHeadCurrent, runFullSuites } from "./queue-merge-full.js";
import { land } from "./queue-merge-land.js";

vi.mock("./queue-error.js", async () => {
  const actual = await vi.importActual<{ QueueError: typeof Error }>(
    "./queue-error.js",
  );
  return {
    QueueError: actual.QueueError,
    rerunOf: vi.fn((named: string | undefined) => `RERUN ${named ?? "bare"}`),
  };
});
vi.mock("../judge/index.js", () => ({
  mainRedGate: vi.fn(),
  UPSTREAM_RULE: "judge-upstream-gate",
  fullWorkflowPresent: vi.fn(),
  requireJudge: vi.fn(),
}));
vi.mock("./queue-merge-full.js", () => ({
  runFullSuites: vi.fn(),
  plannedHeadCurrent: vi.fn(),
}));
const judgeRun = vi.hoisted(() =>
  vi.fn((_context: CommandContext) => Promise.resolve(0)),
);
vi.mock("./judge-merge-commands.js", () => ({
  mergeCommand: { summary: "merge", run: judgeRun },
}));

const REPO = "corekraft/undercurrent";
const HEAD = "a".repeat(40);

function scopeOf(named: string | undefined): FullScope {
  const { context } = fakeContext();
  return {
    context,
    root: "/repo",
    repo: named ?? "o/r",
    ...(named === undefined ? {} : { named }),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(runFullSuites).mockResolvedValue({ ok: true });
  vi.mocked(plannedHeadCurrent).mockResolvedValue({ ok: true });
  vi.mocked(fullWorkflowPresent).mockResolvedValue(true);
  vi.mocked(judgeRun).mockResolvedValue(0);
});

describe("land without --repo", () => {
  it("runs the full suites on the planned head, then judge merge with no repository", async () => {
    const scope = scopeOf(undefined);
    expect(await land(scope, 7, HEAD)).toEqual({ ok: true });
    expect(runFullSuites).toHaveBeenCalledWith(scope, 7, HEAD);
    expect(fullWorkflowPresent).not.toHaveBeenCalled();
    expect(judgeRun).toHaveBeenCalledWith(
      expect.objectContaining({ options: {} }),
    );
  });
});

describe("land with --repo", () => {
  it("runs the full suites when the named repository has full.yml on its default branch, then judge merge for that repository", async () => {
    const scope = scopeOf(REPO);
    expect(await land(scope, 7, HEAD)).toEqual({ ok: true });
    expect(fullWorkflowPresent).toHaveBeenCalledWith(
      scope.context.deps.runner,
      "/repo",
      REPO,
    );
    expect(runFullSuites).toHaveBeenCalledWith(scope, 7, HEAD);
    expect(judgeRun).toHaveBeenCalledWith(
      expect.objectContaining({ options: { repo: REPO } }),
    );
  });

  it("lands on the green check job, with no full suites and no wait, when the named repository has no full.yml", async () => {
    vi.mocked(fullWorkflowPresent).mockResolvedValue(false);
    expect(await land(scopeOf(REPO), 7, HEAD)).toEqual({ ok: true });
    expect(runFullSuites).not.toHaveBeenCalled();
    expect(judgeRun).toHaveBeenCalledWith(
      expect.objectContaining({ options: { repo: REPO } }),
    );
  });

  it("refuses without calling judge merge when the full suites refuse", async () => {
    vi.mocked(runFullSuites).mockResolvedValue({
      ok: false,
      error: "the full suites failed on PR #7",
    });
    expect(await land(scopeOf(REPO), 7, HEAD)).toEqual({
      ok: false,
      error: "the full suites failed on PR #7",
    });
    expect(judgeRun).not.toHaveBeenCalled();
  });

  it("asks for the rerun of the named repository when the planned head is missing, and runs nothing", async () => {
    const result = await land(scopeOf(REPO), 7, undefined);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining(`RERUN ${REPO}`),
    });
    expect(rerunOf).toHaveBeenCalledWith(REPO);
    expect(runFullSuites).not.toHaveBeenCalled();
    expect(judgeRun).not.toHaveBeenCalled();
  });

  it("returns judge merge's own refusal as its error", async () => {
    vi.mocked(judgeRun).mockImplementationOnce((context) => {
      context.deps.stderr("PR #7 was not merged\n");
      return Promise.resolve(1);
    });
    expect(await land(scopeOf(REPO), 7, HEAD)).toEqual({
      ok: false,
      error: "PR #7 was not merged",
    });
  });
});

describe("land with --repo and no full.yml", () => {
  beforeEach(() => {
    vi.mocked(fullWorkflowPresent).mockResolvedValue(false);
  });

  it("checks that the pull request still sits at the planned head before judge merge", async () => {
    const scope = scopeOf(REPO);
    expect(await land(scope, 7, HEAD)).toEqual({ ok: true });
    expect(plannedHeadCurrent).toHaveBeenCalledWith(scope, 7, HEAD);
    expect(
      vi.mocked(plannedHeadCurrent).mock.invocationCallOrder[0],
    ).toBeLessThan(vi.mocked(judgeRun).mock.invocationCallOrder[0] ?? 0);
  });

  it("never reaches judge merge when the pull request moved from the planned head", async () => {
    vi.mocked(plannedHeadCurrent).mockResolvedValue({
      ok: false,
      error: "PR #7 moved since the queue planned it",
    });
    expect(await land(scopeOf(REPO), 7, HEAD)).toEqual({
      ok: false,
      error: "PR #7 moved since the queue planned it",
    });
    expect(judgeRun).not.toHaveBeenCalled();
  });
});
