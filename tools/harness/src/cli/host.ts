import { hook } from "../hook/index.js";
import { panes, session } from "../session/index.js";
import { skill } from "../skill/index.js";
import type { Command } from "../runtime/index.js";
import { triageCommands } from "./triage-commands.js";

export const hostDomains = {
  hook,
  panes,
  session,
  skill,
  triage: triageCommands,
} satisfies Record<string, Record<string, Command>>;
