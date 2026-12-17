import type { Command } from "../runtime/index.js";
import { activate } from "./flag-activate-command.js";
import { underOwnerStop } from "./flag-activate-owner-stop.js";
import { flagApp } from "./flag-app-command.js";
import { audit } from "./flag-audit-command.js";
import { progress } from "./flag-progress-command.js";
import { retire } from "./flag-retire-command.js";

export const flagCommands: Record<string, Command> = {
  activate: underOwnerStop(activate),
  app: flagApp,
  audit,
  progress,
  retire,
};
