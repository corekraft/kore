import type { Command } from "../runtime/index.js";
import { rulesetCommands } from "../ruleset/index.js";
import { judgeCommands, prCommands, reviewCommands } from "./judge-commands.js";
import { expandProofCommands } from "./judge-expand-proof-command.js";
import { queueCommands } from "./judge-queue-command.js";
import { mainRedStatusCommand } from "./main-red-commands.js";
import { mergeTimeDomain } from "./merge-time-commands.js";
import { statusCommand } from "./status-command.js";

export const deliveryRecords = {
  ruleset: rulesetCommands,
  status: { "": statusCommand },
  judge: { ...judgeCommands, ...expandProofCommands, ...queueCommands },
  review: reviewCommands,
  pr: prCommands,
  "main-red": { status: mainRedStatusCommand },
  "merge-time": mergeTimeDomain,
} satisfies Record<string, Record<string, Command>>;
