import { configDefaults, defineConfig } from "vitest/config";
import {
  blobReporterOf,
  budgetReporters,
  reportFileOf,
  UNIT_SHARD_ENV,
  unitShardOf,
} from "../harness/src/hook/test-budget-config.ts";
import { testWorkers } from "./.husky/test-workers.mjs";

const workers = testWorkers();
const shard = unitShardOf(process.env[UNIT_SHARD_ENV]);
const shardOption =
  shard === undefined ? {} : { shard: `${shard.index}/${shard.count}` };

export default defineConfig({
  test: {
    pool: "threads",
    maxWorkers: workers,
    reporters: budgetReporters(
      reportFileOf(shard),
      shard === undefined
        ? configDefaults.reporters
        : [...configDefaults.reporters, blobReporterOf(shard)],
      workers,
      shard,
    ),
    ...shardOption,
    mockReset: true,
    restoreMocks: true,
    globalSetup: ["src/test-global-support.ts"],
    setupFiles: ["src/test-setup-support.ts"],
    include: ["src/**/*.spec.ts"],
    exclude: ["**/*.live.spec.ts", "dist/**"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: [
        "src/**/*.spec.ts",
        "src/**/*.live.spec.ts",
        "src/**/*-support.ts",
        "src/**/*.fixtures.ts",
        "src/**/*.live.ts",
        "dist/**",
      ],
      reporter: ["text", "html"],
      ...(shard === undefined
        ? {
            thresholds: {
              statements: 95,
              branches: 84,
              functions: 94,
              lines: 95,
            },
          }
        : {}),
    },
  },
});
