import { describe, expect, it } from "vitest";
import * as lanes from "./index.js";

describe("lanes domain surface", () => {
  it("exposes the planner, its reader, applier and text form, and nothing of its placement internals", () => {
    expect(Object.keys(lanes).sort()).toEqual([
      "LanesError",
      "applyWrites",
      "bdArgs",
      "describeWrite",
      "planSync",
      "readLanesInput",
    ]);
  });
});
