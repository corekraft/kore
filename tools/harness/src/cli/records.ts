import type { Command } from "../runtime/index.js";
import { canaryCommands } from "./canary-commands.js";
import { deliveryRecords } from "./delivery-records.js";
import { ideaRecordCommands } from "./idea-commands.js";
import { releaseRecords } from "./release-records.js";
import { decisionCommands } from "./decision-commands.js";
import { outcomeCommands } from "./outcome-commands.js";

export const records = {
  canary: canaryCommands,
  idea: ideaRecordCommands,
  outcome: outcomeCommands,
  decision: decisionCommands,
  ...releaseRecords,
  ...deliveryRecords,
} satisfies Record<string, Record<string, Command>>;
