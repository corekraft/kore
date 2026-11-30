import { describe, expect, it } from "vitest";
import { RULES } from "./finding.js";

describe("graph-check rule names", () => {
  it("lists the eight rules in the order their findings sort", () => {
    expect(RULES).toEqual([
      "cycle",
      "critical-path",
      "shape",
      "activation",
      "decision",
      "owner-action",
      "shared-file",
      "cross-product",
    ]);
  });
});
