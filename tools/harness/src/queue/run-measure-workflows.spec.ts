import { describe, expect, it } from "vitest";
import { timedRun } from "./run-measure-fixtures.js";
import { workflowsOf } from "./run-measure-workflows.js";

describe("workflowsOf: the runs and reruns of each workflow", () => {
  it("counts the runs and the reruns of each workflow, sorted by file name", () => {
    expect(
      workflowsOf([
        timedRun(1, "integration.yml", 100, { queue: 60, wall: 600 }),
        timedRun(2, "check.yml", 200, { queue: 60, wall: 600 }),
        timedRun(3, "check.yml", 300, { queue: 60, wall: 600, attempt: 2 }),
      ]),
    ).toEqual([
      expect.objectContaining({ workflow: "check.yml", runs: 2, reruns: 1 }),
      expect.objectContaining({
        workflow: "integration.yml",
        runs: 1,
        reruns: 0,
      }),
    ]);
  });

  it("gives no workflows for an empty run list", () => {
    expect(workflowsOf([])).toEqual([]);
  });
});

describe("workflowsOf: the queue wait and wall minutes of the first attempt", () => {
  it("measures the queue wait and wall minutes from the first attempt only", () => {
    expect(
      workflowsOf([
        timedRun(1, "check.yml", 100, { queue: 120, wall: 600 }),
        timedRun(2, "check.yml", 200, { queue: 300, wall: 900 }),
        timedRun(3, "check.yml", 300, { queue: 0, wall: 60, attempt: 2 }),
      ]),
    ).toEqual([
      {
        workflow: "check.yml",
        runs: 3,
        reruns: 1,
        measured: 2,
        queueSecondsTotal: 420,
        queueSecondsMax: 300,
        wallMinutes: 25,
      },
    ]);
  });

  it("rounds the wall time of each run up to a whole minute", () => {
    expect(
      workflowsOf([timedRun(1, "check.yml", 100, { queue: 0, wall: 61 })]),
    ).toEqual([expect.objectContaining({ wallMinutes: 2 })]);
  });

  it("leaves a run out of the queue wait when it started before it was queued", () => {
    expect(
      workflowsOf([timedRun(1, "check.yml", 100, { queue: -30, wall: 600 })]),
    ).toEqual([
      expect.objectContaining({
        runs: 1,
        measured: 0,
        queueSecondsTotal: 0,
        wallMinutes: 0,
      }),
    ]);
  });
});
