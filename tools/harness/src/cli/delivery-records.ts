import type { Command } from "../runtime/index.js";
import { rulesetCommands } from "../ruleset/index.js";
import { holdingCommands } from "./holding-commands.js";
import { judgeCommands, prCommands, reviewCommands } from "./judge-commands.js";
import { expandProofCommands } from "./judge-expand-proof-command.js";
import { queueCommands } from "./judge-queue-command.js";
import { mainRedStatusCommand } from "./main-red-commands.js";
import { statusCommand } from "./status-command.js";

export const deliveryRecords = {
  ruleset: rulesetCommands,
  status: { "": statusCommand },
  judge: { ...judgeCommands, ...expandProofCommands, ...queueCommands },
  review: reviewCommands,
  pr: prCommands,
  holding: holdingCommands,
  "main-red": { status: mainRedStatusCommand },
} satisfies Record<string, Record<string, Command>>;
