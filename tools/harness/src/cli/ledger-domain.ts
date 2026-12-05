import type { Command } from "../runtime/index.js";
import { ledgerCommands } from "./ledger-commands.js";
import { ledgerCopyCommand } from "./ledger-copy-commands.js";

export const ledgerDomain: Record<string, Command> = {
  ...ledgerCommands,
  copy: ledgerCopyCommand,
};
