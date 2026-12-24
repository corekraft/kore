import { describe, expect, it } from "vitest";
import * as barrel from "./index.js";

describe("the holding barrel", () => {
  it("exposes the manifest rules and their refusal", () => {
    expect(Object.keys(barrel).sort()).toEqual([
      "HoldingError",
      "parseManifest",
    ]);
  });
});
