import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReadyItem } from "../queue/index.js";
import {
  approvedHead,
  carriedTrailOf,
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
import { listRows } from "./queue-gh.js";
import { evidenceAt, fullRunsOf } from "./queue-judge-reads.js";
import {
  graphOf,
  openIssues,
  productsOf,
  rankingOf,
} from "./queue-lanes-ready.js";
import { readMergeQueue } from "./queue-merge-read.js";
import { itemsOf, verdictCarryOn } from "../queue/index.js";

vi.mock("./queue-gh.js", () => ({ listRows: vi.fn() }));
vi.mock("./queue-judge-reads.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./queue-judge-reads.js")>()),
  judgeRead: (read: () => Promise<unknown>) => read(),
  evidenceAt: vi.fn(),
  fullRunsOf: vi.fn(),
}));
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
  ignoredVerdictLine: vi.fn(),
  trustOf: vi.fn(() => Promise.resolve(undefined)),
  localFlagOn: vi.fn(),
  authoredOf: vi.fn(async () => ({ reviews: [], comments: [] })),
  JudgeError: (await importOriginal<typeof import("../judge/index.js")>())
    .JudgeError,
  CI_JOB: "check",
  SCAN_JOB: "scan",
  FULL_WORKFLOW: "full.yml",
  job: vi.fn(),
  releaseProofOn: vi.fn(),
  readPr: vi.fn(),
  gatherChecks: vi.fn(),
  gatherAppChecks: vi.fn(),
  fullWorkflowPresent: vi.fn(),
  isLightPullRequest: vi.fn(),
  withLightReview: (checks: unknown) => checks,
  lightHeadsOf: async () => [],
  trailFromRecord: vi.fn(),
  approvedHead: vi.fn(),
  carriedTrailOf: vi.fn(),
  sendBackStanding: vi.fn(),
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
  vi.mocked(trailFromRecord).mockReturnValue({ approvals: [], sendBacks: [] });
  vi.mocked(carriedTrailOf).mockResolvedValue({
    approvals: [],
    sendBacks: [],
  } as never);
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
  vi.mocked(evidenceAt).mockImplementation(async (_scope, pull) => pull.head);
  vi.mocked(fullRunsOf).mockResolvedValue([]);
  vi.mocked(verdictCarryOn).mockResolvedValue(false);
  vi.mocked(fullWorkflowPresent).mockResolvedValue(true);
  vi.mocked(listRows).mockResolvedValue([row()]);
});

const readOnce = () =>
  readMergeQueue(repoRead.context, repoRead.root, repoRead.repo);

describe("readMergeQueue: one full run list for a read pass", () => {
  it("lists the full runs once for a read pass over several unapproved pull requests", async () => {
    vi.mocked(listRows).mockResolvedValue([
      row(),
      row({ number: 8, headRefOid: OLD }),
    ]);
    await readOnce();
    expect(fullRunsOf).toHaveBeenCalledTimes(1);
  });

  it("hands the coverage check the runs it listed, so it lists none of its own", async () => {
    vi.mocked(fullRunsOf).mockResolvedValue([RUN]);
    await readOnce();
    expect(vi.mocked(gatherChecks).mock.calls[0]?.[2]).toMatchObject({
      repo: "o/r",
      runs: [RUN],
    });
  });

  it("lists the full runs again on the next read, so a run dispatched since is seen", async () => {
    vi.mocked(fullRunsOf)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([RUN]);
    const [first] = (await readOnce()).prs;
    const [second] = (await readOnce()).prs;
    expect(fullRunsOf).toHaveBeenCalledTimes(2);
    expect(first).toMatchObject({ fullRunInFlight: false });
    expect(second).toMatchObject({ fullRunInFlight: true });
  });

  it("lists no full runs when every pull request is approved", async () => {
    vi.mocked(approvedHead).mockReturnValue(true);
    await readOnce();
    expect(fullRunsOf).not.toHaveBeenCalled();
  });
});

describe("readMergeQueue: an app repository's full run list", () => {
  it("lists the app repository's full runs once, and hands them to the app checks", async () => {
    vi.mocked(fullRunsOf).mockResolvedValue([RUN]);
    vi.mocked(gatherAppChecks).mockResolvedValue({
      checks: checksWith(),
      unverified: [],
    });
    await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo, APP);
    expect(fullRunsOf).toHaveBeenCalledTimes(1);
    expect(fullRunsOf).toHaveBeenCalledWith(
      repoRead.context,
      repoRead.repo,
      repoRead.root,
      true,
    );
    expect(vi.mocked(gatherAppChecks).mock.calls[0]?.[2]).toMatchObject({
      runs: [RUN],
    });
  });
});

describe("readMergeQueue: the principles check carries a verdict across a merge of main", () => {
  const onMain = () => ({ ...viewWith(), baseRefName: "main" }) as never;

  it("hands the checks the carry of the PR's base branch while verdict-carry is on", async () => {
    vi.mocked(verdictCarryOn).mockResolvedValue(true);
    vi.mocked(readPr).mockResolvedValue(onMain());
    await readOnce();
    expect(vi.mocked(gatherChecks).mock.calls[0]?.[2]).toMatchObject({
      carry: { base: "main", carryOn: true },
    });
  });

  it("hands the checks a carry that is off while verdict-carry is off", async () => {
    vi.mocked(readPr).mockResolvedValue(onMain());
    await readOnce();
    expect(vi.mocked(gatherChecks).mock.calls[0]?.[2]).toMatchObject({
      carry: { base: "main", carryOn: false },
    });
  });
});
