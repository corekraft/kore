import type { Command } from "../runtime/index.js";
import { testBudgetHook } from "./test-budget.js";
import { unitSpecsHook } from "./unit-specs.js";

export const testHooks: Record<string, Command> = {
  "test-budget": testBudgetHook,
  "unit-specs": unitSpecsHook,
};
