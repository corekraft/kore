import { constraint } from "./flow-constraint-command.js";
import { hooks } from "./flow-hooks-command.js";
import { githubCalls } from "./flow-github-calls-command.js";
import { ladder } from "./flow-ladder-command.js";
import { scorecard } from "./flow-scorecard-command.js";
import { flowCommands } from "./flow-commands.js";
import type { Command } from "../runtime/index.js";

export const flowDomain: Record<string, Command> = {
  ...flowCommands,
  constraint,
  hooks,
  "github-calls": githubCalls,
  ladder,
  scorecard,
};
