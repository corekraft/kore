import { describe, expect, it } from "vitest";
import type { DecisionLabel } from "./answer-labels.js";
import {
  LABEL_SPECS,
  ONE_WAY_WAIT_LABEL,
  PAUSED_DECISION_LABEL,
} from "./answer-labels.js";

// answer-labels.ts holds constants only: its names and the description and colour each label is created with.

// No module is mocked, since it imports nothing.
const LABELS: DecisionLabel[] = [ONE_WAY_WAIT_LABEL, PAUSED_DECISION_LABEL];

describe("the decision answer's two labels have fixed names, and each has a spec to create it from", () => {
  it("names a hold's label decision:one-way-wait and a question's label decision:paused", () => {
    expect(ONE_WAY_WAIT_LABEL).toBe("decision:one-way-wait");
    expect(PAUSED_DECISION_LABEL).toBe("decision:paused");
  });

  it("gives every label a spec, so a missing label is never created without its description and colour", () => {
    expect(Object.keys(LABEL_SPECS).sort()).toEqual([
      "decision:one-way-wait",
      "decision:paused",
    ]);
  });
});

describe("each decision label is created with a description GitHub accepts and a six-digit colour", () => {
  it.each(LABELS)(
    "%s has a description of at most 100 characters, which GitHub's limit allows",
    (name) => {
      const { description } = LABEL_SPECS[name];

      expect(description.length).toBeGreaterThan(0);
      expect(description.length).toBeLessThanOrEqual(100);
    },
  );

  it.each(LABELS)(
    "%s has a colour written as six hexadecimal digits, with no leading #",
    (name) => {
      expect(LABEL_SPECS[name].color).toMatch(/^[0-9a-f]{6}$/);
    },
  );
});
