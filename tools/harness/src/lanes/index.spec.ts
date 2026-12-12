import { describe, expect, it } from "vitest";
import * as lanes from "./index.js";

describe("lanes domain surface", () => {
  it("exposes the planner, its database resolver, reader, applier, text form and next-lead proposal, and nothing of its internals", () => {
    expect(Object.keys(lanes).sort()).toEqual([
      "FACTORY_LANE",
      "LEAD_LOAD_LIMIT",
      "LanesError",
      "NoBdDatabaseError",
      "applyWrites",
      "describeWrite",
      "laneOf",
      "leadTerminalOf",
      "planSync",
      "proposeLead",
      "readLanesInput",
      "resolveBdDatabase",
      "spaceOf",
    ]);
  });
});
