import { planActive, planNext, planTick } from "../plan/index.js";
import type { Command } from "../runtime/index.js";
import { lanesCommands } from "./lanes-commands.js";

/** The planning domains: the plan files under infra/plans, and the lanes that mirror GitHub into bd (plan 18). */
export const planning = {
  plan: {
    active: planActive,
    tick: planTick,
    next: planNext,
  },
  lanes: lanesCommands,
} satisfies Record<string, Record<string, Command>>;
