import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeHardRules, type HardRuleInput } from "./hard-rules.js";

interface Vector {
  name: string;
  rule: number;
  edge: string;
  input: HardRuleInput;
  expected: { verdict: string; checks: Record<string, string> };
  pValue?: number;
}

const VECTORS_FILE = new URL(
  "../../../../apps/flagger/src/test/resources/hard-rule-vectors.json",
  import.meta.url,
);

function readVectors(): Vector[] {
  const file = JSON.parse(readFileSync(VECTORS_FILE, "utf8")) as {
    vectors: Vector[];
  };
  return file.vectors;
}

const VECTORS = readVectors();
const BOUNDARY_VECTORS = VECTORS.filter(
  (vector) => vector.pValue !== undefined,
);

const BASE_INPUT: HardRuleInput = {
  stage: 1,
  percentage: null,
  treated_users: 10,
  control_users: 10,
  treated_bad_users: 0,
  control_bad_users: 0,
  evaluation_errors: [],
};

describe("the shared hard-rule vectors file", () => {
  it("holds at least one vector for the harness to run", () => {
    expect(VECTORS.length).toBeGreaterThan(0);
  });

  it("holds the two boundary vectors that carry a p value", () => {
    expect(BOUNDARY_VECTORS).toHaveLength(2);
  });
});

describe("computeHardRules against each shared vector", () => {
  it.each(VECTORS)("$name", (vector) => {
    const result = computeHardRules(vector.input);
    expect({ verdict: result.verdict, checks: result.checks }).toEqual(
      vector.expected,
    );
  });
});

describe("boundary vector p values", () => {
  it.each(BOUNDARY_VECTORS)(
    "gives the p value of $name within 1e-9",
    (vector) => {
      const { pValue } = computeHardRules(vector.input);
      expect(pValue).not.toBeNull();
      expect(
        Math.abs(Number(pValue) - Number(vector.pValue)),
      ).toBeLessThanOrEqual(1e-9);
    },
  );
});

describe("the hard rules", () => {
  it("keeps a group stage with no treated user inconclusive", () => {
    const result = computeHardRules({
      ...BASE_INPUT,
      stage: 2,
      treated_users: 0,
      control_users: 5,
    });
    expect(result.verdict).toBe("inconclusive");
    expect(result.checks.no_data).toBe("waits");
  });

  it("refutes a stage on a fatal evaluation error on a treated user", () => {
    const result = computeHardRules({
      ...BASE_INPUT,
      evaluation_errors: [{ group: "treated", kind: "provider_fatal" }],
    });
    expect(result.verdict).toBe("refuted");
    expect(result.checks.evaluation_error).toBe("failed");
  });

  it("refutes a percentage stage whose sample ratio fails", () => {
    const result = computeHardRules({
      ...BASE_INPUT,
      stage: 3,
      percentage: 10,
      treated_users: 50,
      control_users: 950,
    });
    expect(result.verdict).toBe("refuted");
    expect(result.checks.sample_ratio).toBe("failed");
  });

  it("never gives the verdict confirmed from counts alone", () => {
    const verdicts = VECTORS.map(
      (vector) => computeHardRules(vector.input).verdict,
    );
    expect(verdicts).not.toContain("confirmed");
  });

  it("marks the sample ratio not applicable before stage three", () => {
    const result = computeHardRules({
      ...BASE_INPUT,
      stage: 2,
      percentage: 50,
      treated_users: 500,
      control_users: 500,
    });
    expect(result.checks.sample_ratio).toBe("not applicable");
    expect(result.pValue).toBeNull();
  });

  it("marks the sample ratio not applicable at stage three with no percentage", () => {
    const result = computeHardRules({
      ...BASE_INPUT,
      stage: 3,
      percentage: null,
    });
    expect(result.checks.sample_ratio).toBe("not applicable");
  });
});
