import { planActive, planNext, planTick } from "../plan/index.js";
import type { Command } from "../runtime/index.js";
import { capabilityCommands } from "./capability-commands.js";
import { lanesCommands } from "./lanes-commands.js";
import { graphCheckCommand } from "./plan-graph-check.js";
import { rankingAskCommand } from "./plan-ranking-ask.js";
import { productCommands } from "./products-commands.js";
import { proofRehearseCommand } from "./proof-rehearse-command.js";

/** The planning domains: the plan files under infra/plans, the feature graph check (ADR 0192), the lanes that mirror GitHub into bd (plan 18), the status each planned capability has reached (ADR 0192, 0193), and the product labels that group the open issues by product (plan 18 Step 4), and the rehearsal that proves a flag at its head commit before its live proof (plan 18 Step 7). */
export const planning = {
  plan: {
    active: planActive,
    tick: planTick,
    next: planNext,
    "graph-check": graphCheckCommand,
    "ranking-ask": rankingAskCommand,
  },
  lanes: lanesCommands,
  capability: capabilityCommands,
  products: productCommands,
  // `harness proof rehearse`: the one command of its domain, so the domain is named by its command word.
  proof: { rehearse: proofRehearseCommand },
} satisfies Record<string, Record<string, Command>>;
