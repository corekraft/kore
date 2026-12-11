import { describe, expect, it, vi } from "vitest";
import { moneyScreenHolds } from "./money-screen.js";

vi.mock("./matched-text.js", () => ({
  matchedText: vi.fn(),
}));

const ZERO_COST: readonly string[] = [
  "Build the batch record step behind a harness flag that is off. Cost: $0.",
  "Option (j) costs $0. Option (k) costs $0.00. Option (l) costs 0 USD.",
  "Cost: 0 USD. Estimate of weekly proofs: unknown.",
  "Cost: $0 each. The step saves the time of writing each record by hand.",
  "Cost: 0. The step runs offline, on saved logs.",
  "Cost: €0 a month, and $00 in the run log.",
];

describe("moneyScreenHolds for a brief whose only cost is zero", () => {
  it.each(ZERO_COST)(
    "holds it while the zero-cost release is off, and releases it while on: %s",
    (text) => {
      expect(moneyScreenHolds(text, false)).toBe(true);
      expect(moneyScreenHolds(text)).toBe(true);
      expect(moneyScreenHolds(text, true)).toBe(false);
    },
  );
});
