import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildReport,
  DEFAULT_COST,
  mainMergeReReviews,
  reReviewStarts,
  windowOf,
  type FlaggedReReview,
  type FlowReport,
  type MainMergeSplit,
  type ReReviewStart,
  type Span,
} from "../flow/index.js";
import { FlagError } from "../flag/index.js";
import {
  JudgeError,
  mainMergeCheck,
  VERDICT_CARRY_FLAG,
} from "../judge/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import { mainMergeReport } from "./flow-commands-main-merge.js";
import { contextOf, emptyReport, NOW } from "./flow-commands-support.js";
import { localFlagOn } from "./pr-open-review.js";

vi.mock("./pr-open-review.js", () => ({
  localFlagOn: vi.fn(),
}));
vi.mock("./flow-report-proofs.js", () => ({
  reportProofsOf: vi.fn(() => Promise.resolve([])),
}));
vi.mock("../flow/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flow/index.js")>()),
  buildReport: vi.fn(),
  mainMergeReReviews: vi.fn(),
  reReviewStarts: vi.fn(),
  windowOf: vi.fn(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  mainMergeCheck: vi.fn(),
}));

const SPLIT = new Date(100_000);
const BASE = { asOf: NOW, minCompletedIdeas: 5, cost: DEFAULT_COST };
const OPTIONS = { ...BASE, splitAt: SPLIT };
const WINDOW: Span = [-Infinity, Infinity];
const FIGURES: MainMergeSplit = {
  at: SPLIT.toISOString(),
  before: { reReviews: 1, afterMainMerge: 1, mergeStageWaitSeconds: 40 },
  after: { reReviews: 1, afterMainMerge: 0, mergeStageWaitSeconds: 90 },
};
const ALONE: ReReviewStart = {
  number: 1,
  earlier: "aaaaaaaa",
  head: "bbbbbbbb",
  at: 20_000,
};
const NOT_ALONE: ReReviewStart = {
  number: 2,
  earlier: "cccccccc",
  head: "dddddddd",
  at: 200_000,
};
const EVENTS: LedgerEvent[] = [];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(buildReport).mockReturnValue(emptyReport());
  vi.mocked(windowOf).mockReturnValue(WINDOW);
  vi.mocked(reReviewStarts).mockReturnValue([]);
  vi.mocked(mainMergeReReviews).mockReturnValue(FIGURES);
  vi.mocked(mainMergeCheck).mockResolvedValue(async () => false);
});

describe("mainMergeReport: the main-merge figures only with a split time and the verdict-carry flag on", () => {
  it("adds nothing and reads no flag when no split time is given", async () => {
    const { context } = contextOf();

    expect(await mainMergeReport(context, EVENTS, BASE)).toEqual({});
    expect(localFlagOn).not.toHaveBeenCalled();
    expect(mainMergeCheck).not.toHaveBeenCalled();
  });

  it("adds nothing when the verdict-carry flag is off, even with a split time", async () => {
    const { context } = contextOf();
    vi.mocked(localFlagOn).mockResolvedValue(false);

    expect(await mainMergeReport(context, EVENTS, OPTIONS)).toEqual({});
    expect(localFlagOn).toHaveBeenCalledWith(context, VERDICT_CARRY_FLAG);
    expect(mainMergeCheck).not.toHaveBeenCalled();
    expect(mainMergeReReviews).not.toHaveBeenCalled();
  });

  it("flags each re-review that reads as a merge of main alone, and returns the figures the counter gives", async () => {
    const { context } = contextOf();
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(reReviewStarts).mockReturnValue([ALONE, NOT_ALONE]);
    const check = vi.fn(async (_earlier: string, head: string) =>
      Promise.resolve(head === ALONE.head),
    );
    vi.mocked(mainMergeCheck).mockResolvedValue(check);

    const report = await mainMergeReport(context, EVENTS, OPTIONS);

    expect(reReviewStarts).toHaveBeenCalledWith(EVENTS, WINDOW);
    expect(check).toHaveBeenCalledWith(ALONE.earlier, ALONE.head);
    expect(check).toHaveBeenCalledWith(NOT_ALONE.earlier, NOT_ALONE.head);
    const flagged: FlaggedReReview[] = [
      { ...ALONE, aloneMerge: true },
      { ...NOT_ALONE, aloneMerge: false },
    ];
    expect(mainMergeReReviews).toHaveBeenCalledWith(
      flagged,
      WINDOW,
      SPLIT,
      expect.any(Function),
    );
    expect(report).toEqual({ mainMerge: FIGURES });
  });

  it("reads the merge-stage wait of a side from the flow report over that side's window", async () => {
    const { context } = contextOf();
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(buildReport).mockImplementation(
      (_events, options) =>
        ({
          ...emptyReport(),
          stages: [
            {
              stage: "merge",
              waitingSeconds: options.until === undefined ? 90 : 40,
            },
          ],
        }) as unknown as FlowReport,
    );

    await mainMergeReport(context, EVENTS, OPTIONS);
    const mergeWaitIn = vi.mocked(mainMergeReReviews).mock.calls[0]?.[3];

    expect(mergeWaitIn?.([-Infinity, SPLIT.getTime()])).toBe(40);
    expect(mergeWaitIn?.([SPLIT.getTime(), Infinity])).toBe(90);
  });
});

describe("mainMergeReport: a judge or flag that cannot be read prints no figure and says why", () => {
  it("prints no figure and says why on stderr when the judge cannot read main", async () => {
    const { context, stderr } = contextOf();
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(mainMergeCheck).mockRejectedValue(
      new JudgeError("Run `gh auth status`."),
    );

    expect(await mainMergeReport(context, EVENTS, OPTIONS)).toEqual({});
    expect(mainMergeReReviews).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("gh auth status"),
    );
  });

  it("prints no figure and names the flag on stderr when verdict-carry cannot be read", async () => {
    const { context, stderr } = contextOf();
    vi.mocked(localFlagOn).mockRejectedValue(new FlagError("bad value"));

    expect(await mainMergeReport(context, EVENTS, OPTIONS)).toEqual({});
    expect(mainMergeCheck).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("verdict-carry was not read"),
    );
  });

  it("rethrows an error that is neither a judge nor a flag error", async () => {
    const { context } = contextOf();
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(mainMergeCheck).mockRejectedValue(new Error("network down"));

    await expect(mainMergeReport(context, EVENTS, OPTIONS)).rejects.toThrow(
      "network down",
    );
  });
});

describe("mainMergeReport: the merge-stage wait reads every re-review, so --idea does not narrow it", () => {
  it("reads the wait without the ideas the report was asked for", async () => {
    const { context } = contextOf();
    vi.mocked(localFlagOn).mockResolvedValue(true);

    await mainMergeReport(context, EVENTS, { ...OPTIONS, ideas: ["12"] });
    const mergeWaitIn = vi.mocked(mainMergeReReviews).mock.calls[0]?.[3];
    mergeWaitIn?.([-Infinity, SPLIT.getTime()]);

    expect(buildReport).toHaveBeenLastCalledWith(
      EVENTS,
      expect.not.objectContaining({ ideas: expect.anything() }),
    );
  });
});
