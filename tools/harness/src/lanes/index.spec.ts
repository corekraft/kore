import { describe, expect, it } from "vitest";
import * as lanes from "./index.js";

describe("lanes domain surface", () => {
  it("exposes the planner, its database resolver, reader, applier and text form, and nothing of its internals", () => {
    expect(Object.keys(lanes).sort()).toEqual([
      "LanesError",
      "applyWrites",
      "describeWrite",
      "laneOf",
      "planSync",
      "readLanesInput",
      "resolveBdDatabase",
    ]);
  });
});
