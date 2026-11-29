import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseMeasureRecord } from "../src/plan/index.js";

// The plan 18 backup trial's before record (#2216): the `plan graph-check --label product-data-protection
// --measure --json` run made at main f21f0654, before the reshape (#2218). The record is the file
// `--baseline` reads back when the after measurement (#2221) runs, so it must parse with the real reader.
const RECORD = new URL(
  "../../../infra/plans/18-trial-before-2216.json",
  import.meta.url,
);

describe("the trial's before record reads back as the baseline", () => {
  it("parses with the reader --baseline uses, to the depth, parallel items and live gates measured at main", () => {
    const measure = parseMeasureRecord(readFileSync(RECORD, "utf8"));

    expect(measure).toEqual({
      depth: 13,
      parallel: 9,
      liveGates: 0,
      criticalPath: [
        2310, 2311, 2315, 2421, 2422, 2423, 2424, 2426, 2427, 2428, 2429, 2430,
        2431,
      ],
      parallelItems: [2422, 2423, 2424, 2426, 2427, 2428, 2429, 2430, 2431],
      liveGateItems: [],
    });
  });

  it("names the backup label it measured, so the after run is compared over the same set", () => {
    const record = JSON.parse(readFileSync(RECORD, "utf8")) as {
      label: unknown;
    };

    expect(record.label).toBe("product-data-protection");
  });
});
