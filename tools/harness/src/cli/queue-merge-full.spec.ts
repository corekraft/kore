import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { QueueError } from "./queue-error.js";
import { gh, listRows } from "./queue-gh.js";
import {
  FULL_POLLS,
  runFullSuites,
  type FullScope,
} from "./queue-merge-full.js";

// The full-suites step of `queue merge` (#2238). Its reads and writes go through queue-gh, the unit
// that runs gh and parses its rows (ADR 0098), so this spec replaces gh and listRows with scripted
// fakes, as queue-merge.spec.ts does. It asserts only what the step does with each answer: the calls
// it makes, what it waits for, and what it lets land. Nothing here waits on a real timer.
vi.mock("./queue-gh.js", () => ({ gh: vi.fn(), listRows: vi.fn() }));

const BRANCH = "issue-2238-ci-split";
const HEAD = "a".repeat(40);
const OTHER = "b".repeat(40);
const RUN = 42;
const RUN_URL = `https://github.com/o/r/actions/runs/${RUN}`;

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
  databaseId: RUN,
  headSha,
  status,
  conclusion: status === "completed" ? "success" : null,
  url: RUN_URL,
  jobs,
});

const FULL_GREEN = [{ name: "full", conclusion: "success" }];

/** What the fakes answer for one landing; the last answer of a list or a view repeats. */
interface Script {
  head?: string;
  dispatch?: Error;
  listError?: Error;
  lists: Record<string, unknown>[][];
  views: unknown[];
}

/** gh answers the pull request read, the dispatch and the run views; listRows answers the run lists. */
function answer(script: Script): void {
  let lists = 0;
  let views = 0;
  vi.mocked(gh).mockImplementation(async (_context, args) => {
    if (args[0] === "pr") {
      return JSON.stringify({
        headRefName: BRANCH,
        headRefOid: script.head ?? HEAD,
      });
    }
    if (args[0] === "workflow") {
      if (script.dispatch !== undefined) {
        throw script.dispatch;
      }
      return "";
    }
    if (args[0] === "run") {
      const reply = script.views[Math.min(views, script.views.length - 1)];
      views += 1;
      return JSON.stringify(reply);
    }
    throw new Error(`unexpected gh ${args.join(" ")}`);
  });
  vi.mocked(listRows).mockImplementation(async () => {
    if (script.listError !== undefined) {
      throw script.listError;
    }
    const reply = script.lists[Math.min(lists, script.lists.length - 1)];
    lists += 1;
    return reply ?? [];
  });
}

/** The step's scope over a fake clock whose sleep only counts its calls. */
function setup(script: Script) {
  answer(script);
  const base = fakeContext();
  const sleep = vi.fn((_ms: number) => Promise.resolve());
  const context: CommandContext = {
    ...base.context,
    deps: { ...base.deps, clock: { now: () => new Date(0), sleep } },
  };
  const scope: FullScope = { context, root: "/repo", repo: "o/r" };
  return { scope, sleep };
}

/** The gh calls that dispatch the workflow, if any. */
const dispatches = () =>
  vi.mocked(gh).mock.calls.filter(([, args]) => args[0] === "workflow");

const GREEN: Script = {
  lists: [[], [listed(RUN, HEAD)]],
  views: [viewed(HEAD, FULL_GREEN)],
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("queue merge, the full suites for a landing", () => {
  it("dispatches check.yml's full job on the head, and lands only when that run is green", async () => {
    const { scope } = setup(GREEN);
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({ ok: true });
    expect(dispatches()).toEqual([
      [
        expect.anything(),
        [
          "workflow",
          "run",
          "check.yml",
          "--repo",
          "o/r",
          "--ref",
          BRANCH,
          "-f",
          `ref=${HEAD}`,
        ],
        "/repo",
      ],
    ]);
  });

  it("looks only for runs of this branch that the dispatch made", async () => {
    const { scope } = setup(GREEN);
    await runFullSuites(scope, 7, HEAD);
    expect(listRows).toHaveBeenCalledWith(
      expect.anything(),
      "o/r",
      "/repo",
      expect.arrayContaining([
        "run",
        "list",
        "--workflow",
        "check.yml",
        "--branch",
        BRANCH,
        "--event",
        "workflow_dispatch",
      ]),
      "run list",
    );
  });

  it("waits while the run is still going, then reads its verdict", async () => {
    const { scope, sleep } = setup({
      lists: GREEN.lists,
      views: [viewed(HEAD, [], "in_progress"), viewed(HEAD, FULL_GREEN)],
    });
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({ ok: true });
    expect(sleep).toHaveBeenCalled();
  });
});

describe("queue merge, a landing refused before its run settles", () => {
  it("refuses, and dispatches nothing, when the head moved since the queue planned it", async () => {
    const { scope } = setup({ ...GREEN, head: OTHER });
    const result = await runFullSuites(scope, 7, HEAD);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("PR #7"),
    });
    expect(result).toMatchObject({
      error: expect.stringContaining("moved"),
    });
    expect(dispatches()).toEqual([]);
  });

  it("refuses when no run of its own appears within the bound", async () => {
    const { scope, sleep } = setup({ lists: [[]], views: [] });
    const result = await runFullSuites(scope, 7, HEAD);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("no full run"),
    });
    expect(sleep).toHaveBeenCalledTimes(FULL_POLLS);
  });

  it("does not count a run that was already there before the dispatch", async () => {
    const { scope } = setup({
      lists: [[listed(41, HEAD)], [listed(41, HEAD)]],
      views: [],
    });
    expect(await runFullSuites(scope, 7, HEAD)).toMatchObject({
      ok: false,
      error: expect.stringContaining("no full run"),
    });
  });

  it("refuses when the run that appeared is for another head, naming both", async () => {
    const { scope } = setup({
      lists: [[], [listed(43, OTHER)]],
      views: [],
    });
    const result = await runFullSuites(scope, 7, HEAD);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("for another head"),
    });
    expect(result).toMatchObject({
      error: expect.stringContaining("bbbbbbb"),
    });
  });
});

describe("queue merge, a landing refused on the run's verdict", () => {
  it("refuses a run whose settled head is not the planned head", async () => {
    const { scope } = setup({
      lists: GREEN.lists,
      views: [viewed(OTHER, FULL_GREEN)],
    });
    expect(await runFullSuites(scope, 7, HEAD)).toMatchObject({
      ok: false,
      error: expect.stringContaining("for another head"),
    });
  });

  it("refuses a run with no full job, naming the run", async () => {
    const { scope } = setup({
      lists: GREEN.lists,
      views: [viewed(HEAD, [{ name: "scan", conclusion: "success" }])],
    });
    const result = await runFullSuites(scope, 7, HEAD);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("no full job"),
    });
    expect(result).toMatchObject({
      error: expect.stringContaining(RUN_URL),
    });
  });

  it("refuses a red full job, naming its conclusion and the run", async () => {
    const { scope } = setup({
      lists: GREEN.lists,
      views: [viewed(HEAD, [{ name: "full", conclusion: "failure" }])],
    });
    const result = await runFullSuites(scope, 7, HEAD);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("failure"),
    });
    expect(result).toMatchObject({
      error: expect.stringContaining(RUN_URL),
    });
  });

  it("refuses when the run is still going at the bound, and says to rerun later", async () => {
    const { scope, sleep } = setup({
      lists: GREEN.lists,
      views: [viewed(HEAD, [], "in_progress")],
    });
    const result = await runFullSuites(scope, 7, HEAD);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("still running"),
    });
    expect(sleep).toHaveBeenCalledTimes(FULL_POLLS);
  });
});

describe("queue merge, a refusal from a read or a write is passed on", () => {
  it("returns the dispatch's refusal as the error, unchanged", async () => {
    const refusal = new QueueError(
      "gh workflow run failed: HTTP 403: Resource not accessible. Check `gh auth status`, then rerun.",
    );
    const { scope } = setup({ ...GREEN, dispatch: refusal });
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({
      ok: false,
      error: refusal.message,
    });
  });

  it("returns the run list's refusal as the error, unchanged", async () => {
    const refusal = new QueueError(
      "gh returned unreadable run list; rerun the command.",
    );
    const { scope } = setup({ ...GREEN, listError: refusal });
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({
      ok: false,
      error: refusal.message,
    });
  });

  it("returns an unreadable pull request reply as the error, with the rerun", async () => {
    const { scope } = setup(GREEN);
    vi.mocked(gh).mockResolvedValueOnce("not json");
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({
      ok: false,
      error: "gh returned unreadable PR #7; rerun the command.",
    });
  });

  it("rethrows a failure that is not a refusal, so it is not reported as one", async () => {
    const { scope } = setup({ ...GREEN, dispatch: new Error("boom") });
    await expect(runFullSuites(scope, 7, HEAD)).rejects.toThrow("boom");
  });
});
