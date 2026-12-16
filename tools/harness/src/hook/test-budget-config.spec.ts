import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { BudgetReporter } from "./test-budget-reporter.js";
import {
  blobReporterOf,
  reportFileOf,
  unitShardOf,
  type UnitShard,
  budgetReporters,
} from "./test-budget-config.js";

vi.mock("node:fs");
vi.mock("./test-budget-reporter.js");

describe("unitShardOf", () => {
  it("reads no shard when the variable is unset, so the run is the whole suite", () => {
    expect(unitShardOf(undefined)).toBeUndefined();
  });

  it("reads a shard written as its index, a slash, and the shard count", () => {
    expect(unitShardOf("2/2")).toEqual({ index: 2, count: 2 });
  });

  it("refuses an index above the shard count, and names the variable and the value", () => {
    expect(() => unitShardOf("3/2")).toThrow(
      /KORE_UNIT_SHARD.*such as 1\/2.*got "3\/2"/,
    );
  });

  it("refuses a value that is not an index and a count, and says how to run the whole suite", () => {
    expect(() => unitShardOf("two")).toThrow(
      /Unset KORE_UNIT_SHARD to run the whole suite/,
    );
  });
});

describe("reportFileOf", () => {
  it("writes the whole run's report to unit.json when no shard is set", () => {
    expect(reportFileOf(undefined)).toBe("test-results/unit.json");
  });

  it("writes a shard's report to its own file, so the shards do not overwrite each other", () => {
    expect(reportFileOf({ index: 1, count: 2 })).toBe(
      "test-results/unit-1.json",
    );
    expect(reportFileOf({ index: 2, count: 2 })).toBe(
      "test-results/unit-2.json",
    );
  });
});

describe("blobReporterOf", () => {
  it("writes a shard's blob where the merge step reads it, named by its index and count", () => {
    const shard: UnitShard = { index: 2, count: 2 };
    expect(blobReporterOf(shard)).toEqual([
      "blob",
      { outputFile: "test-results/blob/unit-2-of-2.json" },
    ]);
  });
});

describe("budgetReporters", () => {
  it("keeps vitest's own reporters, so CI annotations and agent output survive, and adds the budget reporter after the ones it is given", () => {
    const reporters = budgetReporters(
      "test-results/unit.json",
      ["default", "github-actions"],
      2,
    );
    expect(reporters).toHaveLength(3);
    expect(reporters.slice(0, 2)).toEqual(["default", "github-actions"]);
    expect(reporters[2]).toBeInstanceOf(BudgetReporter);
  });

  it("gives the budget reporter the worker count its vitest run uses, so the report records it (#2584)", () => {
    budgetReporters("test-results/unit.json", [], 4);
    expect(BudgetReporter).toHaveBeenCalledWith(
      expect.objectContaining({
        outputFile: "test-results/unit.json",
        workers: 4,
      }),
    );
  });

  it("writes the report into its directory, creating the directory", () => {
    budgetReporters("test-results/unit.json", [], 2);
    const { write } = vi.mocked(BudgetReporter).mock.calls[0]?.[0] ?? {};
    write?.("test-results/unit.json", "{}");
    expect(mkdirSync).toHaveBeenCalledWith("test-results", { recursive: true });
    expect(writeFileSync).toHaveBeenCalledWith("test-results/unit.json", "{}");
  });

  it("removes the old report without failing when there is none", () => {
    budgetReporters("test-results/unit.json", [], 2);
    const { remove } = vi.mocked(BudgetReporter).mock.calls[0]?.[0] ?? {};
    remove?.("test-results/unit.json");
    expect(rmSync).toHaveBeenCalledWith("test-results/unit.json", {
      force: true,
    });
  });
});
