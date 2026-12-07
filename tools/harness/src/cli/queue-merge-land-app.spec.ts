import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import {
  planMergeQueue,
  runMergeQueue,
  type MergeQueueActions,
  type MergeQueuePlan,
  type MergeQueueRun,
} from "../queue/index.js";
import { fakeContext } from "./command-support.js";
import { gh, listRows, repoName } from "./queue-gh.js";
import { queueMergeCommand as queueMerge } from "./queue-merge.js";
import { readMergeQueue } from "./queue-merge-read.js";
import { originOf } from "./judge-target.js";

vi.mock("../queue/index.js", () => ({
  planMergeQueue: vi.fn(),
  runMergeQueue: vi.fn(),
}));
vi.mock("./queue-gh.js", () => ({
  gh: vi.fn(),
  listRows: vi.fn(),
  repoName: vi.fn(),
}));
vi.mock("./queue-merge-read.js", () => ({
  readMergeQueue: vi.fn(),
  judgeRead: (read: () => Promise<unknown>) => read(),
}));
vi.mock("./judge-target.js", () => ({ originOf: vi.fn() }));
const judgeRun = vi.hoisted(() =>
  vi.fn((_context: CommandContext) => Promise.resolve(0)),
);
vi.mock("./judge-merge-commands.js", () => ({
  mergeCommand: { summary: "merge", run: judgeRun },
}));

const REPO = "corekraft/undercurrent";
const BRANCH = "issue-1-app";
const HEAD = "a".repeat(40);
const RUN_URL = "https://github.com/corekraft/undercurrent/actions/runs/42";
const GREEN = [{ name: "full", conclusion: "success" }];
const RED = [{ name: "full", conclusion: "failure" }];

type Job = { name: string; conclusion: string };
type Row = { databaseId: number; headSha: string; url: string };

const listed = (id: number): Row => ({
  databaseId: id,
  headSha: HEAD,
  url: `https://github.com/corekraft/undercurrent/actions/runs/${id}`,
});

function answer(args: readonly string[], jobs: readonly Job[]): string {
  if (args[0] === "pr") {
    return JSON.stringify({ headRefName: BRANCH, headRefOid: HEAD });
  }
  if (args[0] === "run") {
    return JSON.stringify({
      databaseId: 42,
      headSha: HEAD,
      status: "completed",
      url: RUN_URL,
      jobs,
    });
  }
  return "";
}

function arrange({
  runs,
  jobs = GREEN,
  fullYml = "present",
  options = { repo: REPO },
}: {
  runs: Row[][];
  jobs?: Job[];
  fullYml?: "present" | "absent";
  options?: Record<string, string | boolean>;
}) {
  const runner = vi.fn<Runner["run"]>((_command, args) =>
    Promise.resolve(
      args[0] === "api" && fullYml === "absent"
        ? { code: 1, stdout: "", stderr: "gh: Not Found (HTTP 404)" }
        : { code: 0, stdout: "", stderr: "" },
    ),
  );
  vi.mocked(gh).mockImplementation((_context, args) =>
    Promise.resolve(answer(args, jobs)),
  );
  let reads = 0;
  vi.mocked(listRows).mockImplementation(() => {
    const reply = runs[Math.min(reads, runs.length - 1)] ?? [];
    reads += 1;
    return Promise.resolve(reply);
  });
  const base = fakeContext({ options });
  const context: CommandContext = {
    ...base.context,
    deps: { ...base.deps, runner: { run: runner } },
  };
  return { context, runner, err: base.err };
}

const ghCalls = () => vi.mocked(gh).mock.calls.map((call) => call[1]);
const callsTo = (verb: string) => ghCalls().filter((args) => args[0] === verb);

async function landThrough(
  _plan: MergeQueuePlan,
  actions: MergeQueueActions,
): Promise<MergeQueueRun> {
  const result = await actions.land(7);
  return result.ok
    ? { steps: [], landed: 7 }
    : { steps: [], failed: { pr: 7, error: result.error } };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(originOf).mockResolvedValue("corekraft/kore");
  vi.mocked(repoName).mockResolvedValue("o/r");
  vi.mocked(readMergeQueue).mockResolvedValue({
    prs: [
      {
        number: 7,
        head: HEAD,
        approved: true,
        behindMain: false,
        evidenceHead: HEAD,
        issue: 1,
        readyExceptCoverage: false,
        fullRunInFlight: false,
      },
    ],
    priorities: new Map(),
    ranked: false,
  });
  vi.mocked(planMergeQueue).mockReturnValue({ steps: [], landing: 7 });
  vi.mocked(runMergeQueue).mockImplementation(landThrough);
  vi.mocked(judgeRun).mockResolvedValue(0);
});

describe("queue merge --repo lands an app pull request through judge merge", () => {
  it("lands on a full run already made for the head, with no dispatch, and names the repository on every call", async () => {
    const { context } = arrange({ runs: [[listed(41)]] });
    expect(await queueMerge.run(context)).toBe(0);
    expect(callsTo("workflow")).toEqual([]);
    const reads = callsTo("run");
    expect(reads).not.toHaveLength(0);
    expect(
      reads.every(
        (args) =>
          args[2] === "41" && args.slice(3, 5).join(" ") === `--repo ${REPO}`,
      ),
    ).toBe(true);
    expect(ghCalls().every((args) => args.includes(REPO))).toBe(true);
    expect(judgeRun).toHaveBeenCalledWith(
      expect.objectContaining({ options: { repo: REPO } }),
    );
  });

  it("dispatches full.yml on the repository for the head, waits for that run, then lands", async () => {
    const { context } = arrange({ runs: [[], [listed(42)]] });
    expect(await queueMerge.run(context)).toBe(0);
    expect(callsTo("workflow")).toEqual([
      ["workflow", "run", "full.yml", "--repo", REPO, "--ref", BRANCH],
    ]);
    expect(judgeRun).toHaveBeenCalledWith(
      expect.objectContaining({ options: { repo: REPO } }),
    );
  });

  it("lands on the green check job with no dispatch and no wait when full.yml is not on the default branch", async () => {
    const { context, runner } = arrange({ runs: [[]], fullYml: "absent" });
    expect(await queueMerge.run(context)).toBe(0);
    expect(runner).toHaveBeenCalledWith(
      "gh",
      ["api", `repos/${REPO}/contents/.github/workflows/full.yml`],
      expect.anything(),
    );
    expect(callsTo("workflow")).toEqual([]);
    expect(listRows).not.toHaveBeenCalled();
    expect(judgeRun).toHaveBeenCalledWith(
      expect.objectContaining({ options: { repo: REPO } }),
    );
  });

  it("refuses with exit code 1 and never calls judge merge when the full job is red on the head", async () => {
    const { context, err } = arrange({
      runs: [[listed(41)], [listed(41), listed(42)]],
      jobs: RED,
    });
    expect(await queueMerge.run(context)).toBe(1);
    expect(judgeRun).not.toHaveBeenCalled();
    expect(err()).toContain("the full suites failed on PR #7");
  });

  it("reads no full.yml and passes judge merge no repository without the flag, as before", async () => {
    const { context, runner } = arrange({
      runs: [[listed(41)]],
      options: {},
    });
    expect(await queueMerge.run(context)).toBe(0);
    expect(runner.mock.calls.some((call) => call[1][0] === "api")).toBe(false);
    expect(ghCalls().every((args) => args.includes("o/r"))).toBe(true);
    expect(judgeRun).toHaveBeenCalledWith(
      expect.objectContaining({ options: {} }),
    );
  });
});
