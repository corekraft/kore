import type { Command } from "../runtime/index.js";
import { rankingCommands } from "./plan-ranking-commands.js";
import { resumeCommand } from "./plan-resume.js";

export const planCommands: Record<string, Command> = {
  ...rankingCommands,
  resume: resumeCommand,
};
