import { factoryShare } from "../goal/index.js";
import { hook } from "../hook/index.js";
import { panes } from "../session/index.js";
import { skill } from "../skill/index.js";
import type { Command } from "../runtime/index.js";
import { checkDomains } from "./check-domains.js";
import { gatedSessionCommands, hostCommands } from "./host-commands.js";
import { triageCommands } from "./triage-commands.js";

export const hostDomains = {
  hook,
  host: hostCommands,
  panes,
  session: gatedSessionCommands(factoryShare),
  skill,
  triage: triageCommands,
  ...checkDomains,
} satisfies Record<string, Record<string, Command>>;
