import { configDefaults, defineConfig } from "vitest/config";
import {
  blobReporterOf,
  budgetReporters,
  reportFileOf,
  UNIT_SHARD_ENV,
  unitShardOf,
} from "./src/hook/test-budget-config.ts";
import { testWorkers } from "../kore/.husky/test-workers.mjs";

const workers = testWorkers();
const shard = unitShardOf(process.env[UNIT_SHARD_ENV]);
const shardOption =
  shard === undefined ? {} : { shard: `${shard.index}/${shard.count}` };

export default defineConfig({
  test: {
    pool: "threads",
    maxWorkers: workers,
    mockReset: true,
    restoreMocks: true,
    ...shardOption,
    reporters: budgetReporters(
      reportFileOf(shard),
      shard === undefined
        ? configDefaults.reporters
        : [...configDefaults.reporters, blobReporterOf(shard)],
      workers,
      shard,
    ),
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.spec.ts", "tests/**/*.spec.ts"],
          sequence: { groupOrder: 0 },
        },
      },
    ],
    testTimeout: 60_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.spec.ts", "src/**/*-support.ts", "src/main.ts"],
      reporter: ["text", "html"],
      ...(shard === undefined
        ? {
            thresholds: {
              statements: 97,
              branches: 90,
              functions: 98,
              lines: 97,
            },
          }
        : {}),
    },
  },
});
