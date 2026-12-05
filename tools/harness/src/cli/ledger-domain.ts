import type { Command } from "../runtime/index.js";
import { archiveCommands } from "./ledger-archive-commands.js";
import { ledgerCommands, openLedger } from "./ledger-commands.js";

export const ledgerDomain: Record<string, Command> = {
  ...ledgerCommands,
  ...archiveCommands(openLedger),
};
