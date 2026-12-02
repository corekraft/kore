import type { Command } from "../runtime/index.js";
import { approveCommand } from "./approve-commands.js";
import { evaluateCommand } from "./evaluate-commands.js";
import { flowDomain } from "./flow-domain.js";
import { ledgerCommands } from "./ledger-commands.js";
import { orchestrateCommands } from "./orchestrate-commands.js";
import { queueDomain } from "./queue-help.js";
import { retroCommands } from "./retro-commands.js";

export const measurement = {
  ledger: ledgerCommands,
  flow: flowDomain,
  queue: queueDomain,
  retro: retroCommands,
  evaluate: { "": evaluateCommand },
  orchestrate: orchestrateCommands,
  approve: { "": approveCommand },
} satisfies Record<string, Record<string, Command>>;
