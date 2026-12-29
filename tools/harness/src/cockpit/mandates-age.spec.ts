import { describe, expect, it } from "vitest";
import { mandatesOf, type MandateSource } from "./mandates.js";

const OBSERVED = "2026-12-19T10:00:00Z";
const COMMIT_A = "a".repeat(40);

function sourceWithPullOpenedAt(createdAt: string): MandateSource {
  return {
    hasLabel: async () => true,
    issueCount: async () => ({ closed: 1, total: 2 }),
    openPulls: async () => ({ count: 1, oldestCreatedAt: createdAt }),
    lastMergedAt: async () => "none",
    branchHead: async () => null,
  };
}

describe("the age of an oldest open pull", () => {
  it("shows zero hours, never a negative age, for a pull opened after the observed time", async () => {
    const rows = await mandatesOf({
      source: sourceWithPullOpenedAt("2026-12-19T10:00:30Z"),
      observedAt: OBSERVED,
      releaseCommit: COMMIT_A,
    });

    expect(rows[0]?.oldestOpenPullHours).toBe(0);
  });
});
