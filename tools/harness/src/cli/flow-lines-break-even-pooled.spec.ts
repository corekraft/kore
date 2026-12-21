import { describe, expect, it } from "vitest";
import type { BreakEven } from "../flow/index.js";
import { breakEvenLine } from "./flow-lines-break-even.js";

const POOLED_SONNET = {
  tier: "claude-sonnet-5-5",
  tiers: ["claude-sonnet-5-5", "claude-sonnet-5-6"],
};

describe("the break-even text names every pooled Sonnet tier", () => {
  it("names both Sonnet tiers when the break-even is not read for too few merged changes", () => {
    const breakEven: BreakEven = {
      status: "insufficient merged changes",
      needed: 5,
      haiku: { tier: "claude-haiku-5-5", mergedChanges: 1 },
      sonnet: { ...POOLED_SONNET, mergedChanges: 2 },
    };

    expect(breakEvenLine(breakEven, undefined)).toContain(
      "claude-sonnet-5-5 and claude-sonnet-5-6 2 merged changes",
    );
  });
});
