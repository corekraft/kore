import { describe, expect, it } from "vitest";
import * as barrel from "./index.js";

describe("the holding barrel", () => {
  it("exposes the checks, the holding repository and the refusal", () => {
    expect(Object.keys(barrel).sort()).toEqual([
      "HOLDING_REPOSITORY",
      "Holding",
      "HoldingBuild",
      "HoldingError",
    ]);
  });
});
