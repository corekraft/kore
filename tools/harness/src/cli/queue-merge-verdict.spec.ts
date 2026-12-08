import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeContext } from "./command-support.js";
import { QueueError, rerunOf } from "./queue-error.js";
import type { FullScope, RunView } from "./queue-merge-full.js";
import { verdictOf } from "./queue-merge-verdict.js";

vi.mock("./queue-error.js", async () => {
  const actual = await vi.importActual<{ QueueError: typeof Error }>(
    "./queue-error.js",
  );
  return {
    QueueError: actual.QueueError,
    rerunOf: vi.fn((named: string | undefined) => `RERUN ${named ?? "bare"}`),
    short: vi.fn((sha: string) => `S(${sha.slice(0, 2)})`),
  };
});

const REPO = "corekraft/undercurrent";
const HEAD = "a".repeat(40);
const OTHER = "b".repeat(40);
const URL = "https://github.com/corekraft/undercurrent/actions/runs/42";

function scopeOf(named: string | undefined): FullScope {
  return {
    context: fakeContext().context,
    root: "/repo",
    repo: REPO,
    ...(named === undefined ? {} : { named }),
  };
}

const viewWith = (overrides: Partial<RunView> = {}): RunView => ({
  status: "completed",
  headSha: HEAD,
  url: URL,
  jobs: [{ name: "full", conclusion: "success" }],
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("verdictOf", () => {
  it("passes a run whose full job is green on the planned head", () => {
    expect(verdictOf(scopeOf(REPO), viewWith(), 7, HEAD)).toEqual({ ok: true });
  });

  it("refuses a run for another head, and asks for the rerun of the scope's repository", () => {
    expect(() =>
      verdictOf(scopeOf(REPO), viewWith({ headSha: OTHER }), 7, HEAD),
    ).toThrow(QueueError);
    expect(() =>
      verdictOf(scopeOf(REPO), viewWith({ headSha: OTHER }), 7, HEAD),
    ).toThrow("for another head (S(bb), not S(aa))");
    expect(rerunOf).toHaveBeenCalledWith(REPO);
  });

  it("refuses a run with no full job, naming the dispatch gate and the rerun", () => {
    expect(() =>
      verdictOf(scopeOf(REPO), viewWith({ jobs: [] }), 7, HEAD),
    ).toThrow(
      "has no full job, so the full suites did not run on S(aa): check the dispatch gate in full.yml, then rerun `RERUN corekraft/undercurrent`.",
    );
  });

  it("refuses a red full job, naming its conclusion and the rerun", () => {
    expect(() =>
      verdictOf(
        scopeOf(REPO),
        viewWith({ jobs: [{ name: "full", conclusion: "failure" }] }),
        7,
        HEAD,
      ),
    ).toThrow(
      "the full suites failed on PR #7 at S(aa): the full job concluded failure. See " +
        URL +
        ", fix it, push, then rerun `RERUN corekraft/undercurrent`.",
    );
  });

  it("names the bare rerun when the scope names no repository", () => {
    expect(() =>
      verdictOf(
        scopeOf(undefined),
        viewWith({ jobs: [{ name: "full", conclusion: "failure" }] }),
        7,
        HEAD,
      ),
    ).toThrow("then rerun `RERUN bare`.");
    expect(rerunOf).toHaveBeenCalledWith(undefined);
  });
});
