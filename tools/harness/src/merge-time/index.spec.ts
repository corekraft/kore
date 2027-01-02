import { describe, expect, it } from "vitest";
import {
  CallLogError,
  durationMs,
  mergeTimeReport,
  readCallLog,
  readMergeTimes,
  ReadError,
  requestReport,
} from "./index.js";

describe("the merge-time barrel", () => {
  it("gives the report, its reader, the requests of each merge and the read errors", () => {
    expect(mergeTimeReport([], 0).counted).toBe(0);
    expect(typeof readMergeTimes).toBe("function");
    expect(requestReport([], { times: [], malformed: 0 }).sum).toBe(0);
    expect(typeof readCallLog).toBe("function");
    expect(new CallLogError("x")).toBeInstanceOf(Error);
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
