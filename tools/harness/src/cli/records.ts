import type { Command } from "../runtime/index.js";
import { deliveryRecords } from "./delivery-records.js";
import { ghReaderCommands } from "./gh-reader-commands.js";
import { ideaRecordCommands } from "./idea-commands.js";
import { releaseRecords } from "./release-records.js";
import { decisionCommands } from "./decision-commands.js";
import { outcomeCommands } from "./outcome-commands.js";
import { watching } from "./watching.js";

export const records = {
  ...watching,
  "gh-reader": ghReaderCommands,
  idea: ideaRecordCommands,
  outcome: outcomeCommands,
  decision: decisionCommands,
  ...releaseRecords,
  ...deliveryRecords,
} satisfies Record<string, Record<string, Command>>;
