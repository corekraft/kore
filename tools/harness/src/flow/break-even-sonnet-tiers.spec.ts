import { beforeEach, describe, expect, it, vi } from "vitest";
import { breakEvenIn } from "./break-even.js";
import { reworkByChange } from "./change-rework.js";
import { SONNET_TIERS } from "./writer-arms.js";
import {
  tierDollarsIn,
  tiersDollarsIn,
  writerDollarsIn,
  type MergedChangeDollars,
  type TierDollars,
  type WriterDollars,
} from "./writer-attribution.js";

vi.mock("./change-rework.js");
vi.mock("./writer-attribution.js");

const HAIKU = "claude-haiku-5-5";
const SONNET = "claude-sonnet-5-5";
const SONNET_6 = "claude-sonnet-5-6";
const SPAN: [number, number] = [0, 1000];

const change = (
  number: number,
  tier: string,
  own: number,
): MergedChangeDollars => ({
  number,
  tier,
  writer: own,
  reviewer: 0,
  unpriced: [],
});

const tierDollars = (middle: number): TierDollars => ({
  writer: 0,
  reviewer: 0,
  judge: 0,
  orchestrate: 0,
  allIn: 0,
  median: middle,
});

const dollars = (changes: MergedChangeDollars[]): WriterDollars => ({
  changes,
  shared: {
    judge: 0,
    orchestrate: 0,
    judgeUnpriced: [],
    orchestrateUnpriced: [],
    orchestrateBasis: { basis: "none", recordedModels: [], assumedTokens: 0 },
  },
  unmergedWriterSessions: 0,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(reworkByChange).mockReturnValue(new Map());
  vi.mocked(tierDollarsIn).mockReturnValue(tierDollars(1));
  vi.mocked(tiersDollarsIn).mockReturnValue(tierDollars(1));
});

describe("breakEvenIn: a Sonnet 5.6 writer counts in the Sonnet tier", () => {
  it("counts a Sonnet 5.6 change in the Sonnet tier beside the Sonnet 5.5 changes", () => {
    vi.mocked(writerDollarsIn).mockReturnValue(
      dollars([
        change(1, HAIKU, 1),
        change(2, HAIKU, 2),
        change(3, HAIKU, 3),
        change(4, SONNET, 5),
        change(5, SONNET, 5),
        change(6, SONNET_6, 5),
      ]),
    );

    expect(breakEvenIn([], SPAN, 3)).toMatchObject({
      sonnet: {
        mergedChanges: 3,
        tiers: ["claude-sonnet-5-5", "claude-sonnet-5-6"],
      },
    });
    expect(tiersDollarsIn).toHaveBeenCalledWith(
      expect.anything(),
      SONNET_TIERS,
    );
  });
});
