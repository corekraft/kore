import { describe, expect, it } from "vitest";
import { timedRun } from "./run-measure-fixtures.js";
import { SAMPLE_SEED, sampleRuns, workflowOf } from "./run-measure-sample.js";
import type { Raw } from "./run-measure-support.js";

const runsOf = (file: string, count: number, from: number): Raw[] =>
  Array.from({ length: count }, (_, index) =>
    timedRun(from + index, file, index * 10, { queue: 60, wall: 600 }),
  );

const frame = [
  ...runsOf("check.yml", 1000, 1),
  ...runsOf("integration.yml", 5, 2000),
  ...runsOf("published-ports.yml", 1, 3000),
  timedRun(4000, "check.yml", 5, { queue: 60, wall: 600, attempt: 2 }),
];

describe("sampleRuns: a stratified sample of the first attempts", () => {
  it("takes at most the size, drawn from the first attempts only", () => {
    const sample = sampleRuns(frame, { size: 100, seed: SAMPLE_SEED });
    expect(sample.length).toBeLessThanOrEqual(100);
    expect(sample.length).toBeGreaterThan(0);
    for (const run of sample) {
      expect(run["run_attempt"]).toBe(1);
    }
  });

  it("gives each workflow at least one run when the size allows it", () => {
    const names = new Set(
      sampleRuns(frame, { size: 100, seed: SAMPLE_SEED }).map((run) =>
        workflowOf(run),
      ),
    );
    expect([...names].sort((a, b) => a.localeCompare(b))).toEqual([
      "check.yml",
      "integration.yml",
      "published-ports.yml",
    ]);
  });

  it("draws the same sample for the same seed, and another one for another seed", () => {
    const first = sampleRuns(frame, { size: 100, seed: SAMPLE_SEED });
    const again = sampleRuns(frame, { size: 100, seed: SAMPLE_SEED });
    const other = sampleRuns(frame, { size: 100, seed: "another seed" });
    expect(again).toEqual(first);
    expect(other).not.toEqual(first);
  });

  it("takes every first-attempt run when the size reaches their number", () => {
    expect(sampleRuns(frame, { size: 5000, seed: SAMPLE_SEED })).toHaveLength(
      1006,
    );
  });
});
