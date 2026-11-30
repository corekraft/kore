import { describe, expect, it } from "vitest";
import type { FlowReport } from "../flow/index.js";
import { evidenceAuditLine } from "./flow-lines-evidence.js";

const AUDIT: FlowReport["evidenceAudit"] = {
  wouldRefuse: 8,
  falseRefusals: 4,
  realRefusals: 3,
  unjudged: 1,
  wouldPassMissing: 4,
};

describe("evidenceAuditLine: judge-evidence's two metrics in the human report (#2406)", () => {
  it("prints the false refusals among the would-refuses, the real and unjudged ones, and the would-pass-missing count", () => {
    expect(evidenceAuditLine(AUDIT)).toBe(
      "Evidence false refusals: 4 of 8 would-refuses (3 real, 1 unjudged); would-pass with evidence missing: 4",
    );
  });

  it("says no would-refuse was recorded, and still prints the would-pass-missing count", () => {
    expect(
      evidenceAuditLine({
        wouldRefuse: 0,
        falseRefusals: 0,
        realRefusals: 0,
        unjudged: 0,
        wouldPassMissing: 2,
      }),
    ).toBe(
      "Evidence false refusals: no would-refuse in this range; would-pass with evidence missing: 2",
    );
  });
});
