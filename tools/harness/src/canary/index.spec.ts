import { describe, expect, it } from "vitest";
import * as barrel from "./index.js";

describe("the canary barrel", () => {
  it("exposes the minute counter and no file's internals", () => {
    expect(Object.keys(barrel).sort()).toEqual(["countCanaryMinutes"]);
  });
});
