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
import { itemsOf } from "../queue/index.js";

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
  isLightPullRequest: vi.fn(),
  withLightReview: (checks: unknown) => checks,
  fullWorkflowPresent: vi.fn(),
  trailFromRecord: vi.fn(),
  approvedHead: vi.fn(),
  sendBackStanding: vi.fn(),
}));
vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(),
  reviewersOf: vi.fn(),
}));

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);
const APPROVED_AT = "2026-01-02T03:00:00Z";

const judgeApproval = (commit: string, at = APPROVED_AT) => ({
  author: { login: "kore-judge[bot]" },
  state: "APPROVED",
  body: "sender: judge kore-judge (judge approve)",
  commit: { oid: commit },
  submittedAt: at,
});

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
  reviews: [judgeApproval(HEAD)],
  comments: [],
  ...overrides,
});

const statusAt = (state: string | undefined) =>
  JSON.stringify({
    state: "pending",
    statuses: state === undefined ? [] : [{ context: "kore/evidence", state }],
  });

const repoRead = { context: contextWith({}), root: "/repo", repo: "o/r" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(trailFromRecord).mockImplementation((value) => {
    const reviews =
      (value as { reviews?: { commit: { oid: string } }[] }).reviews ?? [];
    return {
      approvals: reviews.map((review) => ({ commit: review.commit.oid })),
      sendBacks: [],
    } as unknown as ReturnType<typeof trailFromRecord>;
  });
  vi.mocked(approvedHead).mockImplementation((trail, head) =>
    trail.approvals.some((approval) => approval.commit === head),
  );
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
  vi.mocked(gh).mockResolvedValue(statusAt("success"));
});

describe("readMergeQueue", () => {
  it("reads each open pull request's head, merge state, approval and referenced issue", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    vi.mocked(gh).mockResolvedValue(statusAt("success"));
    const input = await readMergeQueue(
      repoRead.context,
      repoRead.root,
      repoRead.repo,
    );
    expect(vi.mocked(listRows).mock.calls[0]?.[3]).toEqual([
      "pr",
      "list",
      "--state",
      "open",
      "--json",
      "number,headRefOid,mergeStateStatus,body,reviews,comments",
    ]);
    expect(input.prs).toEqual([
      {
        number: 7,
        head: HEAD,
        approved: true,
        held: false,
        behindMain: false,
        evidenceHead: HEAD,
        issue: 2230,
        readyExceptCoverage: false,
        fullRunInFlight: false,
      },
    ]);
  });

  it("counts an approval only on the head it is for, never on an older commit", async () => {
    vi.mocked(listRows).mockResolvedValue([
      row({ reviews: [{ state: "APPROVED", commit: { oid: OLD } }] }),
    ]);
    vi.mocked(gh).mockResolvedValue(statusAt("success"));
    const [pr] = (
      await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo)
    ).prs;
    expect(pr?.approved).toBe(false);
  });

  it("marks a pull request behind main, and reads no evidence for it", async () => {
    vi.mocked(listRows).mockResolvedValue([
      row({ mergeStateStatus: "BEHIND" }),
    ]);
    const [pr] = (
      await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo)
    ).prs;
    expect(pr).toMatchObject({ behindMain: true, evidenceHead: undefined });
    expect(gh).not.toHaveBeenCalled();
  });
});

describe("readMergeQueue: evidence and priorities", () => {
  it("reads the kore/evidence status at the head, and names no evidence unless it succeeded", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    vi.mocked(gh).mockResolvedValue(statusAt("failure"));
    const [pr] = (
      await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo)
    ).prs;
    expect(vi.mocked(gh).mock.calls[0]?.[1]).toEqual([
      "api",
      `repos/o/r/commits/${HEAD}/status`,
    ]);
    expect(pr?.evidenceHead).toBeUndefined();
  });

  it("refuses an unreadable commit status, naming the head and the rerun", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    vi.mocked(gh).mockResolvedValue("<html>not json</html>");
    await expect(
      readMergeQueue(repoRead.context, repoRead.root, repoRead.repo),
    ).rejects.toThrow(`unreadable commit status for ${HEAD.slice(0, 7)}`);
  });

  it("leaves a pull request with no referenced issue out of the priorities, and reports the ranking", async () => {
    vi.mocked(listRows).mockResolvedValue([row({ body: "No reference." })]);
    vi.mocked(gh).mockResolvedValue(statusAt("success"));
    vi.mocked(rankingOf).mockResolvedValue({
      products: new Map(),
      capabilities: new Map(),
    });
    const input = await readMergeQueue(
      repoRead.context,
      repoRead.root,
      repoRead.repo,
    );
    expect(input.prs[0]?.issue).toBeUndefined();
    expect(input.ranked).toBe(true);
    expect(input.priorities).toBe(ITEMS);
  });
});

type Checks = Awaited<ReturnType<typeof gatherChecks>>;
type CheckResult = Checks["ci"]["result"];
type PrView = Awaited<ReturnType<typeof readPr>>;

const viewWith = (): PrView => ({
  baseSha: OLD,
  body: "",
  comments: [],
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
});

const checksWith = (
  overrides: { ci?: CheckResult; coverage?: CheckResult } = {},
): Checks => ({
  ci: { result: overrides.ci ?? "pass" },
  scan: { result: "pass" },
  coverage: { result: overrides.coverage ?? "missing" },
  principlesReview: { result: "pass" },
});

const rowsBy = (runs: Record<string, unknown>[] = []) =>
  vi
    .mocked(listRows)
    .mockImplementation((_c, _r, _root, args) =>
      Promise.resolve(args[0] === "run" ? runs : [unapproved]),
    );

const unapproved = row({ reviews: [] });

describe("readMergeQueue: the full dispatch facts of an unapproved pull request", () => {
  async function factsOf() {
    const [pr] = (
      await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo)
    ).prs;
    return pr;
  }

  it("is ready except coverage when CI, scan, evidence and review pass and no full run exists", async () => {
    rowsBy();
    expect(await factsOf()).toMatchObject({
      approved: false,
      readyExceptCoverage: true,
      fullRunInFlight: false,
    });
  });

  it("is not ready except coverage when CI fails, even with the rest passing", async () => {
    rowsBy();
    vi.mocked(gatherChecks).mockResolvedValue(checksWith({ ci: "fail" }));
    expect(await factsOf()).toMatchObject({ readyExceptCoverage: false });
  });

  it("is not ready except coverage when the full suites already pass on the head", async () => {
    rowsBy();
    vi.mocked(gatherChecks).mockResolvedValue(checksWith({ coverage: "pass" }));
    expect(await factsOf()).toMatchObject({ readyExceptCoverage: false });
  });

  it("is not ready except coverage without a kore/evidence success on the head", async () => {
    rowsBy();
    vi.mocked(gh).mockResolvedValue(statusAt("failure"));
    expect(await factsOf()).toMatchObject({ readyExceptCoverage: false });
  });

  it("sees a full run in flight for its head, so no second dispatch is planned", async () => {
    rowsBy([{ databaseId: 9, headSha: HEAD, status: "in_progress" }]);
    expect(await factsOf()).toMatchObject({
      readyExceptCoverage: true,
      fullRunInFlight: true,
    });
  });

  it("does not count a settled run for its head as in flight", async () => {
    rowsBy([{ databaseId: 9, headSha: HEAD, status: "completed" }]);
    expect(await factsOf()).toMatchObject({ fullRunInFlight: false });
  });

  it("reads no judge checks for an approved pull request", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    expect(await factsOf()).toMatchObject({
      approved: true,
      readyExceptCoverage: false,
      fullRunInFlight: false,
    });
    expect(gatherChecks).not.toHaveBeenCalled();
  });
});

describe("readMergeQueue: an app repository with no full.yml on its default branch", () => {
  it("reads no full run list, so an unapproved pull request plans no dispatch", async () => {
    vi.mocked(fullWorkflowPresent).mockResolvedValue(false);
    vi.mocked(gatherAppChecks).mockResolvedValue({
      checks: checksWith({ ci: "pass", coverage: "pass" }),
      unverified: [],
    });
    rowsBy([{ databaseId: 9, headSha: HEAD, status: "in_progress" }]);
    const [pr] = (
      await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo, {
        app: true,
        platform: "corekraft/kore",
      })
    ).prs;
    expect(
      vi.mocked(listRows).mock.calls.some((call) => call[3][0] === "run"),
    ).toBe(false);
    expect(pr).toMatchObject({
      readyExceptCoverage: false,
      fullRunInFlight: false,
    });
  });
});
