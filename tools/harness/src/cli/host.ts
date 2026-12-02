import { hook } from "../hook/index.js";
import { session } from "../session/index.js";
import { skill } from "../skill/index.js";
import type { Command } from "../runtime/index.js";

export const hostDomains = {
  hook,
  session,
  skill,
} satisfies Record<string, Record<string, Command>>;
