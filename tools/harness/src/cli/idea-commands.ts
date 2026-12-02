import { ideaCommandsWith } from "../idea/index.js";
import { ticketQueueOn } from "../queue/index.js";
import type { CommandContext } from "../runtime/index.js";

export const harnessLabel = async (context: CommandContext) =>
  ticketQueueOn(context.deps.fs, await context.deps.root());

export const ideaRecordCommands = ideaCommandsWith(harnessLabel);
