import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { gh, listRows } from "./queue-gh.js";
import { runFullSuites, type FullScope } from "./queue-merge-full.js";

// The reuse step of `queue merge`'s full suites (#2238): a full run already made for the planned head
// is waited on or landed from, not dispatched again. As queue-merge-full.spec.ts, this spec replaces
// gh and listRows with scripted fakes (ADR 0098) and asserts only what the step does with each answer.
vi.mock("./queue-gh.js", () => ({ gh: vi.fn(), listRows: vi.fn() }));

const BRANCH = "issue-2238-ci-split";
const HEAD = "a".repeat(40);
const OTHER = "b".repeat(40);
const FULL_GREEN = [{ name: "full", conclusion: "success" }];

/** One run row, as listRows returns it for the dispatched branch. */
const listed = (id: number, headSha: string) => ({
  databaseId: id,
  headSha,
  url: `https://github.com/o/r/actions/runs/${id}`,
});

/** One run as gh run view returns it: its status, its head and its jobs. */
const viewed = (
  headSha: string,
  jobs: { name: string; conclusion: string | null }[],
  status = "completed",
) => ({
  databaseId: 42,
  headSha,
  status,
  url: "https://github.com/o/r/actions/runs/42",
  jobs,
});

/** gh answers the pull request read and the run views in turn, listRows the run lists; the last repeats. */
function script(lists: Record<string, unknown>[][], views: unknown[]) {
  let listsRead = 0;
  let viewsRead = 0;
  vi.mocked(gh).mockImplementation(async (_context, args) => {
    if (args[0] === "pr") {
      return JSON.stringify({ headRefName: BRANCH, headRefOid: HEAD });
    }
    if (args[0] === "run") {
      const reply = views[Math.min(viewsRead, views.length - 1)];
      viewsRead += 1;
      return JSON.stringify(reply);
    }
    return "";
  });
  vi.mocked(listRows).mockImplementation(async () => {
    const reply = lists[Math.min(listsRead, lists.length - 1)];
    listsRead += 1;
    return reply ?? [];
  });
  const base = fakeContext();
  const sleep = vi.fn((_ms: number) => Promise.resolve());
  const context: CommandContext = {
    ...base.context,
    deps: { ...base.deps, clock: { now: () => new Date(0), sleep } },
  };
  const scope: FullScope = { context, root: "/repo", repo: "o/r" };
  return { scope, sleep };
}

/** The gh calls that dispatch the workflow. */
const dispatches = () =>
  vi.mocked(gh).mock.calls.filter(([, args]) => args[0] === "workflow");

beforeEach(() => {
  vi.resetAllMocks();
});

describe("queue merge, a landing reuses the full run already made for its head", () => {
  it("waits on an in-progress run for the head instead of dispatching another", async () => {
    const { scope, sleep } = script(
      [[listed(41, HEAD)]],
      [
        viewed(HEAD, [], "in_progress"),
        viewed(HEAD, [], "in_progress"),
        viewed(HEAD, FULL_GREEN),
      ],
    );
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({ ok: true });
    expect(dispatches()).toEqual([]);
    expect(sleep).toHaveBeenCalled();
  });

  it("lands on a green run for the head without dispatching another", async () => {
    const { scope, sleep } = script(
      [[listed(41, HEAD)]],
      [viewed(HEAD, FULL_GREEN)],
    );
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({ ok: true });
    expect(dispatches()).toEqual([]);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("dispatches a fresh run when the only run for the head is red", async () => {
    const { scope } = script(
      [[listed(41, HEAD)], [listed(41, HEAD), listed(42, HEAD)]],
      [
        viewed(HEAD, [{ name: "full", conclusion: "failure" }]),
        viewed(HEAD, FULL_GREEN),
      ],
    );
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({ ok: true });
    expect(dispatches()).toHaveLength(1);
  });

  it("does not reuse a run for another head", async () => {
    const { scope } = script(
      [[listed(43, OTHER)], [listed(43, OTHER), listed(42, HEAD)]],
      [viewed(HEAD, FULL_GREEN)],
    );
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({ ok: true });
    expect(dispatches()).toHaveLength(1);
  });
});
