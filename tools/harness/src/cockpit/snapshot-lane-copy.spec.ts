import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Contract = { $defs: Record<string, unknown> };

function contractAt(path: string): Contract {
  return JSON.parse(
    readFileSync(new URL(path, import.meta.url), "utf8"),
  ) as Contract;
}

const HARNESS = contractAt("./snapshot.schema.json");
const UNDERCURRENT = contractAt(
  "../../../../apps/undercurrent/schema/snapshot.schema.json",
);

const LANE_DEFINITIONS = [
  "laneSpend",
  "laneAgent",
  "laneCapability",
  "laneDomain",
  "laneUnassigned",
  "productLane",
];

describe("the lane definitions of the two snapshot contracts", () => {
  it.each(LANE_DEFINITIONS)(
    "%s is the same word for word in the harness copy and the undercurrent copy",
    (name) => {
      expect(
        HARNESS.$defs[name],
        `${name} is missing from the harness copy`,
      ).toBeDefined();
      expect(
        UNDERCURRENT.$defs[name],
        `${name} is missing from the undercurrent copy`,
      ).toBeDefined();
      expect(JSON.stringify(UNDERCURRENT.$defs[name], null, 2)).toBe(
        JSON.stringify(HARNESS.$defs[name], null, 2),
      );
    },
  );
});
