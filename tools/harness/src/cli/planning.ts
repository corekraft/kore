import { planActive, planNext, planTick } from "../plan/index.js";
import type { Command } from "../runtime/index.js";
import { lanesCommands } from "./lanes-commands.js";
import { graphCheckCommand } from "./plan-graph-check.js";
import { productCommands } from "./products-commands.js";

/** The planning domains: the plan files under infra/plans, the feature graph check (ADR 0192), the lanes that mirror GitHub into bd (plan 18), and the product labels that group the open issues by product (plan 18 Step 4). */
export const planning = {
  plan: {
    active: planActive,
    tick: planTick,
    next: planNext,
    "graph-check": graphCheckCommand,
  },
  lanes: lanesCommands,
  products: productCommands,
} satisfies Record<string, Record<string, Command>>;
