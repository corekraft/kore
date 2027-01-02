import { describe, expect, it } from "vitest";
import * as barrel from "./index.js";

describe("the code-rules barrel", () => {
  it("exports the list check and the git reader that feeds it", () => {
    expect(Object.keys(barrel).sort()).toEqual([
      "addedLines",
      "checkBaselineLists",
      "describeBaselineFinding",
      "gitBaselineReader",
      "isBaselineList",
    ]);
  });
});
