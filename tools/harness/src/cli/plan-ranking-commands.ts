import type { Command } from "../runtime/index.js";
import { rankingAskCommand } from "./plan-ranking-ask.js";
import { rankingRecordCommand } from "./plan-ranking-record.js";

export const rankingCommands: Record<string, Command> = {
  "ranking-ask": rankingAskCommand,
  "ranking-record": rankingRecordCommand,
};
