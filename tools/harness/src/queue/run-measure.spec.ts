import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  callsTo,
  changed,
  measure,
  NOW,
  ROOT,
  SINCE,
  world,
} from "./run-measure-fixtures.js";
import { measureRuns } from "./run-measure.js";

const PULL_REQUESTS = [
  {
    pull: 7001,
    runs: 2,
    jobs: 3,
    queueSecondsTotal: 480,
    queueSecondsMax: 300,
    minutes: 17,
  },
  {
    pull: 7002,
    runs: 1,
    jobs: 1,
    queueSecondsTotal: 30,
    queueSecondsMax: 30,
    minutes: 1,
  },
  {
    pull: 7003,
    runs: 1,
    jobs: 1,
    queueSecondsTotal: 180,
    queueSecondsMax: 180,
    minutes: 1,
  },
];

const WORKFLOWS = [
  {
    workflow: "check.yml",
    runs: 3,
    jobs: 4,
    queueSecondsTotal: 630,
    queueSecondsMax: 300,
    minutes: 9,
  },
  {
    workflow: "integration.yml",
    runs: 1,
    jobs: 1,
    queueSecondsTotal: 60,
    queueSecondsMax: 60,
    minutes: 10,
  },
];

const JOBS = [
  {
    workflow: "check.yml",
    job: "lint",
    runs: 3,
    jobs: 3,
    queueSecondsTotal: 330,
    queueSecondsMax: 180,
    minutes: 4,
  },
  {
    workflow: "check.yml",
    job: "test",
    runs: 1,
    jobs: 1,
    queueSecondsTotal: 300,
    queueSecondsMax: 300,
    minutes: 5,
  },
  {
    workflow: "integration.yml",
    job: "e2e",
    runs: 1,
    jobs: 1,
    queueSecondsTotal: 60,
    queueSecondsMax: 60,
    minutes: 10,
  },
];

describe("measureRuns: the reads it makes", () => {
  it("reads one run listing, one job list for each run and each pull request page, and counts the gh calls", async () => {
    const { runner, result } = measure();
    expect(await result).toMatchObject({ ghCalls: 8, pullRequestRuns: 4 });
    const [listing] = callsTo(runner, "actions/runs?");
    const path = (listing?.[1] as string[] | undefined)?.[1] ?? "";
    const url = new URL(`https://api.github.com/${path}`);
    expect(url.searchParams.get("created")).toBe(`>=${SINCE}`);
    expect(callsTo(runner, "graphql")).toHaveLength(2);
    expect(callsTo(runner, "/jobs")).toHaveLength(4);
  });

  it("reads no further pull request page once a page's last update is before the window", async () => {
    const { runner, result } = measure(
      world({
        pulls: [
          {
            nodes: [
              {
                number: 7003,
                updatedAt: "2026-12-19T11:00:00Z",
                files: { totalCount: 1, nodes: [{ path: "a.ts" }] },
              },
            ],
            hasNextPage: true,
          },
        ],
      }),
    );
    await result;
    expect(callsTo(runner, "graphql")).toHaveLength(1);
  });

  it("makes only read calls, so no gh call names a write method", async () => {
    const { runner, result } = measure();
    await result;
    for (const [, args] of runner.mock.calls) {
      expect(args).not.toContain("--method");
      expect(args).not.toContain("-X");
      expect(args[0]).toBe("api");
    }
  });
});

describe("measureRuns: the queue wait and the runner minutes", () => {
  it("gives the queue wait and the runner minutes of each pull request, by workflow and by job, and leaves out a skipped job", async () => {
    expect(await measure().result).toMatchObject({
      pullRequests: PULL_REQUESTS,
      workflows: WORKFLOWS,
      jobs: JOBS,
    });
  });
});

describe("measureRuns: the jobs that run when the change cannot affect them", () => {
  it("lists the jobs that ran on a pull request that changes only Markdown outside .claude and skills", async () => {
    expect(await measure().result).toMatchObject({
      docsOnly: [
        {
          workflow: "check.yml",
          job: "lint",
          runs: 1,
          jobs: 1,
          queueSecondsTotal: 30,
          minutes: 1,
        },
      ],
    });
  });

  it("does not call a pull request docs-only when its file list was cut short", async () => {
    expect(
      await measure(
        world({
          pulls: [
            {
              nodes: [changed(7002, 3660, ["docs/index.md"], 150)],
              hasNextPage: false,
            },
          ],
        }),
      ).result,
    ).toMatchObject({ docsOnly: [] });
  });
});

describe("measureRuns: the workflows without a cancel rule", () => {
  it("lists the pull request workflows that set no cancel-in-progress and leaves out the ones that cancel", async () => {
    expect(await measure().result).toMatchObject({
      withoutCancel: ["check.yml", "pr-declaration.yml"],
    });
  });
});

describe("measureRuns: refusals", () => {
  it("refuses before the job calls when the core requests left cannot cover one call for each run", async () => {
    const { runner, result } = measure(world({ remaining: 1502 }));
    expect(await result).toEqual(
      expect.stringContaining(
        "This read makes one call for each of the 4 pull request runs",
      ),
    );
    expect(callsTo(runner, "/jobs")).toHaveLength(0);
  });

  it("refuses a run listing whose pages hold fewer runs than GitHub reports", async () => {
    expect(await measure(world({ total: 9 })).result).toEqual(
      expect.stringContaining("reports 9 runs"),
    );
  });

  it("refuses with the sign-in hint when gh cannot list the runs", async () => {
    const got = await measure(world({ failRuns: "HTTP 500 Server Error" }))
      .result;
    expect(got).toEqual(
      expect.stringContaining(
        "gh api actions runs failed: HTTP 500 Server Error",
      ),
    );
    expect(got).toEqual(expect.stringContaining("gh auth status"));
  });

  it("refuses a repository name that is not owner and name, before any gh call", async () => {
    const runner = vi.fn<Runner["run"]>();
    expect(
      await measureRuns(
        {
          runner: { run: runner },
          files: { readdir: vi.fn(), readFile: vi.fn() },
        },
        { repo: "kore", root: ROOT, now: NOW },
      ),
    ).toEqual(
      expect.stringContaining('No repository named "kore". Pass owner/name'),
    );
    expect(runner).not.toHaveBeenCalled();
  });
});
