import type { Command } from "../runtime/index.js";
import { archiveCommands } from "./ledger-archive-commands.js";
import { archiveFlagOn } from "./ledger-archive-flag.js";
import { ledgerCommands, openLedger } from "./ledger-commands.js";
import { ledgerCopyCommand } from "./ledger-copy-commands.js";
import { pollReadCacheCommand } from "./github-read-cache-command.js";

export const ledgerDomain: Record<string, Command> = {
  ...ledgerCommands,
  ...archiveCommands(openLedger, archiveFlagOn),
  "poll-read-cache": pollReadCacheCommand,
  copy: ledgerCopyCommand,
};
