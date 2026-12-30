import { describe, expect, it } from "vitest";
import * as core from "./quick-checks.js";
import * as barrel from "./index.js";

describe("quick-checks barrel", () => {
  it("exposes the same runQuickChecks that pr open runs, so another domain imports it through the barrel", () => {
    expect(barrel.runQuickChecks).toBe(core.runQuickChecks);
  });
});
