import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  approvedHead,
  gatherChecks,
  lightPrinciplesOf,
  readPr,
  sendBackStanding,
  trailFromRecord,
  type Check,
  type PrView,
} from "../judge/index.js";
import { itemsOf } from "../queue/index.js";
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

vi.mock("./queue-gh.js", () => ({ gh: vi.fn(), listRows: vi.fn() }));
vi.mock("./queue-bd.js", () => ({ bdPriorities: vi.fn() }));
vi.mock("./queue-lanes-ready.js", () => ({
  openIssues: vi.fn(),
  graphOf: vi.fn(),
  productsOf: vi.fn(),
  rankingOf: vi.fn(),
}));
vi.mock("../queue/index.js", () => ({ itemsOf: vi.fn() }));
vi.mock("../judge/index.js", () => ({
  FULL_WORKFLOW: "full.yml",
  approvedHead: vi.fn(),
  gatherAppChecks: vi.fn(),
  gatherChecks: vi.fn(),
  fullWorkflowPresent: vi.fn(),
  lightPrinciplesOf: vi.fn(),
  readPr: vi.fn(),
  releaseProofOn: vi.fn(),
  sendBackStanding: vi.fn(),
  trailFromRecord: vi.fn(),
}));
vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(),
  reviewersOf: vi.fn(),
}));

const HEAD = "a".repeat(40);
const PASS: Check = { result: "pass" };
const MISSING: Check = { result: "missing", detail: "no review comment" };
const VIEW: PrView = {
  baseSha: "b".repeat(40),
  body: "Summary.\n\nRefs #2230\n",
  comments: [],
  headCommittedAt: undefined,
  headSha: HEAD,
  rollup: [],
};
const UNAPPROVED = {
  number: 7,
  headRefOid: HEAD,
  mergeStateStatus: "CLEAN",
  body: VIEW.body,
  reviews: [],
  comments: [],
};
const EVIDENCE = JSON.stringify({
  state: "pending",
  statuses: [{ context: "kore/evidence", state: "success" }],
});
const repo = { context: contextWith({}), root: "/repo", repo: "o/r" };

function rowsBy(): void {
  vi.mocked(listRows).mockImplementation((_c, _r, _root, args) =>
    Promise.resolve(args[0] === "run" ? [] : [UNAPPROVED]),
  );
}

async function factsOf() {
  const [pr] = (await readMergeQueue(repo.context, repo.root, repo.repo)).prs;
  return pr;
}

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
  vi.mocked(itemsOf).mockReturnValue(new Map());
  vi.mocked(readPr).mockResolvedValue(VIEW);
  vi.mocked(reviewersOf).mockResolvedValue(["junners"]);
  vi.mocked(ownerLoginFor).mockResolvedValue("junners");
  vi.mocked(gatherChecks).mockResolvedValue({
    ci: PASS,
    scan: PASS,
    coverage: { result: "missing" },
    principlesReview: MISSING,
  });
  vi.mocked(gh).mockResolvedValue(EVIDENCE);
  rowsBy();
});

describe("readMergeQueue: the review check of an unapproved light pull request", () => {
  it("is ready except coverage when it is light and has no review comment", async () => {
    vi.mocked(lightPrinciplesOf).mockResolvedValue(PASS);
    expect(await factsOf()).toMatchObject({ readyExceptCoverage: true });
  });

  it("is not ready except coverage when it is light and its head has a failed verdict", async () => {
    vi.mocked(lightPrinciplesOf).mockResolvedValue({
      result: "fail",
      detail: "2 violations",
    });
    expect(await factsOf()).toMatchObject({ readyExceptCoverage: false });
  });

  it("is not ready except coverage when it is not light and has no review comment", async () => {
    vi.mocked(lightPrinciplesOf).mockResolvedValue(undefined);
    expect(await factsOf()).toMatchObject({ readyExceptCoverage: false });
  });

  it("is not ready except coverage when it is light and a failed verdict stands beside a passing review comment", async () => {
    vi.mocked(gatherChecks).mockResolvedValue({
      ci: PASS,
      scan: PASS,
      coverage: { result: "missing" },
      principlesReview: PASS,
    });
    vi.mocked(lightPrinciplesOf).mockResolvedValue({
      result: "fail",
      detail: "2 violations",
    });
    expect(await factsOf()).toMatchObject({ readyExceptCoverage: false });
  });

  it("is ready except coverage when it is not light and its review comment passes", async () => {
    vi.mocked(gatherChecks).mockResolvedValue({
      ci: PASS,
      scan: PASS,
      coverage: { result: "missing" },
      principlesReview: PASS,
    });
    vi.mocked(lightPrinciplesOf).mockResolvedValue(undefined);
    expect(await factsOf()).toMatchObject({ readyExceptCoverage: true });
  });
});
