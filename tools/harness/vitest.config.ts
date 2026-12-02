import { configDefaults, defineConfig } from "vitest/config";
import { budgetReporters } from "./src/hook/test-budget-config.ts";
import { testWorkers } from "../kore/.husky/test-workers.mjs";

const workers = testWorkers();

export default defineConfig({
  test: {
    pool: "threads",
    maxWorkers: workers,
    mockReset: true,
    restoreMocks: true,
    reporters: budgetReporters(
      "test-results/unit.json",
      configDefaults.reporters,
      workers,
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
      thresholds: {
        statements: 97,
        branches: 90,
        functions: 98,
        lines: 97,
      },
    },
  },
});
