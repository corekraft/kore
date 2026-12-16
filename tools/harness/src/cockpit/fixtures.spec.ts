import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const STATE_FIXTURES = [
  "all-well",
  "refused-unknown-field",
  "prod-down",
  "stale-source",
  "missing-data",
  "not-measured",
];

const PLAN_FIXTURES = ["plan-undercurrent", "plan-delivery-probe"];

const ALL_FIXTURES = [...STATE_FIXTURES, ...PLAN_FIXTURES];

const FOLDER = new URL("./fixtures/", import.meta.url);

function fixturePath(name: string): URL {
  return new URL(`${name}.json`, FOLDER);
}

function readFixture(name: string): Record<string, unknown> {
  return JSON.parse(readFileSync(fixturePath(name), "utf8"));
}

describe("the harness copy of the snapshot fixtures", () => {
  it("has each of the eight fixtures in the harness folder", () => {
    const missing = ALL_FIXTURES.filter(
      (name) => !existsSync(fixturePath(name)),
    );
    expect(missing).toEqual([]);
  });

  it("gives each state fixture a generatedAt field", () => {
    const withoutGeneratedAt = STATE_FIXTURES.filter(
      (name) => !("generatedAt" in readFixture(name)),
    );
    expect(withoutGeneratedAt).toEqual([]);
  });

  it("gives each plan fixture a non-empty plans list", () => {
    const withoutPlans = PLAN_FIXTURES.filter((name) => {
      const plans = readFixture(name).plans;
      return !Array.isArray(plans) || plans.length === 0;
    });
    expect(withoutPlans).toEqual([]);
  });
});
