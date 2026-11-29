import { planActive, planNext, planTick } from "../plan/index.js";
import type { Command } from "../runtime/index.js";
import { capabilityCommands } from "./capability-commands.js";
import { lanesCommands } from "./lanes-commands.js";
import { graphCheckCommand } from "./plan-graph-check.js";

/** The planning domains: the plan files under infra/plans, the feature graph check (ADR 0192), the lanes that mirror GitHub into bd (plan 18), and the status each planned capability has reached (ADR 0192, 0193). */
export const planning = {
  plan: {
    active: planActive,
    tick: planTick,
    next: planNext,
    "graph-check": graphCheckCommand,
  },
  lanes: lanesCommands,
  capability: capabilityCommands,
} satisfies Record<string, Record<string, Command>>;
