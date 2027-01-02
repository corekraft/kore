import { describe, expect, it } from "vitest";
import { FACTORY_MERGE_FLAG, StartReview } from "./index.js";

describe("the merge-check barrel", () => {
  it("names the flag that guards the review at a push, and gives the class that starts it", () => {
    expect(FACTORY_MERGE_FLAG).toBe("factory-merge");
    expect(typeof StartReview).toBe("function");
  });
});
