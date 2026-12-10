import { beforeEach, describe, expect, it, vi } from "vitest";
import { evidenceAt, fullRunsOf } from "./queue-judge-reads.js";
import type { ReadyItem } from "../queue/index.js";
import {
  approvedHead,
  gatherChecks,
  job,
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
import { readMergeQueue, type ReadMode } from "./queue-merge-read.js";
import { itemsOf, verdictCarryOn } from "../queue/index.js";

vi.mock("./queue-gh.js", () => ({ gh: vi.fn(), listRows: vi.fn() }));
vi.mock("./queue-judge-reads.js", () => ({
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
  JudgeError: (await importOriginal<typeof import("../judge/index.js")>())
    .JudgeError,
  CI_JOB: "check",
  SCAN_JOB: "scan",
  FULL_WORKFLOW: "full.yml",
  job: vi.fn(),
  readPr: vi.fn(),
  gatherChecks: vi.fn(),
  gatherAppChecks: vi.fn(),
  isLightPullRequest: vi.fn(),
  withLightReview: (checks: unknown) => checks,
  fullWorkflowPresent: vi.fn(),
  trailFromRecord: vi.fn(),
  carriedTrailOf: vi.fn(async () => ({ approvals: [], sendBacks: [] })),
  approvedHead: vi.fn(),
  sendBackStanding: vi.fn(),
  releaseProofOn: vi.fn(),
}));
vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(),
  reviewersOf: vi.fn(),
}));

const HEAD = "a".repeat(40);
const TRAIL = { approvals: [], sendBacks: [] };
const ITEMS = new Map<number, ReadyItem>([
  [
    2230,
    { number: 2230, priority: 1, unblocks: 0, class: "standard", score: 0 },
  ],
]);
const PLATFORM: ReadMode = { app: false };
const APP: ReadMode = { app: true, platform: "kore" };
const VIEW = {
  baseSha: "b".repeat(40),
  body: "",
  comments: [],
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
};

const row = (overrides: Record<string, unknown> = {}) => ({
  number: 7,
  headRefOid: HEAD,
  mergeStateStatus: "CLEAN",
  body: "Summary.\n\nRefs #2230\n",
  reviews: [],
  comments: [],
  ...overrides,
});

const context = contextWith({});

const read = (mode: ReadMode = PLATFORM) =>
  readMergeQueue(context, "/repo", "o/r", mode);

const pendingOnly = (...names: string[]) =>
  vi.mocked(job).mockImplementation((_view, name) => ({
    result: names.includes(name) ? "pending" : "pass",
  }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(openIssues).mockResolvedValue([]);
  vi.mocked(graphOf).mockReturnValue({ nodes: new Map(), edges: [] });
  vi.mocked(productsOf).mockReturnValue(new Map());
  vi.mocked(rankingOf).mockResolvedValue(null);
  vi.mocked(bdPriorities).mockResolvedValue(new Map());
  vi.mocked(itemsOf).mockReturnValue(ITEMS);
  vi.mocked(readPr).mockResolvedValue(VIEW);
  vi.mocked(reviewersOf).mockResolvedValue(["junners"]);
  vi.mocked(ownerLoginFor).mockResolvedValue("junners");
  vi.mocked(gh).mockResolvedValue(
    JSON.stringify({
      state: "success",
      statuses: [{ context: "kore/evidence", state: "success" }],
    }),
  );
  vi.mocked(gatherChecks).mockResolvedValue({
    ci: { result: "pass" },
    scan: { result: "pass" },
    coverage: { result: "missing" },
    principlesReview: { result: "pass" },
  });
  vi.mocked(trailFromRecord).mockReturnValue(TRAIL);
  vi.mocked(approvedHead).mockReturnValue(true);
  vi.mocked(sendBackStanding).mockReturnValue(undefined);
  vi.mocked(verdictCarryOn).mockResolvedValue(true);
  vi.mocked(listRows).mockResolvedValue([row()]);
  pendingOnly();
  vi.mocked(evidenceAt).mockImplementation(async (_scope, head) => head);
  vi.mocked(fullRunsOf).mockResolvedValue([]);
});

describe("readMergeQueue: the required checks at the head of an approved PR", () => {
  it("names the required check that is still pending at the head, when verdict-carry is on", async () => {
    pendingOnly("check");

    const [pr] = (await read()).prs;

    expect(readPr).toHaveBeenCalledWith(context, "/repo", "o/r", 7);
    expect(job).toHaveBeenCalledWith(VIEW, "check");
    expect(pr?.pendingChecks).toEqual(["check"]);
  });

  it("names both required checks when both are pending", async () => {
    pendingOnly("check", "scan");

    const [pr] = (await read()).prs;

    expect(pr?.pendingChecks).toEqual(["check", "scan"]);
  });

  it("names none when every required check has finished", async () => {
    const [pr] = (await read()).prs;

    expect(pr?.pendingChecks).toEqual([]);
  });

  it("reads no check at the head when verdict-carry is off, so the plan stays as it is", async () => {
    vi.mocked(verdictCarryOn).mockResolvedValue(false);
    pendingOnly("check");

    const [pr] = (await read()).prs;

    expect(readPr).not.toHaveBeenCalled();
    expect(pr?.pendingChecks).toBeUndefined();
  });

  it("reads no check for a head that is not approved, since it cannot land", async () => {
    vi.mocked(approvedHead).mockReturnValue(false);
    pendingOnly("check");

    const [pr] = (await read()).prs;

    expect(pr?.pendingChecks).toBeUndefined();
  });

  it("in app mode waits only for the check job, because the app judge does not require scan", async () => {
    pendingOnly("check", "scan");

    const [pr] = (await read(APP)).prs;

    expect(job).not.toHaveBeenCalledWith(VIEW, "scan");
    expect(pr?.pendingChecks).toEqual(["check"]);
  });
});
