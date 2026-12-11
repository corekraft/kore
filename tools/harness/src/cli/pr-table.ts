import type { Command } from "../runtime/index.js";
import { prCommands as prOpenCommands } from "./pr-commands.js";
import { prBodyCommand } from "./pr-body-command.js";
import { prEvidenceCommand } from "./pr-evidence-command.js";

export const prTable: Record<string, Command> = {
  ...prOpenCommands,
  body: prBodyCommand,
  evidence: prEvidenceCommand,
};
