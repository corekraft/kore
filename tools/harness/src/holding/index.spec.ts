import { describe, expect, it } from "vitest";
import * as barrel from "./index.js";

describe("the holding barrel", () => {
  it("exposes the checks, the holding repository, the refusal and the scan", () => {
    expect(Object.keys(barrel).sort()).toEqual([
      "HOLDING_REPOSITORY",
      "Holding",
      "HoldingBuild",
      "HoldingError",
      "secretIn",
    ]);
  });
});
