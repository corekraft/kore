import type { Command } from "../runtime/index.js";
import { repoOf } from "./judge-target.js";
import { prCommands as prOpenCommands, prOpenRun } from "./pr-commands.js";
import { prBodyCommand } from "./pr-body-command.js";
import { prEvidenceCommand } from "./pr-evidence-command.js";
import { fromResultCommand } from "./pr-from-result.js";
import { prQuickChecksCommand } from "./pr-quick-checks-command.js";

export const prTable: Record<string, Command> = {
  ...prOpenCommands,
  body: prBodyCommand,
  evidence: prEvidenceCommand,
  "quick-checks": prQuickChecksCommand,
  "from-result": fromResultCommand({
    repo: repoOf,
    openRun: prOpenRun,
  }),
};
