import { describe, expect, it } from "vitest";
import {
  durationMs,
  mergeTimeReport,
  readMergeTimes,
  ReadError,
} from "./index.js";

describe("the merge-time barrel", () => {
  it("gives the report, its reader, the duration of one merge and the read error", () => {
    expect(mergeTimeReport([], 0).counted).toBe(0);
    expect(typeof readMergeTimes).toBe("function");
    expect(
      durationMs({
        number: 1,
        pushedAt: "2027-01-02T08:00:00Z",
        mergedAt: "2027-01-02T08:03:00Z",
      }),
    ).toBe(3 * 60_000);
    expect(new ReadError("x")).toBeInstanceOf(Error);
  });
});
