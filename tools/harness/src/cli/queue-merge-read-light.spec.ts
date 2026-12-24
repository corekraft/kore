import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReadyItem } from "../queue/index.js";
import {
  approvedHead,
  fullWorkflowPresent,
  gatherAppChecks,
  gatherChecks,
  lightHeadsOf,
  isLightPullRequest,
  readPr,
  withLightReview,
  sendBackStanding,
  trailFromRecord,
  trustOf,
} from "../judge/index.js";
import type { AppChecks, PrView } from "../judge/index.js";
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
import { evidenceAt, fullRunsOf } from "./queue-judge-reads.js";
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
vi.mock("./queue-judge-reads.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./queue-judge-reads.js")>()),
  judgeRead: (read: () => Promise<unknown>) => read(),
  evidenceAt: vi.fn(),
  fullRunsOf: vi.fn(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  localFlagOn: vi.fn(),
  authoredOf: vi.fn(async () => ({ reviews: [], comments: [] })),
  JudgeError: (await importOriginal<typeof import("../judge/index.js")>())
    .JudgeError,
  withLightReview: vi.fn(),
  lightHeadsOf: vi.fn(),
  trustOf: vi.fn(() => Promise.resolve(undefined)),
  ignoredVerdictLine: (
    await importOriginal<typeof import("../judge/index.js")>()
  ).ignoredVerdictLine,
  FULL_WORKFLOW: "full.yml",
  readPr: vi.fn(),
  gatherChecks: vi.fn(),
  gatherAppChecks: vi.fn(),
  isLightPullRequest: vi.fn(),
  releaseProofOn: vi.fn(),
  fullRunListArgs: () => ["run", "list"],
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

const ITEMS = new Map<number, ReadyItem>([
  [
    2230,
    { number: 2230, priority: 1, unblocks: 0, class: "standard", score: 0 },
  ],
]);

const unapproved = {
  number: 7,
  headRefOid: HEAD,
  mergeStateStatus: "CLEAN",
  body: "Summary.\n\nRefs #2230\n",
  reviews: [],
  comments: [],
};

const statusAt = JSON.stringify({
  state: "pending",
  statuses: [{ context: "kore/evidence", state: "success" }],
});

const repoRead = { context: contextWith({}), root: "/repo", repo: "o/r" };

const viewWith = (): PrView => ({
  baseSha: OLD,
  body: "",
  comments: [],
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
});

const checksWithNoReview = (): AppChecks["checks"] => ({
  ci: { result: "pass" },
  scan: { result: "pass" },
  coverage: { result: "missing" },
  principlesReview: { result: "missing" },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(trailFromRecord).mockReturnValue({
    approvals: [],
    sendBacks: [],
  } as unknown as ReturnType<typeof trailFromRecord>);
  vi.mocked(approvedHead).mockReturnValue(false);
  vi.mocked(sendBackStanding).mockReturnValue(undefined);
  vi.mocked(openIssues).mockResolvedValue([]);
  vi.mocked(graphOf).mockReturnValue({ nodes: new Map(), edges: [] });
  vi.mocked(productsOf).mockReturnValue(new Map());
  vi.mocked(rankingOf).mockResolvedValue(null);
  vi.mocked(bdPriorities).mockResolvedValue(new Map());
  vi.mocked(itemsOf).mockReturnValue(ITEMS);
  vi.mocked(verdictCarryOn).mockResolvedValue(false);
  vi.mocked(readPr).mockResolvedValue(viewWith());
  vi.mocked(reviewersOf).mockResolvedValue(["junners"]);
  vi.mocked(ownerLoginFor).mockResolvedValue("junners");
  vi.mocked(fullWorkflowPresent).mockResolvedValue(true);
  vi.mocked(gatherChecks).mockResolvedValue(checksWithNoReview());
  vi.mocked(withLightReview).mockImplementation((checks) => checks);
  vi.mocked(lightHeadsOf).mockResolvedValue([HEAD]);
  vi.mocked(evidenceAt).mockImplementation(async (_scope, pull) => pull.head);
  vi.mocked(fullRunsOf).mockResolvedValue([]);
  vi.mocked(gh).mockImplementation(async (_c, args) =>
    args[0] === "run" ? "[]" : statusAt,
  );
  vi.mocked(listRows).mockImplementation((_c, _r, _root, args) =>
    Promise.resolve(args[0] === "run" ? [] : [unapproved]),
  );
});

describe("readMergeQueue prints the same verdict notice as the earlier review, for a verdict the trust leaves out", () => {
  it("writes the verdict notice to stderr for a light pull request", async () => {
    const outside = {
      author: "someone",
      type: "User",
      body: "principles-review: 1 violation",
      createdAt: "2026-12-24T00:00:00Z",
    };
    const stderr = vi.fn<(text: string) => void>();
    const { context } = repoRead;
    vi.mocked(readPr).mockResolvedValue({ ...viewWith(), comments: [outside] });
    vi.mocked(isLightPullRequest).mockResolvedValue(true);
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });

    await readMergeQueue(
      { ...context, deps: { ...context.deps, stderr } },
      repoRead.root,
      repoRead.repo,
    );

    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("Left out 1 comment on PR #"),
    );
  });
});

describe("readMergeQueue writes the verdict notice once per command, light or not", () => {
  it("writes the verdict notice once for a pull request that is not light", async () => {
    const outside = {
      author: "someone",
      type: "User",
      body: "principles-review: 1 violation",
      createdAt: "2026-12-24T00:00:00Z",
    };
    const stderr = vi.fn<(text: string) => void>();
    vi.mocked(readPr).mockResolvedValue({ ...viewWith(), comments: [outside] });
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });
    vi.mocked(isLightPullRequest).mockResolvedValue(false);

    await readMergeQueue(
      { ...repoRead.context, deps: { ...repoRead.context.deps, stderr } },
      repoRead.root,
      repoRead.repo,
    );

    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("Left out 1 comment on PR #"),
    );
  });

  it("writes the verdict notice once, not twice, for a light pull request", async () => {
    const outside = {
      author: "someone",
      type: "User",
      body: "principles-review: 1 violation",
      createdAt: "2026-12-24T00:00:00Z",
    };
    const stderr = vi.fn<(text: string) => void>();
    vi.mocked(readPr).mockResolvedValue({ ...viewWith(), comments: [outside] });
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });
    vi.mocked(isLightPullRequest).mockResolvedValue(true);

    await readMergeQueue(
      { ...repoRead.context, deps: { ...repoRead.context.deps, stderr } },
      repoRead.root,
      repoRead.repo,
    );

    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("Left out 1 comment on PR #"),
    );
  });
});

describe("readMergeQueue writes the verdict notice once for an app repository", () => {
  it("writes the verdict notice once for an app repository's pull request", async () => {
    const outside = {
      author: "someone",
      type: "User",
      body: "principles-review: 1 violation",
      createdAt: "2026-12-24T00:00:00Z",
    };
    const stderr = vi.fn<(text: string) => void>();
    vi.mocked(readPr).mockResolvedValue({ ...viewWith(), comments: [outside] });
    vi.mocked(gatherAppChecks).mockResolvedValue({
      checks: {
        ci: { result: "pass" },
        scan: { result: "pass" },
        coverage: { result: "pass" },
        principlesReview: { result: "pass" },
      },
      unverified: [],
    } as never);
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });

    await readMergeQueue(
      { ...repoRead.context, deps: { ...repoRead.context.deps, stderr } },
      repoRead.root,
      repoRead.repo,
      { app: true, platform: "corekraft/kore" },
    );

    expect(stderr).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining("Left out 1 comment on PR #"),
    );
  });
});

describe("readMergeQueue: a pull request with no review comment, by its light path", () => {
  async function factsOf() {
    const [pr] = (
      await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo)
    ).prs;
    return pr;
  }

  it.each([
    [true, true],
    [false, false],
  ])(
    "with no review comment, light is %s, so readyExceptCoverage is %s",
    async (light, ready) => {
      vi.mocked(isLightPullRequest).mockResolvedValue(light);
      vi.mocked(withLightReview).mockImplementation((checks) =>
        light ? { ...checks, principlesReview: { result: "pass" } } : checks,
      );
      expect(await factsOf()).toMatchObject({ readyExceptCoverage: ready });
    },
  );

  it("hands the gathered checks, the view, the light verdict, the heads and the owner trust to the light review", async () => {
    const outside = { author: "a", type: "User", body: "", createdAt: "" };
    vi.mocked(readPr).mockResolvedValue({ ...viewWith(), comments: [outside] });
    vi.mocked(isLightPullRequest).mockResolvedValue(true);
    vi.mocked(trustOf).mockResolvedValue({ owner: "junners" });
    await factsOf();
    expect(withLightReview).toHaveBeenCalledWith(
      checksWithNoReview(),
      expect.objectContaining({ comments: [outside] }),
      true,
      [HEAD],
      { owner: "junners" },
    );
  });

  it("hands the light review the heads the verdict carry counts, so a finding on a carried earlier head is read", async () => {
    vi.mocked(isLightPullRequest).mockResolvedValue(true);
    vi.mocked(lightHeadsOf).mockResolvedValue([HEAD, OLD]);
    await factsOf();
    expect(withLightReview).toHaveBeenCalledWith(
      checksWithNoReview(),
      viewWith(),
      true,
      [HEAD, OLD],
      undefined,
    );
  });

  it("reads no carried heads for a pull request that is not light", async () => {
    vi.mocked(isLightPullRequest).mockResolvedValue(false);
    await factsOf();
    expect(lightHeadsOf).not.toHaveBeenCalled();
  });
});
