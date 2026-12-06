import { configDefaults, defineConfig } from "vitest/config";
import { budgetReporters } from "../harness/src/hook/test-budget-config.ts";
import { testWorkers } from "./.husky/test-workers.mjs";

const workers = testWorkers();

export default defineConfig({
  test: {
    pool: "threads",
    maxWorkers: workers,
    reporters: budgetReporters(
      "test-results/unit.json",
      configDefaults.reporters,
      workers,
    ),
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
      thresholds: {
        statements: 95,
        branches: 84,
        functions: 94,
        lines: 95,
      },
    },
  },
});
