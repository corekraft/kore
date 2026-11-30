// The product ranking's commands of the plan domain: the ask that puts the ranking to the owner (#2224) and the record
// that writes the ranking file from the owner's reply (#2225). The plan table spreads this map in.
import type { Command } from "../runtime/index.js";
import { rankingAskCommand } from "./plan-ranking-ask.js";
import { rankingRecordCommand } from "./plan-ranking-record.js";

export const rankingCommands: Record<string, Command> = {
  "ranking-ask": rankingAskCommand,
  "ranking-record": rankingRecordCommand,
};
