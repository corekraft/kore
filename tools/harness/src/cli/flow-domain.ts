// The `harness flow` commands: the flow report, the flow constraint and the flow ladder. Kept apart from flow-commands.ts, which is at the import cap and leaves the report alone.
import { constraint } from "./flow-constraint-command.js";
import { hooks } from "./flow-hooks-command.js";
import { ladder } from "./flow-ladder-command.js";
import { flowCommands } from "./flow-commands.js";
import type { Command } from "../runtime/index.js";

export const flowDomain: Record<string, Command> = {
  ...flowCommands,
  constraint,
  hooks,
  ladder,
};
