import type { Command } from "../runtime/index.js";
import { prCommands as prOpenCommands } from "./pr-commands.js";
import { prEvidenceCommand } from "./pr-evidence-command.js";

export const prTable: Record<string, Command> = {
  ...prOpenCommands,
  evidence: prEvidenceCommand,
};
