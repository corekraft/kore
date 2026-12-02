import type { Command } from "../runtime/index.js";
import { ideaRecordCommands } from "./idea-commands.js";
import { rulesetCommands } from "../ruleset/index.js";
import { releaseRecords } from "./release-records.js";
import { statusCommand } from "./status-command.js";
import { judgeCommands, prCommands, reviewCommands } from "./judge-commands.js";
import { decisionCommands } from "./decision-commands.js";
import { outcomeCommands } from "./outcome-commands.js";

export const records = {
  idea: ideaRecordCommands,
  outcome: outcomeCommands,
  decision: decisionCommands,
  ...releaseRecords,
  ruleset: rulesetCommands,
  status: { "": statusCommand },
  judge: judgeCommands,
  review: reviewCommands,
  pr: prCommands,
} satisfies Record<string, Record<string, Command>>;
