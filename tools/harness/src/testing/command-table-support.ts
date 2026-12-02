import type { CommandTable } from "../runtime/index.js";

export const HARNESS_COMMANDS: CommandTable = {
  pr: {
    open: { options: { title: "string", "body-file": "string" } },
    check: { options: { wait: "boolean" } },
  },
  plan: { tick: { options: {} } },
  flag: { activate: { options: { environment: "string" } } },
};
