import { planActive, planNext, planTick } from "../plan/index.js";
import type { Command } from "../runtime/index.js";
import { capabilityCommands } from "./capability-commands.js";
import { lanesCommands } from "./lanes-commands.js";
import { graphCheckCommand } from "./plan-graph-check.js";
import { planCommands } from "./plan-commands.js";
import { productCommands } from "./products-commands.js";
import { proofCommands } from "./proof-commands.js";

export const planning = {
  plan: {
    active: planActive,
    tick: planTick,
    next: planNext,
    "graph-check": graphCheckCommand,
    ...planCommands,
  },
  lanes: lanesCommands,
  capability: capabilityCommands,
  products: productCommands,
  proof: proofCommands,
} satisfies Record<string, Record<string, Command>>;
