// The plan domain's commands beyond its plan-file ones: the product ranking's (#2224, #2225), and the Resume comment that
// keeps parked work's state on its issue (plan 18, #2231). The planning table spreads this map in.
import type { Command } from "../runtime/index.js";
import { rankingCommands } from "./plan-ranking-commands.js";
import { resumeCommand } from "./plan-resume.js";

export const planCommands: Record<string, Command> = {
  ...rankingCommands,
  resume: resumeCommand,
};
