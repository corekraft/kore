import { describe, expect, it } from "vitest";
import { MANDATE_PATTERNS } from "./mandate-patterns.js";

function patternAt(index: number): RegExp {
  const entry = MANDATE_PATTERNS[index];
  if (entry === undefined) {
    throw new Error(
      `MANDATE_PATTERNS has no entry at ${index}; it holds ${MANDATE_PATTERNS.length}. Add the pattern or update this spec.`,
    );
  }
  return entry[1];
}

const ONLY_UNKNOWN = patternAt(0);
const NONE_OR_UNKNOWN = patternAt(1);
const UTC_TIME = patternAt(2);
const FULL_COMMIT = patternAt(3);

describe("MANDATE_PATTERNS", () => {
  it("exports four patterns, one for each kind of mandate answer", () => {
    expect(MANDATE_PATTERNS).toHaveLength(4);
  });

  it("the unknown-only pattern accepts unknown and refuses none", () => {
    expect("unknown").toMatch(ONLY_UNKNOWN);
    expect("none").not.toMatch(ONLY_UNKNOWN);
  });

  it("the none-or-unknown pattern accepts none and unknown and refuses other words", () => {
    expect("none").toMatch(NONE_OR_UNKNOWN);
    expect("unknown").toMatch(NONE_OR_UNKNOWN);
    expect("pending").not.toMatch(NONE_OR_UNKNOWN);
  });

  it("the UTC time pattern accepts an ISO time ending in Z and refuses a space for the T", () => {
    expect("2026-12-19T10:00:00Z").toMatch(UTC_TIME);
    expect("2026-12-19T10:00:00.250Z").toMatch(UTC_TIME);
    expect("none").toMatch(UTC_TIME);
    expect("2026-12-19 10:00:00Z").not.toMatch(UTC_TIME);
  });

  it("the commit pattern accepts a full lowercase commit and refuses a short or uppercase one", () => {
    expect("a".repeat(40)).toMatch(FULL_COMMIT);
    expect("unknown").toMatch(FULL_COMMIT);
    expect("a".repeat(39)).not.toMatch(FULL_COMMIT);
    expect("A".repeat(40)).not.toMatch(FULL_COMMIT);
  });
});
