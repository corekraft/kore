import { describe, expect, it } from "vitest";
import { appFlagRefusalModeOf } from "./feature-gates.js";

describe("appFlagRefusalModeOf reads the judge-app-flag-refusals row of the inventory", () => {
  it("is audit while the row is in audit", () => {
    expect(
      appFlagRefusalModeOf([
        { rule: "judge-upstream-gate", mode: "enforce" },
        { rule: "judge-app-flag-refusals", mode: "audit" },
      ]),
    ).toBe("audit");
  });

  it("is enforce only once the row itself is in enforce", () => {
    expect(
      appFlagRefusalModeOf([
        { rule: "judge-app-flag-refusals", mode: "enforce" },
      ]),
    ).toBe("enforce");
  });

  it("is audit when the inventory has no row for the rule", () => {
    expect(
      appFlagRefusalModeOf([{ rule: "judge-upstream-gate", mode: "enforce" }]),
    ).toBe("audit");
  });
});
