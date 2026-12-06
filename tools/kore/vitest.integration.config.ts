import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    name: "integration",
    include: ["integration/**/*.ts"],
    exclude: [...configDefaults.exclude, "integration/**/*-support.ts"],
    globalSetup: ["src/test-global-support.ts"],
    setupFiles: ["integration-setup.ts"],
    testTimeout: 30_000,
  },
});
