import { hook } from "../hook/index.js";
import { panes, session } from "../session/index.js";
import { skill } from "../skill/index.js";
import type { Command } from "../runtime/index.js";

export const hostDomains = {
  hook,
  panes,
  session,
  skill,
} satisfies Record<string, Record<string, Command>>;
