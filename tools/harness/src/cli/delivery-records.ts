import type { Command } from "../runtime/index.js";
import { rulesetCommands } from "../ruleset/index.js";
import { judgeCommands, prCommands, reviewCommands } from "./judge-commands.js";
import { statusCommand } from "./status-command.js";

export const deliveryRecords = {
  ruleset: rulesetCommands,
  status: { "": statusCommand },
  judge: judgeCommands,
  review: reviewCommands,
  pr: prCommands,
} satisfies Record<string, Record<string, Command>>;
