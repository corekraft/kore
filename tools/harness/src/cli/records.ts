import type { Command } from "../runtime/index.js";
import { canaryCommands } from "./canary-commands.js";
import { deliveryRecords } from "./delivery-records.js";
import { ghReaderCommands } from "./gh-reader-commands.js";
import { ideaRecordCommands } from "./idea-commands.js";
import { releaseRecords } from "./release-records.js";
import { decisionCommands } from "./decision-commands.js";
import { outcomeCommands } from "./outcome-commands.js";

export const records = {
  canary: canaryCommands,
  "gh-reader": ghReaderCommands,
  idea: ideaRecordCommands,
  outcome: outcomeCommands,
  decision: decisionCommands,
  ...releaseRecords,
  ...deliveryRecords,
} satisfies Record<string, Record<string, Command>>;
