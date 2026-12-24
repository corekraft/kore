import { beforeEach, describe, expect, it, vi } from "vitest";
import { evidenceAt, fullRunsOf } from "./queue-judge-reads.js";
import type { ReadyItem } from "../queue/index.js";
import {
  approvedHead,
  authoredOf,
  carriedTrailOf,
  JudgeError,
  gatherChecks,
  job,
  readPr,
  sendBackStanding,
  trailFromRecord,
} from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { ownerLoginFor, reviewersOf } from "./judge-owner.js";
import { bdPriorities } from "./queue-bd.js";
import { listRows } from "./queue-gh.js";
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
  judgeRead: async (read: () => Promise<unknown>) => {
    try {
      return await read();
    } catch {
      throw new Error("wrapped by judgeRead");
    }
  },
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
  FULL_WORKFLOW: "full.yml",
  CI_JOB: "check",
  SCAN_JOB: "scan",
  job: vi.fn(),
  readPr: vi.fn(),
  gatherChecks: vi.fn(),
  gatherAppChecks: vi.fn(),
  isLightPullRequest: vi.fn(),
  withLightReview: (checks: unknown) => checks,
  lightHeadsOf: async () => [],
  fullWorkflowPresent: vi.fn(),
  carriedTrailOf: vi.fn(),
  trailFromRecord: vi.fn(),
  approvedHead: vi.fn(),
  sendBackStanding: vi.fn(),
  releaseProofOn: vi.fn(),
}));
vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(),
  reviewersOf: vi.fn(),
}));

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);
const SENT = {
  head: HEAD,
  reason: "the diff is empty",
  login: "kore-judge",
  at: "2026-01-02T04:00:00Z",
};
const TRAIL = { approvals: [], sendBacks: [] };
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
const read = () =>
  readMergeQueue(repoRead.context, repoRead.root, repoRead.repo);

const passing = {
  ci: { result: "pass" },
  scan: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "pass" },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(openIssues).mockResolvedValue([]);
  vi.mocked(graphOf).mockReturnValue({ nodes: new Map(), edges: [] });
  vi.mocked(productsOf).mockReturnValue(new Map());
  vi.mocked(rankingOf).mockResolvedValue(null);
  vi.mocked(bdPriorities).mockResolvedValue(new Map());
  vi.mocked(itemsOf).mockReturnValue(ITEMS);
  vi.mocked(readPr).mockResolvedValue({
    baseSha: OLD,
    body: "",
    comments: [],
    headCommittedAt: undefined,
    headSha: HEAD,
    rollup: [],
  });
  vi.mocked(reviewersOf).mockResolvedValue(["junners"]);
  vi.mocked(ownerLoginFor).mockResolvedValue("junners");
  vi.mocked(gatherChecks).mockResolvedValue(passing as never);
  vi.mocked(trailFromRecord).mockReturnValue(TRAIL);
  vi.mocked(approvedHead).mockReturnValue(true);
  vi.mocked(sendBackStanding).mockReturnValue(undefined);
  vi.mocked(evidenceAt).mockImplementation(async (_scope, pull) => pull.head);
  vi.mocked(fullRunsOf).mockResolvedValue([]);
});

describe("readMergeQueue: the verdict a row is read with", () => {
  it("reads each row's trail with the owner's login, through the verdict reader", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    await read();
    expect(trailFromRecord).toHaveBeenCalledWith(
      expect.objectContaining({ number: 7 }),
      7,
      "junners",
    );
  });

  it("reads each open pull request's reviews and comments through REST, for that pull request", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    await read();
    expect(authoredOf).toHaveBeenCalledWith(
      repoRead.context,
      repoRead.root,
      repoRead.repo,
      7,
      expect.stringContaining("harness queue merge"),
    );
  });

  it("refuses the queue read when a head's reviews cannot be read through REST, instead of counting no approval", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    vi.mocked(authoredOf).mockRejectedValueOnce(
      new JudgeError("gh returned unreadable reviews or comments for PR #7."),
    );
    await expect(read()).rejects.toThrow("wrapped by judgeRead");
  });

  it("takes approved from the verdict rule on the row's trail and head", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    const [pr] = (await read()).prs;
    expect(approvedHead).toHaveBeenCalledWith(TRAIL, HEAD);
    expect(pr?.approved).toBe(true);
  });

  it("marks a head held, and not approved, when a send-back stands", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    vi.mocked(approvedHead).mockReturnValue(false);
    vi.mocked(sendBackStanding).mockReturnValue(SENT);
    const [pr] = (await read()).prs;
    expect(sendBackStanding).toHaveBeenCalledWith(TRAIL, HEAD);
    expect(pr).toMatchObject({ approved: false, held: true });
  });

  it("does not mark a head held when no send-back stands", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    const [pr] = (await read()).prs;
    expect(pr).toMatchObject({ held: false });
  });

  it("reads the full-run facts of a sent-back head as the queue does for any unapproved head", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    vi.mocked(approvedHead).mockReturnValue(false);
    vi.mocked(sendBackStanding).mockReturnValue(SENT);
    await read();
    expect(gatherChecks).toHaveBeenCalled();
  });

  it("names a refusal for a head whose review data cannot be read, instead of an unhandled error", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    vi.mocked(trailFromRecord).mockImplementation(() => {
      throw new JudgeError(
        "gh returned unreadable reviews or comments for PR #7, so the judge's approvals and send-backs cannot be read.",
      );
    });
    await expect(read()).rejects.toThrow("wrapped by judgeRead");
  });
});

describe("readMergeQueue: the carried verdict", () => {
  const CARRIED = {
    approvals: [
      {
        kind: "judge" as const,
        login: "kore-judge",
        commit: HEAD,
        at: "2026-01-02T03:00:00Z",
        carriedFrom: OLD,
      },
    ],
    sendBacks: [],
  };

  beforeEach(() => {
    vi.mocked(job).mockReturnValue({ result: "pass" } as never);
  });

  it("reads each row's trail through the verdict carry when verdict-carry is on", async () => {
    vi.mocked(verdictCarryOn).mockResolvedValue(true);
    vi.mocked(carriedTrailOf).mockResolvedValue(CARRIED);
    vi.mocked(listRows).mockResolvedValue([row()]);
    await read();
    expect(carriedTrailOf).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ root: "/repo", repo: "o/r" }),
      expect.objectContaining({ number: 7 }),
      7,
      "junners",
    );
  });

  it("takes approved and held from the carried trail, so a carried judge approval counts on the head", async () => {
    vi.mocked(verdictCarryOn).mockResolvedValue(true);
    vi.mocked(carriedTrailOf).mockResolvedValue(CARRIED);
    vi.mocked(listRows).mockResolvedValue([row()]);
    await read();
    expect(approvedHead).toHaveBeenCalledWith(CARRIED, HEAD);
    expect(sendBackStanding).toHaveBeenCalledWith(CARRIED, HEAD);
  });

  it("reads the uncarried trail and asks for no carry when verdict-carry is off", async () => {
    vi.mocked(verdictCarryOn).mockResolvedValue(false);
    vi.mocked(listRows).mockResolvedValue([row()]);
    await read();
    expect(carriedTrailOf).not.toHaveBeenCalled();
    expect(approvedHead).toHaveBeenCalledWith(TRAIL, HEAD);
  });
});

describe("readMergeQueue: the owner's login", () => {
  it("reports the judge read's failure when the owner's login cannot be read from the config", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    vi.mocked(ownerLoginFor).mockRejectedValue(
      new JudgeError("the harness config names no valid owner"),
    );
    await expect(read()).rejects.toThrow("wrapped by judgeRead");
  });

  it("passes the first head over and reads the next one as approved, when the first is sent back", async () => {
    vi.mocked(listRows).mockResolvedValue([
      row({ number: 7 }),
      row({ number: 8, headRefOid: OLD }),
    ]);
    vi.mocked(approvedHead).mockImplementation((_trail, head) => head === OLD);
    vi.mocked(sendBackStanding).mockImplementation((_trail, head) =>
      head === HEAD ? SENT : undefined,
    );
    const prs = (await read()).prs;
    expect(prs.map((pr) => [pr.number, pr.approved, pr.held])).toEqual([
      [7, false, true],
      [8, true, false],
    ]);
  });
});

describe("readMergeQueue: the evidence read's carry", () => {
  it("lets the evidence read carry a status only when verdict-carry is on", async () => {
    vi.mocked(listRows).mockResolvedValue([row()]);
    vi.mocked(job).mockReturnValue({ result: "pass" } as never);
    vi.mocked(verdictCarryOn).mockResolvedValue(true);
    await read();
    expect(vi.mocked(evidenceAt).mock.calls[0]?.[0]).toMatchObject({
      carryOn: true,
    });
    vi.mocked(verdictCarryOn).mockResolvedValue(false);
    await read();
    expect(vi.mocked(evidenceAt).mock.calls[1]?.[0]).toMatchObject({
      carryOn: false,
    });
  });
});
