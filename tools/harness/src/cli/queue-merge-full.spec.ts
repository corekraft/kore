import { describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import {
  FULL_POLLS,
  runFullSuites,
  type FullScope,
} from "./queue-merge-full.js";

// The full-suites step of `queue merge` (#2238): the one gh call sequence a landing makes, through
// the runner. Each case fakes gh's answers and checks what the step asks for and what it lets land.
// Nothing here dispatches a workflow or waits on a real timer: the clock's sleep is a fake.

const BRANCH = "issue-2238-ci-split";
const HEAD = "a".repeat(40);
const OTHER = "b".repeat(40);
const RUN = 42;
const RUN_URL = `https://github.com/o/r/actions/runs/${RUN}`;

interface Reply {
  code: number;
  stdout: string;
  stderr: string;
}

const ok = (stdout: string): Reply => ({ code: 0, stdout, stderr: "" });

/** One run row, as gh run list returns it for the dispatched branch. */
const listed = (id: number, headSha: string) => ({
  databaseId: id,
  headSha,
  url: `https://github.com/o/r/actions/runs/${id}`,
});

/** One run as gh run view returns it: its status, its verdict and its jobs. */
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

/** gh's answers for one landing: the head the pull request has now, the run lists and the run views in order. */
interface Script {
  head?: string;
  dispatch?: Reply;
  lists: unknown[][];
  views: unknown[];
}

/** A runner that answers the gh calls the step makes; the last answer of a list repeats. */
function fakeGitHub(script: Script) {
  let lists = 0;
  let views = 0;
  return vi.fn<Runner["run"]>((_command, args) => {
    if (args[0] === "pr") {
      return Promise.resolve(
        ok(
          JSON.stringify({
            headRefName: BRANCH,
            headRefOid: script.head ?? HEAD,
          }),
        ),
      );
    }
    if (args[0] === "workflow") {
      return Promise.resolve(script.dispatch ?? ok(""));
    }
    if (args[0] === "run" && args[1] === "list") {
      const reply = script.lists[Math.min(lists, script.lists.length - 1)];
      lists += 1;
      return Promise.resolve(ok(JSON.stringify(reply ?? [])));
    }
    if (args[0] === "run" && args[1] === "view") {
      const reply = script.views[Math.min(views, script.views.length - 1)];
      views += 1;
      return Promise.resolve(ok(JSON.stringify(reply)));
    }
    return Promise.reject(new Error(`unexpected gh ${args.join(" ")}`));
  });
}

/** The step's scope over a fake runner and a fake clock whose sleep only counts its calls. */
function setup(script: Script) {
  const base = fakeContext();
  const run = fakeGitHub(script);
  const sleep = vi.fn((_ms: number) => Promise.resolve());
  const context: CommandContext = {
    ...base.context,
    deps: {
      ...base.deps,
      runner: { run },
      clock: { now: () => new Date(0), sleep },
    },
  };
  const scope: FullScope = { context, root: "/repo", repo: "o/r" };
  return { scope, run, sleep };
}

/** The gh calls that dispatch the workflow, if any. */
const dispatches = (run: ReturnType<typeof fakeGitHub>) =>
  run.mock.calls.filter(([, args]) => args[0] === "workflow");

const GREEN: Script = {
  lists: [[], [listed(RUN, HEAD)]],
  views: [viewed(HEAD, FULL_GREEN)],
};

describe("queue merge, the full suites for a landing", () => {
  it("dispatches check.yml's full job on the head, and lands only when that run is green", async () => {
    const { scope, run } = setup(GREEN);
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({ ok: true });
    expect(dispatches(run)).toEqual([
      [
        "gh",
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
        { cwd: "/repo" },
      ],
    ]);
  });

  it("looks only for runs of this branch that the dispatch made", async () => {
    const { scope, run } = setup(GREEN);
    await runFullSuites(scope, 7, HEAD);
    expect(run).toHaveBeenCalledWith(
      "gh",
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
      { cwd: "/repo" },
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
    const { scope, run } = setup({ ...GREEN, head: OTHER });
    const result = await runFullSuites(scope, 7, HEAD);
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ error: expect.stringContaining("PR #7") });
    expect(result).toMatchObject({
      error: expect.stringContaining("moved"),
    });
    expect(dispatches(run)).toEqual([]);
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
    expect(result).toMatchObject({ error: expect.stringContaining("bbbbbbb") });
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
    expect(result).toMatchObject({ error: expect.stringContaining(RUN_URL) });
  });
});

describe("queue merge, a landing refused on a red or unfinished run", () => {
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
    expect(result).toMatchObject({ error: expect.stringContaining(RUN_URL) });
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

  it("names gh's own error when the dispatch is refused", async () => {
    const { scope } = setup({
      ...GREEN,
      dispatch: {
        code: 1,
        stdout: "",
        stderr: "HTTP 403: Resource not accessible by integration",
      },
    });
    const result = await runFullSuites(scope, 7, HEAD);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("HTTP 403"),
    });
  });

  it("names an unreadable gh reply, and says to rerun", async () => {
    const { scope, run } = setup({ lists: GREEN.lists, views: [] });
    run.mockImplementation((_command, args) =>
      Promise.resolve(
        args[0] === "pr"
          ? ok(JSON.stringify({ headRefName: BRANCH, headRefOid: HEAD }))
          : ok(args[1] === "list" ? "not json" : "[]"),
      ),
    );
    const result = await runFullSuites(scope, 7, HEAD);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringContaining("unreadable"),
    });
  });
});
