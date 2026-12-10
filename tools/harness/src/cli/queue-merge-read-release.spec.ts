import { beforeEach, describe, expect, it, vi } from "vitest";
import { evidenceAt } from "./queue-judge-reads.js";
import { itemsOf } from "../queue/index.js";
import {
  approvedHead,
  releaseProofOn,
  sendBackStanding,
  trailFromRecord,
} from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { gh, listRows } from "./queue-gh.js";
import { graphOf } from "./queue-lanes-ready.js";
import { readMergeQueue } from "./queue-merge-read.js";

vi.mock("./queue-gh.js", () => ({ gh: vi.fn(), listRows: vi.fn() }));
vi.mock("./queue-judge-reads.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./queue-judge-reads.js")>()),
  evidenceAt: vi.fn(),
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
vi.mock("../judge/index.js", () => ({
  UPSTREAM_RULE: "judge-upstream-gate",
  RELEASE_BRANCH: "release-please--branches--main",
  releaseProofOn: vi.fn(),
  trailFromRecord: vi.fn(),
  approvedHead: vi.fn(),
  sendBackStanding: vi.fn(),
}));
vi.mock("./judge-owner.js", () => ({
  ownerLoginFor: vi.fn(),
  reviewersOf: vi.fn(),
}));

const HEAD = "a".repeat(40);
const FIELDS = "number,headRefOid,mergeStateStatus,body,reviews,comments";

const releaseRow = (overrides: Record<string, unknown> = {}) => ({
  number: 7,
  headRefOid: HEAD,
  mergeStateStatus: "BEHIND",
  body: "",
  headRefName: "release-please--branches--main",
  isCrossRepository: false,
  ...overrides,
});

const read = async (app = false) =>
  (
    await readMergeQueue(contextWith({}), "/repo", "o/r", {
      app,
      platform: "o/r",
    })
  ).prs;

const fieldsAsked = () => vi.mocked(listRows).mock.calls[0]?.[3]?.at(-1);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(releaseProofOn).mockResolvedValue(true);
  vi.mocked(trailFromRecord).mockReturnValue({ approvals: [], sendBacks: [] });
  vi.mocked(approvedHead).mockReturnValue(true);
  vi.mocked(sendBackStanding).mockReturnValue(undefined);
  vi.mocked(graphOf).mockReturnValue({ nodes: new Map(), edges: [] });
  vi.mocked(itemsOf).mockReturnValue(new Map());
  vi.mocked(gh).mockResolvedValue(
    JSON.stringify({
      statuses: [{ context: "kore/evidence", state: "success" }],
    }),
  );
  vi.mocked(evidenceAt).mockImplementation(async (_scope, head) => head);
});

describe("readMergeQueue: a release pull request", () => {
  it("marks it, and reads its evidence although it is behind main", async () => {
    vi.mocked(listRows).mockResolvedValue([releaseRow()]);

    expect(await read()).toMatchObject([
      { release: true, behindMain: true, evidenceHead: HEAD },
    ]);
    expect(fieldsAsked()).toBe(`${FIELDS},headRefName,isCrossRepository`);
  });

  it.each([
    ["another branch", { headRefName: "feat/x" }],
    ["the same branch name in a fork", { isCrossRepository: true }],
  ])("reads a pull request from %s as before", async (_name, change) => {
    vi.mocked(listRows).mockResolvedValue([releaseRow(change)]);

    const [pr] = await read();
    expect(pr).not.toHaveProperty("release");
    expect(pr).toMatchObject({ behindMain: true, evidenceHead: undefined });
  });

  it("reads it as before with the flag off: the same fields, and no release mark", async () => {
    vi.mocked(releaseProofOn).mockResolvedValue(false);
    vi.mocked(listRows).mockResolvedValue([releaseRow()]);

    const [pr] = await read();
    expect(pr).not.toHaveProperty("release");
    expect(pr).toMatchObject({ behindMain: true, evidenceHead: undefined });
    expect(fieldsAsked()).toBe(FIELDS);
  });

  it("never asks for the flag on another repository", async () => {
    vi.mocked(listRows).mockResolvedValue([]);

    await read(true);
    expect(releaseProofOn).not.toHaveBeenCalled();
  });
});
