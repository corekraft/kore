import { describe, expect, it } from "vitest";
import { factoryShare } from "./factory-share.js";

describe("factory share of work in flight", () => {
  it("is the part of the issues in flight that carry product-factory, against a 30 percent limit", () => {
    const share = factoryShare([
      { number: 1, labels: ["product-factory"] },
      { number: 2, labels: ["product-cli"] },
      { number: 3, labels: [] },
      { number: 4, labels: ["product-secrets"] },
    ]);
    expect(share).toEqual({
      inFlight: 4,
      factory: 1,
      share: 0.25,
      limit: 0.3,
    });
  });

  it("has no share when nothing is in flight", () => {
    expect(factoryShare([]).share).toBeNull();
  });
});
