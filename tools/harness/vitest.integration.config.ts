import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "integration",
    include: [
      "integration/**/*.ts",
      "../../.claude/hooks/*.test.mjs",
      "../../.claude/evals/*.test.mjs",
      "../../ast-grep/tests/lint-yaml-flow.integration.test.mjs",
      "../../ast-grep/tests/lint-yaml-scalars.integration.test.mjs",
    ],
    exclude: [...configDefaults.exclude, "integration/**/*-support.ts"],
    globalSetup: [
      "tests/build-bundle-setup.ts",
      "tests/test-run-root-setup.ts",
    ],
    setupFiles: ["tests/integration-setup.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
  },
});
