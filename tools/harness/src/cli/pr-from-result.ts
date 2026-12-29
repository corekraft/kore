import type { Command, CommandContext } from "../runtime/index.js";
import { failed } from "./judge-shared.js";
import { fromResultHelp } from "./pr-from-result-help.js";
import { runFromResult, type FromResultPorts } from "./pr-from-result-run.js";

export type { FromResultPorts } from "./pr-from-result-run.js";

export function fromResultCommand(ports: FromResultPorts): Command {
  return {
    summary:
      "Takes a ticket result to a pull request: unpacks it with kore, checks its files, scans its diff, commits it, pushes its branch and opens the pull request.",
    operand: "result",
    options: { digest: "string", "sandbox-run": "string" },
    help: fromResultHelp,
    run: (context: CommandContext) => fromResultRun(context, ports),
  };
}

async function fromResultRun(
  context: CommandContext,
  ports: FromResultPorts,
): Promise<number> {
  try {
    return await runFromResult(context, ports);
  } catch (error) {
    return failed(context, error);
  }
}
