import { describe, expect, it } from "vitest";
import { fitted } from "./audit-text.js";

const LONG_NAMES = Array.from(
  { length: 40 },
  (_, index) => `kore-component-number-${index}-with-a-long-name`,
);

describe("fitted joins a list of names for the ledger", () => {
  it("joins every name when the text fits the ledger", () => {
    expect(fitted(["kore-a", "kore-b"], ", ")).toBe("kore-a, kore-b");
  });

  it("drops the names that do not fit and says how many it left out", () => {
    const text = fitted(LONG_NAMES, ", ");
    expect(text.length).toBeLessThanOrEqual(400);
    expect(text).toMatch(/, and \d+ more$/);
  });

  it("gives an empty text for an empty list", () => {
    expect(fitted([], ", ")).toBe("");
  });
});
