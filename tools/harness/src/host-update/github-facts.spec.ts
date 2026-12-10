import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { JUDGE_APP } from "./allowlist.js";
import {
  ghPathGetter,
  readCheckRuns,
  readPullRequests,
  readRepositoryName,
} from "./github-facts.js";
import { HostUpdateReadError } from "./read-error.js";

const ROOT = "/repo";
const REPO = "corekraft/kore";
const PULLS = "api --method GET repos/corekraft/kore/commits/a/pulls";
const RUNS = "api --method GET repos/corekraft/kore/commits/a/check-runs";
const FLOWS = "api --method GET repos/corekraft/kore/actions/runs";

type Answer = Partial<RunResult>;

function runnerWith(answers: Record<string, Answer>) {
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    const key = args.join(" ");
    const hit = Object.entries(answers).find(([prefix]) =>
      key.startsWith(prefix),
    );
    if (hit === undefined) {
      throw new Error(`unexpected call: ${key}`);
    }
    return { stdout: "", stderr: "", code: 0, ...hit[1] };
  });
  return { run } satisfies Runner;
}

const answering = (prefix: string, value: unknown) =>
  runnerWith({ [prefix]: { stdout: JSON.stringify(value) } });

const called = (runner: ReturnType<typeof runnerWith>, path: string) =>
  expect(runner.run).toHaveBeenCalledWith(
    "gh",
    ["api", "--method", "GET", path],
    { cwd: ROOT },
  );

const pullsFrom = (runner: Runner) =>
  readPullRequests(ghPathGetter(runner, ROOT), REPO, "a");

interface Listing {
  runs?: unknown[];
  total?: unknown;
  flows?: unknown[];
  flowTotal?: unknown;
}

const listing = ({
  runs = [],
  total = runs.length,
  flows = [],
  flowTotal = flows.length,
}: Listing) =>
  runnerWith({
    [RUNS]: {
      stdout: JSON.stringify({ total_count: total, check_runs: runs }),
    },
    [FLOWS]: {
      stdout: JSON.stringify({ total_count: flowTotal, workflow_runs: flows }),
    },
  });

const runsFrom = (given: Listing) =>
  readCheckRuns(ghPathGetter(listing(given), ROOT), REPO, "a");

const checkRun = (overrides: Record<string, unknown> = {}) => ({
  name: "integration",
  conclusion: "success",
  head_sha: "a",
  app: { slug: "github-actions" },
  check_suite: { id: 7 },
  ...overrides,
});

const flow = (overrides: Record<string, unknown> = {}) => ({
  path: ".github/workflows/release.yaml",
  event: "push",
  head_branch: "main",
  head_sha: "a",
  check_suite_id: 7,
  ...overrides,
});

const other = { number: 1, base: { ref: "release" }, merge_commit_sha: "z" };

describe("readRepositoryName", () => {
  it("names the repository gh is in", async () => {
    const runner = answering("repo view", { nameWithOwner: REPO });
    await expect(readRepositoryName(runner, ROOT)).resolves.toBe(REPO);
  });

  it("refuses when gh cannot name the repository, rather than reading a guessed one", async () => {
    const runner = runnerWith({
      "repo view": { code: 1, stderr: "no git remote" },
    });
    await expect(readRepositoryName(runner, ROOT)).rejects.toThrow(
      /could not name the repository: no git remote/,
    );
  });
});

describe("readPullRequests", () => {
  it("reads a full page of a commit's pull requests, with their base and merge commit", async () => {
    const runner = answering(PULLS, [other]);
    await expect(pullsFrom(runner)).resolves.toStrictEqual({
      pullRequests: [
        { base: "release", mergeCommitSha: "z", mergedBy: undefined },
      ],
      unread: [],
    });
    called(runner, "repos/corekraft/kore/commits/a/pulls?per_page=100");
  });

  it("reads the merger of a pull request merged into main from the pull request itself, since the commit's list omits it", async () => {
    const runner = runnerWith({
      [PULLS]: {
        stdout: JSON.stringify([
          {
            number: 4008,
            base: { ref: "main" },
            merge_commit_sha: "a",
            merged_by: null,
          },
        ]),
      },
      "api --method GET repos/corekraft/kore/pulls/4008": {
        stdout: JSON.stringify({ merged_by: { login: JUDGE_APP } }),
      },
    });
    await expect(pullsFrom(runner)).resolves.toMatchObject({
      pullRequests: [
        { base: "main", mergeCommitSha: "a", mergedBy: JUDGE_APP },
      ],
    });
  });

  it("refuses when gh cannot read the merger of a pull request merged into main", async () => {
    const runner = runnerWith({
      [PULLS]: {
        stdout: JSON.stringify([
          { number: 9, base: { ref: "main" }, merge_commit_sha: "a" },
        ]),
      },
      "api --method GET repos/corekraft/kore/pulls/9": {
        code: 1,
        stderr: "HTTP 502",
      },
    });
    await expect(pullsFrom(runner)).rejects.toThrow(
      /could not read pull request 9: HTTP 502/,
    );
  });

  it("refuses when gh cannot read a commit's pull requests, naming the commit", async () => {
    const runner = runnerWith({ [PULLS]: { code: 1, stderr: "HTTP 503" } });
    await expect(pullsFrom(runner)).rejects.toThrow(
      /could not read the pull requests of commit a: HTTP 503/,
    );
  });

  it("reports the list as partial when it fills its page", async () => {
    const full = Array.from({ length: 100 }, () => other);
    const { unread } = await pullsFrom(answering(PULLS, full));
    expect(unread.join()).toContain("pull request list may be cut off");
  });

  it("reports the list as partial when one entry is unreadable", async () => {
    const { unread } = await pullsFrom(answering(PULLS, [other, null]));
    expect(unread.join()).toContain("an unreadable pull request");
  });
});

describe("readCheckRuns", () => {
  it("names each check run's job, app, commit, workflow file, event and branch, over every attempt", async () => {
    const runner = listing({ runs: [checkRun()], flows: [flow()] });
    await expect(
      readCheckRuns(ghPathGetter(runner, ROOT), REPO, "a"),
    ).resolves.toStrictEqual({
      runs: [
        {
          job: "integration",
          conclusion: "success",
          app: "github-actions",
          sha: "a",
          workflow: ".github/workflows/release.yaml",
          event: "push",
          branch: "main",
        },
      ],
      unread: [],
    });
    called(
      runner,
      "repos/corekraft/kore/commits/a/check-runs?filter=all&per_page=100",
    );
    called(runner, "repos/corekraft/kore/actions/runs?head_sha=a&per_page=100");
  });

  it("keeps two runs of one name apart by the workflow of their check suite, so a nightly run cannot pass as the release run", async () => {
    const { runs } = await runsFrom({
      runs: [checkRun({ check_suite: { id: 8 } }), checkRun()],
      flows: [
        flow(),
        flow({
          path: ".github/workflows/nightly.yml",
          event: "schedule",
          check_suite_id: 8,
        }),
      ],
    });
    expect(runs.map((run) => [run.workflow, run.event])).toEqual([
      [".github/workflows/nightly.yml", "schedule"],
      [".github/workflows/release.yaml", "push"],
    ]);
  });

  it.each([
    ["has no workflow run", []],
    ["belongs to a workflow run of another commit", [flow({ head_sha: "b" })]],
    [
      "belongs to a workflow run with no suite",
      [flow({ check_suite_id: null })],
    ],
  ])("gives no workflow to a check run that %s", async (_case, flows) => {
    const { runs } = await runsFrom({ runs: [checkRun()], flows });
    expect(runs[0]).toMatchObject({
      workflow: undefined,
      event: undefined,
      branch: undefined,
    });
  });

  it("gives no workflow to a check run with no suite, even beside a workflow run with none", async () => {
    const { runs } = await runsFrom({
      runs: [checkRun({ check_suite: null })],
      flows: [flow({ check_suite_id: undefined })],
    });
    expect(runs[0]?.workflow).toBeUndefined();
  });
});

describe("readCheckRuns, an answer it cannot read in full", () => {
  it("reads an unfinished run as pending", async () => {
    const { runs } = await runsFrom({
      runs: [checkRun({ conclusion: null })],
    });
    expect(runs[0]?.conclusion).toBe("pending");
  });

  it.each([
    [
      "counts more check runs than the page lists",
      { runs: [checkRun()], total: 101 },
      "lists 1 of 101 check runs",
    ],
    [
      "gives no count of check runs",
      { runs: [checkRun()], total: null },
      "an unknown number of check runs",
    ],
    [
      "counts more workflow runs than the page lists",
      { flows: [flow()], flowTotal: 101 },
      "lists 1 of 101 workflow runs",
    ],
    [
      "lists a check run with no name",
      { runs: [null] },
      "a check run with no name",
    ],
  ])(
    "reports the runs as partial when GitHub %s",
    async (_case, given, why) => {
      const { unread } = await runsFrom(given);
      expect(unread.join()).toContain(why);
    },
  );

  it.each([
    ["check runs", RUNS, FLOWS, { total_count: 0, workflow_runs: [] }],
    ["workflow runs", FLOWS, RUNS, { total_count: 0, check_runs: [] }],
  ])(
    "refuses an unreadable list of %s rather than reading it as green",
    async (what, broken, sound, value) => {
      for (const stdout of ["not json", "{}"]) {
        const runner = runnerWith({
          [broken]: { stdout },
          [sound]: { stdout: JSON.stringify(value) },
        });
        const read = readCheckRuns(ghPathGetter(runner, ROOT), REPO, "a");
        await expect(read).rejects.toThrow(HostUpdateReadError);
        await expect(
          readCheckRuns(ghPathGetter(runner, ROOT), REPO, "a"),
        ).rejects.toThrow(`unreadable answer for the ${what} of commit a`);
      }
    },
  );
});

describe("ghPathGetter", () => {
  const PATH = "repos/corekraft/kore/x";

  it("reads a path through gh api and gives the parsed answer", async () => {
    const runner = answering(`api --method GET ${PATH}`, { ok: true });
    const value = await ghPathGetter(runner, ROOT)(PATH, "the thing");
    expect(value).toEqual({ ok: true });
    called(runner, PATH);
  });

  it.each([
    [{ code: 1, stderr: "HTTP 404" }, "could not read the thing: HTTP 404"],
    [{ stdout: "not json" }, "gh returned an unreadable answer for the thing"],
  ])("names the read in its failure text", async (answer, message) => {
    const runner = runnerWith({ [`api --method GET ${PATH}`]: answer });
    const read = ghPathGetter(runner, ROOT)(PATH, "the thing");
    await expect(read).rejects.toThrow(HostUpdateReadError);
    await expect(read).rejects.toThrow(message);
  });
});
