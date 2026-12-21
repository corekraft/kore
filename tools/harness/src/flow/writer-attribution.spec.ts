import { describe, expect, it } from "vitest";
import {
  tiersDollarsIn,
  tierDollarsIn,
  type WriterDollars,
} from "./writer-attribution.js";

const HAIKU = "claude-haiku-5-5";
const SONNET = "claude-sonnet-5-5";
const SONNET_6 = "claude-sonnet-5-6";

const dollars = (
  changes: WriterDollars["changes"],
  shared: Partial<WriterDollars["shared"]> = {},
): WriterDollars => ({
  changes,
  shared: {
    judge: 0,
    orchestrate: 0,
    judgeUnpriced: [],
    orchestrateUnpriced: [],
    orchestrateBasis: { basis: "none", recordedModels: [], assumedTokens: 0 },
    ...shared,
  },
  unmergedWriterSessions: 0,
});

describe("tier dollars: a tier's all-in cost per merged change", () => {
  it("divides the shared spend by every merged change, joined or not, and reads the median of the per-change totals", () => {
    const r = tierDollarsIn(
      dollars(
        [
          { number: 100, tier: HAIKU, writer: 11, reviewer: 4, unpriced: [] },
          { number: 102, tier: HAIKU, writer: 1, reviewer: 0, unpriced: [] },
          { number: 103, tier: HAIKU, writer: 3, reviewer: 0, unpriced: [] },
          {
            number: 104,
            tier: undefined,
            writer: undefined,
            reviewer: 0,
            unpriced: [],
          },
        ],
        { judge: 4, orchestrate: 2 },
      ),
      HAIKU,
    );

    expect(r).toEqual({
      writer: 5,
      reviewer: 1.3333,
      judge: 1,
      orchestrate: 0.5,
      allIn: 7.8333,
      median: 4.5,
    });
  });

  it("reads a tier with no merged change joined to it as null, never as zero", () => {
    expect(
      tierDollarsIn(
        dollars([
          {
            number: 104,
            tier: undefined,
            writer: undefined,
            reviewer: 0,
            unpriced: [],
          },
        ]),
        HAIKU,
      ),
    ).toBeNull();
  });
});

describe("tiers dollars: several tiers read as one", () => {
  it("reads the changes of every tier it is given as one tier, so Sonnet 5.5 and Sonnet 5.6 writers form one Sonnet tier", () => {
    const r = tiersDollarsIn(
      dollars([
        { number: 100, tier: SONNET, writer: 2, reviewer: 0, unpriced: [] },
        { number: 101, tier: SONNET_6, writer: 4, reviewer: 0, unpriced: [] },
        { number: 102, tier: SONNET_6, writer: 6, reviewer: 0, unpriced: [] },
        { number: 103, tier: HAIKU, writer: 9, reviewer: 0, unpriced: [] },
      ]),
      [SONNET, SONNET_6],
    );

    expect(r).toEqual({
      writer: 4,
      reviewer: 0,
      judge: 0,
      orchestrate: 0,
      allIn: 4,
      median: 4,
    });
  });
});

describe("tier dollars: a model the price table does not price", () => {
  it("reads a tier whose writer or reviewer ran on an unpriced model as insufficient prices, never as a zero", () => {
    const r = tierDollarsIn(
      dollars([
        {
          number: 100,
          tier: SONNET,
          writer: 4,
          reviewer: 0,
          unpriced: [SONNET],
        },
      ]),
      SONNET,
    );

    expect(r).toEqual({ status: "insufficient prices", models: [SONNET] });
  });

  it("reads every tier as insufficient prices when the shared judge or orchestrating spend ran on an unpriced model", () => {
    const r = dollars(
      [{ number: 100, tier: HAIKU, writer: 1, reviewer: 0, unpriced: [] }],
      { judgeUnpriced: [SONNET] },
    );

    expect(tierDollarsIn(r, HAIKU)).toEqual({
      status: "insufficient prices",
      models: [SONNET],
    });
  });

  it("leaves a tier whose changes priced every model as it is, though another tier ran on an unpriced model", () => {
    const r = tierDollarsIn(
      dollars([
        { number: 100, tier: HAIKU, writer: 1, reviewer: 0, unpriced: [] },
        {
          number: 101,
          tier: SONNET,
          writer: 4,
          reviewer: 0,
          unpriced: [SONNET],
        },
      ]),
      HAIKU,
    );

    expect(r).toMatchObject({ writer: 1, allIn: 1, median: 1 });
  });
});
