import { describe, expect, it } from "vitest";
import { buildSnapshot, SnapshotRefusal } from "./snapshot-builder.js";
import { checkSnapshot } from "./snapshot-check.js";
import type { MandateRow } from "./mandates.js";

const OBSERVED = "2026-12-19T10:00:00Z";

const ROW: MandateRow = {
  name: "identities",
  label: "product-identity",
  tickets: { closed: 0, total: 2 },
  openPulls: 1,
  oldestOpenPullHours: 6,
  lastMergedAt: "2026-12-19T08:15:00Z",
};

const UNDERCURRENT_ROW: MandateRow = {
  name: "Undercurrent",
  label: "tier:now-1",
  tickets: { closed: "unknown", total: 15 },
  openPulls: 2,
  oldestOpenPullHours: "none",
  lastMergedAt: "unknown",
  release: {
    nonprodCommit: "a".repeat(40),
    mainHead: "unknown",
    behind: "unknown",
  },
};

function snapshotWith(mandates: MandateRow[] | undefined) {
  return buildSnapshot({
    observedAt: OBSERVED,
    plans: [],
    mandates,
  });
}

describe("the mandates section of the snapshot", () => {
  it("leaves the snapshot without a mandates section when none is given", () => {
    expect("mandates" in snapshotWith(undefined)).toBe(false);
  });

  it("adds the mandates section with the rows it is given", () => {
    expect(snapshotWith([ROW, UNDERCURRENT_ROW]).mandates).toEqual([
      ROW,
      UNDERCURRENT_ROW,
    ]);
  });

  it("accepts the section with unknown and none answers in the schema", () => {
    const text = JSON.stringify(snapshotWith([ROW, UNDERCURRENT_ROW]));

    expect(checkSnapshot(text)).toEqual([]);
  });

  it("refuses a count that is text other than unknown", () => {
    const text = JSON.stringify({
      ...snapshotWith([ROW]),
      mandates: [{ ...ROW, tickets: { closed: "many", total: 2 } }],
    });

    expect(checkSnapshot(text).join("\n")).toContain("tickets");
  });

  it("refuses a row that holds a token", () => {
    const tokenShaped = ["ghp", "0123456789abcdef"].join("_");

    expect(() => snapshotWith([{ ...ROW, name: tokenShaped }])).toThrow(
      SnapshotRefusal,
    );
  });
});
