import type { Command } from "../runtime/index.js";
import { mockLintHook } from "./mock-lint-hook.js";
import { testBudgetHook } from "./test-budget.js";
import { testShardsHook } from "./test-shards.js";
import { unitSpecsHook } from "./unit-specs.js";

export const testHooks: Record<string, Command> = {
  "test-budget": testBudgetHook,
  "test-shards": testShardsHook,
  "unit-spec-mocks": mockLintHook,
  "unit-specs": unitSpecsHook,
};
