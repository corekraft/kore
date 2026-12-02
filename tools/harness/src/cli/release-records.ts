import type { Command } from "../runtime/index.js";
import { flagCommands } from "./flag-commands.js";
import { platformCommands } from "./platform-commands.js";

export const releaseRecords = {
  flag: flagCommands,
  platform: platformCommands,
} satisfies Record<string, Record<string, Command>>;
