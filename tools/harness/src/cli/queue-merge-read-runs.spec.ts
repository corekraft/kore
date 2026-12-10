import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReadyItem } from "../queue/index.js";
import {
  approvedHead,
  fullWorkflowPresent,
  gatherAppChecks,
  gatherChecks,
  readPr,
  sendBackStanding,
  trailFromRecord,
} from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { ownerLoginFor, reviewersOf } from "./judge-owner.js";
import { bdPriorities } from "./queue-bd.js";
import { gh, listRows } from "./queue-gh.js";
import {
  graphOf,
  openIssues,
  productsOf,
  rankingOf,
} from "./queue-lanes-ready.js";
import { readMergeQueue } from "./queue-merge-read.js";
import { itemsOf, verdictCarryOn } from "../queue/index.js";

vi.mock("./queue-gh.js", () => ({ gh: vi.fn(), listRows: vi.fn() }));
vi.mock("./queue-bd.js", () => ({ bdPriorities: vi.fn() }));
vi.mock("./queue-lanes-ready.js", () => ({
  openIssues: vi.fn(),
  graphOf: vi.fn(),
  productsOf: vi.fn(),
  rankingOf: vi.fn(),
}));
vi.mock("../queue/index.js", () => ({
  itemsOf: vi.fn(),
  verdictCarryOn: vi.fn(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  JudgeError: (await importOriginal<typeof import("../judge/index.js")>())
    .JudgeError,
  FULL_WORKFLOW: "full.yml",
  CI_JOB: "check",
  SCAN_JOB: "scan",
  job: vi.fn(),
  releaseProofOn: vi.fn(),
  readPr: vi.fn(),
  gatherChecks: vi.fn(),
  gatherAppChecks: vi.fn(),
  fullWorkflowPresent: vi.fn(),
  trailFromRecord: vi.fn(),
  approvedHead: vi.fn(),
  sendBackStanding: vi.fn(),
  fullRunListArgs: (repo: string) => ["run", "list", "--repo", repo],
}));
vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(),
  reviewersOf: vi.fn(),
}));

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);
const RUN = {
  databaseId: 9,
  headSha: HEAD,
  status: "in_progress",
  url: "https://github.com/o/r/actions/runs/9",
};
const ITEMS = new Map<number, ReadyItem>([
  [
    2230,
    { number: 2230, priority: 1, unblocks: 0, class: "standard", score: 0 },
  ],
]);

const row = (overrides: Record<string, unknown> = {}) => ({
  number: 7,
  headRefOid: HEAD,
  mergeStateStatus: "CLEAN",
  body: "Summary.\n\nRefs #2230\n",
  reviews: [],
  comments: [],
  ...overrides,
});

const statusAt = (state: string) =>
  JSON.stringify({
    state: "pending",
    statuses: [{ context: "kore/evidence", state }],
  });

const repoRead = { context: contextWith({}), root: "/repo", repo: "o/r" };
const APP = { app: true as const, platform: "corekraft/kore" };

const viewWith = () => ({
  baseSha: OLD,
  body: "",
  comments: [],
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
});

const checksWith = () => ({
  ci: { result: "pass" as const },
  scan: { result: "pass" as const },
  coverage: { result: "missing" as const },
  principlesReview: { result: "pass" as const },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(trailFromRecord).mockReturnValue(
    {} as ReturnType<typeof trailFromRecord>,
  );
  vi.mocked(approvedHead).mockReturnValue(false);
  vi.mocked(sendBackStanding).mockReturnValue(undefined);
  vi.mocked(openIssues).mockResolvedValue([]);
  vi.mocked(graphOf).mockReturnValue({ nodes: new Map(), edges: [] });
  vi.mocked(productsOf).mockReturnValue(new Map());
  vi.mocked(rankingOf).mockResolvedValue(null);
  vi.mocked(bdPriorities).mockResolvedValue(new Map());
  vi.mocked(itemsOf).mockReturnValue(ITEMS);
  vi.mocked(readPr).mockResolvedValue(viewWith());
  vi.mocked(reviewersOf).mockResolvedValue(["junners"]);
  vi.mocked(ownerLoginFor).mockResolvedValue("junners");
  vi.mocked(gatherChecks).mockResolvedValue(checksWith());
  vi.mocked(fullWorkflowPresent).mockResolvedValue(true);
  vi.mocked(gh).mockResolvedValue(statusAt("success"));
  vi.mocked(verdictCarryOn).mockResolvedValue(false);
});

function runsListed(runs: Record<string, unknown>[], present = true) {
  vi.mocked(listRows).mockResolvedValue([row()]);
  vi.mocked(gh).mockImplementation((_c, args) =>
    Promise.resolve(
      args[0] === "run" ? JSON.stringify(runs) : statusAt("success"),
    ),
  );
  vi.mocked(fullWorkflowPresent).mockResolvedValue(present);
}

const fullRunListCalls = () => [
  ...vi.mocked(gh).mock.calls.filter((call) => call[1][0] === "run"),
  ...vi.mocked(listRows).mock.calls.filter((call) => call[3][0] === "run"),
];

const readOnce = () =>
  readMergeQueue(repoRead.context, repoRead.root, repoRead.repo);

describe("readMergeQueue: one full run list for a read pass", () => {
  it("lists the full runs once for a read pass over several unapproved pull requests", async () => {
    runsListed([RUN]);
    vi.mocked(listRows).mockResolvedValue([
      row(),
      row({ number: 8, headRefOid: OLD }),
    ]);
    await readOnce();
    expect(fullRunListCalls()).toHaveLength(1);
  });

  it("hands the coverage check the runs it listed, so it lists none of its own", async () => {
    runsListed([RUN]);
    await readOnce();
    expect(vi.mocked(gatherChecks).mock.calls[0]?.[2]).toMatchObject({
      runs: [RUN],
    });
  });

  it("lists the full runs again on the next read, so a run dispatched since is seen", async () => {
    runsListed([RUN]);
    const [first] = (await readOnce()).prs;
    runsListed([{ ...RUN, status: "completed" }]);
    const [second] = (await readOnce()).prs;
    expect(fullRunListCalls()).toHaveLength(2);
    expect(first).toMatchObject({ fullRunInFlight: true });
    expect(second).toMatchObject({ fullRunInFlight: false });
  });

  it("lists no full runs when every pull request is approved", async () => {
    runsListed([RUN]);
    vi.mocked(approvedHead).mockReturnValue(true);
    vi.mocked(trailFromRecord).mockReturnValue(
      {} as ReturnType<typeof trailFromRecord>,
    );
    await readOnce();
    expect(fullRunListCalls()).toHaveLength(0);
  });
});

describe("readMergeQueue: an app repository's full run list", () => {
  it("lists the full runs once when full.yml is on the default branch, and hands them to the app checks", async () => {
    runsListed([RUN]);
    vi.mocked(gatherAppChecks).mockResolvedValue({
      checks: checksWith(),
      unverified: [],
    });
    await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo, APP);
    expect(fullRunListCalls()).toHaveLength(1);
    expect(vi.mocked(gatherAppChecks).mock.calls[0]?.[2]).toMatchObject({
      runs: [RUN],
    });
  });

  it("lists no full runs when full.yml is not on the default branch", async () => {
    runsListed([RUN], false);
    vi.mocked(gatherAppChecks).mockResolvedValue({
      checks: checksWith(),
      unverified: [],
    });
    await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo, APP);
    expect(fullRunListCalls()).toHaveLength(0);
  });
});
