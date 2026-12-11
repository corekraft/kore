import type { Command } from "../runtime/index.js";
import { rulesetCommands } from "../ruleset/index.js";
import { judgeCommands, prCommands, reviewCommands } from "./judge-commands.js";
import { expandProofCommands } from "./judge-expand-proof-command.js";
import { judgeQueueCommands } from "./judge-queue-command.js";
import { statusCommand } from "./status-command.js";

export const deliveryRecords = {
  ruleset: rulesetCommands,
  status: { "": statusCommand },
  judge: { ...judgeCommands, ...expandProofCommands, ...judgeQueueCommands },
  review: reviewCommands,
  pr: prCommands,
} satisfies Record<string, Record<string, Command>>;
