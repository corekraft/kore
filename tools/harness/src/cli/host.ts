import { factoryShare } from "../goal/index.js";
import { hook } from "../hook/index.js";
import { panes, sessionCommands } from "../session/index.js";
import { skill } from "../skill/index.js";
import type { Command } from "../runtime/index.js";
import { hostCommands } from "./host-commands.js";
import { steCommands } from "./ste-commands.js";
import { triageCommands } from "./triage-commands.js";

export const hostDomains = {
  hook,
  host: hostCommands,
  panes,
  session: sessionCommands(factoryShare),
  skill,
  ste: steCommands,
  triage: triageCommands,
} satisfies Record<string, Record<string, Command>>;
