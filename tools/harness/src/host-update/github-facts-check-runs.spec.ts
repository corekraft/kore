import { describe, expect, it, vi } from "vitest";
import { type PathGetter, readCheckRuns } from "./github-facts.js";
import { HostUpdateReadError } from "./read-error.js";

const REPO = "corekraft/kore";
const RUNS =
  "repos/corekraft/kore/commits/a/check-runs?filter=all&per_page=100";
const FLOWS = "repos/corekraft/kore/actions/runs?head_sha=a&per_page=100";

function getterWith(answers: Record<string, unknown>) {
  return vi.fn<PathGetter>(async (path: string) => {
    if (!Object.hasOwn(answers, path)) {
      throw new Error(`unexpected path: ${path}`);
    }
    return answers[path];
  });
}

interface Listing {
  runs?: unknown[];
  total?: unknown;
  flows?: unknown[];
  flowTotal?: unknown;
}

const listingGetter = ({
  runs = [],
  total = runs.length,
  flows = [],
  flowTotal = flows.length,
}: Listing) =>
  getterWith({
    [RUNS]: { total_count: total, check_runs: runs },
    [FLOWS]: { total_count: flowTotal, workflow_runs: flows },
  });

const runsFrom = (given: Listing) =>
  readCheckRuns(listingGetter(given), REPO, "a");

const checkRun = (overrides: Record<string, unknown> = {}) => ({
  name: "release-gate",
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

describe("readCheckRuns", () => {
  it("names each check run's job, app, commit, workflow file, event and branch, over every attempt", async () => {
    const get = listingGetter({ runs: [checkRun()], flows: [flow()] });
    await expect(readCheckRuns(get, REPO, "a")).resolves.toStrictEqual({
      runs: [
        {
          job: "release-gate",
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
    expect(get).toHaveBeenCalledWith(RUNS, "the check runs of commit a");
    expect(get).toHaveBeenCalledWith(FLOWS, "the workflow runs of commit a");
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
      for (const answer of ["not json", {}]) {
        const get = getterWith({ [broken]: answer, [sound]: value });
        const read = readCheckRuns(get, REPO, "a");
        await expect(read).rejects.toThrow(HostUpdateReadError);
        await expect(read).rejects.toThrow(
          `unreadable answer for the ${what} of commit a`,
        );
      }
    },
  );
});
