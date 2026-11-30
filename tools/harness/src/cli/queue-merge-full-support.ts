// Scripted gh and run-list answers for the full-suites step of `queue merge` (#2238), shared by its
// specs. Each spec that uses these mocks ./queue-gh.js itself (ADR 0098), so gh and listRows here are
// the mocked units: the answers are what the step reads, not what gh would print.
import { vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { gh, listRows } from "./queue-gh.js";
import type { FullScope } from "./queue-merge-full.js";

export const BRANCH = "issue-2238-ci-split";
export const HEAD = "a".repeat(40);
export const OTHER = "b".repeat(40);
export const RUN = 42;
export const RUN_URL = `https://github.com/o/r/actions/runs/${RUN}`;

/** One run row, as listRows returns it for the dispatched branch. */
export const listed = (id: number, headSha: string) => ({
  databaseId: id,
  headSha,
  url: `https://github.com/o/r/actions/runs/${id}`,
});

/** One run as gh run view returns it: its status, its head and its jobs. */
export const viewed = (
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

export const FULL_GREEN = [{ name: "full", conclusion: "success" }];

/** What the fakes answer for one landing; the last answer of a list or a view repeats. */
export interface Script {
  head?: string;
  dispatch?: Error;
  listError?: Error;
  lists: Record<string, unknown>[][];
  views: unknown[];
}

/** gh answers the pull request read, the dispatch and the run views; listRows answers the run lists. */
export function answer(script: Script): void {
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
export function setup(script: Script) {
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
export const dispatches = () =>
  vi.mocked(gh).mock.calls.filter(([, args]) => args[0] === "workflow");

export const GREEN: Script = {
  lists: [[], [listed(RUN, HEAD)]],
  views: [viewed(HEAD, FULL_GREEN)],
};
