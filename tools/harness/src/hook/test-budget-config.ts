import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { ViteUserConfig } from "vitest/config";
import { BudgetReporter } from "./test-budget-reporter.js";

type ReporterEntry = Extract<
  NonNullable<NonNullable<ViteUserConfig["test"]>["reporters"]>,
  readonly unknown[]
>[number];

export const UNIT_SHARD_ENV = "KORE_UNIT_SHARD";

export interface UnitShard {
  index: number;
  count: number;
}

const SHARD_TEXT = /^([1-9][0-9]*)\/([1-9][0-9]*)$/;

export function unitShardOf(value: string | undefined): UnitShard | undefined {
  if (value === undefined) {
    return undefined;
  }
  const match = SHARD_TEXT.exec(value);
  if (match === null || Number(match[1]) > Number(match[2])) {
    throw new Error(
      `${UNIT_SHARD_ENV} must be <index>/<count>, such as 1/2, with the index no higher than the count; got "${value}". Unset ${UNIT_SHARD_ENV} to run the whole suite in one run.`,
    );
  }
  return { index: Number(match[1]), count: Number(match[2]) };
}

export function reportFileOf(shard: UnitShard | undefined): string {
  return shard === undefined
    ? "test-results/unit.json"
    : `test-results/unit-${shard.index}.json`;
}

export function blobReporterOf(
  shard: UnitShard,
): [string, { outputFile: string }] {
  return [
    "blob",
    {
      outputFile: `test-results/blob/unit-${shard.index}-of-${shard.count}.json`,
    },
  ];
}

export function budgetReporters(
  outputFile: string,
  defaults: readonly ReporterEntry[],
  workers: number,
  shard?: UnitShard,
) {
  return [
    ...defaults,
    new BudgetReporter({
      outputFile,
      workers,
      ...(shard === undefined ? {} : { shard }),
      write: (path, text) => {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, text);
      },
      remove: (path) => rmSync(path, { force: true }),
      now: Date.now,
    }),
  ];
}
