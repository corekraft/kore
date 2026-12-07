import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReadyItem } from "../queue/index.js";
import { gatherChecks, readPr } from "../judge/index.js";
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
vi.mock("../queue/index.js", () => ({ itemsOf: vi.fn() }));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  FULL_WORKFLOW: "full.yml",
  readPr: vi.fn(),
  gatherChecks: vi.fn(),
  gatherAppChecks: vi.fn(),
  fullWorkflowPresent: vi.fn(),
}));
vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(),
  reviewersOf: vi.fn(),
}));

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);
const APPROVED_AT = "2026-01-02T03:00:00Z";
const SENT_AT = "2026-01-02T04:00:00Z";

const judgeApproval = (commit: string, at: string) => ({
  author: { login: "kore-judge[bot]" },
  state: "APPROVED",
  body: "sender: judge kore-judge (judge approve)",
  commit: { oid: commit },
  submittedAt: at,
});

const sentBack = (head: string, at: string) => ({
  author: { login: "kore-judge[bot]" },
  body: `sender: judge kore-judge (judge send-back)\nSent back by the judge: the diff is empty\n\nhead ${head}`,
  createdAt: at,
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
  reviews: [judgeApproval(HEAD, APPROVED_AT)],
  comments: [],
  ...overrides,
});

const statusAt = () =>
  JSON.stringify({
    state: "pending",
    statuses: [{ context: "kore/evidence", state: "success" }],
  });

const repoRead = { context: contextWith({}), root: "/repo", repo: "o/r" };

type Checks = Awaited<ReturnType<typeof gatherChecks>>;
type PrView = Awaited<ReturnType<typeof readPr>>;

const viewWith = (): PrView => ({
  baseSha: OLD,
  body: "",
  comments: [],
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
});

const passing: Checks = {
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
  vi.mocked(readPr).mockResolvedValue(viewWith());
  vi.mocked(reviewersOf).mockResolvedValue(["junners"]);
  vi.mocked(ownerLoginFor).mockResolvedValue("junners");
  vi.mocked(gatherChecks).mockResolvedValue(passing);
  vi.mocked(gh).mockResolvedValue(statusAt());
});

describe("readMergeQueue: a head the judge sent back", () => {
  it("does not count a head the judge sent back after approving it, so the queue does not plan it as landable", async () => {
    vi.mocked(listRows).mockResolvedValue([
      row({ comments: [sentBack(HEAD, SENT_AT)] }),
    ]);
    const [pr] = (
      await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo)
    ).prs;
    expect(pr?.approved).toBe(false);
  });

  it("reads the next head as approved when the first is sent back, so the queue passes the first over and lands the next", async () => {
    vi.mocked(listRows).mockResolvedValue([
      row({ number: 7, comments: [sentBack(HEAD, SENT_AT)] }),
      row({
        number: 8,
        headRefOid: OLD,
        reviews: [judgeApproval(OLD, APPROVED_AT)],
      }),
    ]);
    const prs = (
      await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo)
    ).prs;
    expect(prs.map((pr) => [pr.number, pr.approved])).toEqual([
      [7, false],
      [8, true],
    ]);
  });

  it("names a refusal for a head whose comments cannot be read, instead of an unhandled error", async () => {
    vi.mocked(listRows).mockResolvedValue([row({ comments: "not a list" })]);
    await expect(
      readMergeQueue(repoRead.context, repoRead.root, repoRead.repo),
    ).rejects.toThrow(/unreadable reviews or comments for PR #7/);
  });

  it("does not read full-run facts, so dispatches no full run, for a head the judge sent back", async () => {
    vi.mocked(listRows).mockResolvedValue([
      row({ comments: [sentBack(HEAD, SENT_AT)] }),
    ]);
    await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo);
    expect(gatherChecks).not.toHaveBeenCalled();
  });

  it("still reads the full-run facts of an unapproved head that was never sent back", async () => {
    vi.mocked(listRows).mockResolvedValue([row({ reviews: [] })]);
    await readMergeQueue(repoRead.context, repoRead.root, repoRead.repo);
    expect(gatherChecks).toHaveBeenCalled();
  });
});
