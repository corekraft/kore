import { describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { event, HAIKU, launch, linked, WINDOW } from "./writer-cost-support.js";
import { mergedTierJoins } from "./writer-join.js";

// Every collaborator the join reads is mocked (ADR 0098) with plain functions: an event's stamp is
// its occurrence time, every merged change is in the window, and every tier has a price weight. So
// the only work over the 30k events is the join's own, and the case measures that alone.
vi.mock("./github-waits.js", () => ({
  time: (e: LedgerEvent) => Date.parse(e.occurredAt),
}));
vi.mock("./scope.js", () => ({ inWindow: () => true }));
vi.mock("./writer-prices.js", () => ({ priceWeight: () => 1 }));

describe("mergedTierJoins: 30k merged changes on one tier", () => {
  // Copying the list on each append is quadratic: 30k appends take about 5 s, so this fails at
  // its 2000 ms timeout there, and takes milliseconds appending in place.
  it("joins every merged change of the tier, keeping all 30k numbers without copying the tier's list", () => {
    const events: LedgerEvent[] = [
      launch(100, "h-writer", "w1:p1", HAIKU),
      linked(200, 100, "h-writer"),
      ...Array<LedgerEvent>(30_000).fill(
        event(1500, "pr.merged", { number: 100 }),
      ),
    ];
    const { joined, numbers, unjoinable } = mergedTierJoins(events, WINDOW);
    expect(joined.get(HAIKU)).toBe(30_000);
    expect(numbers.get(HAIKU)).toHaveLength(30_000);
    expect(unjoinable).toBe(0);
  }, 2000);
});
