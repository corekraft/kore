import type { Command } from "../runtime/index.js";
import { prCommands as prOpenCommands } from "./pr-commands.js";
import { prEvidenceCommand } from "./pr-evidence-command.js";

/** The `pr` domain: open, check and checks from pr-commands.ts, and evidence beside them (ADR 0195). */
export const prTable: Record<string, Command> = {
  ...prOpenCommands,
  evidence: prEvidenceCommand,
};
