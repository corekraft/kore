import { FlagError } from "../flag/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { ROLE_VARIABLE } from "../sender/index.js";
import { guarded } from "./flag-command-helpers.js";
import { stopReasonOf } from "./owner-stop-gate.js";

async function refuseUnderOwnerStop(context: CommandContext): Promise<void> {
  if ((context.deps.env[ROLE_VARIABLE] ?? "") === "") {
    return;
  }
  const reason = await stopReasonOf(context);
  if (reason !== undefined) {
    throw new FlagError(
      `Not turning ${context.operand ?? "the flag"} on, since a loop session may not activate a flag during the owner's stop. ${reason}`,
    );
  }
}

export function underOwnerStop(command: Command): Command {
  return {
    ...command,
    run: (context) =>
      guarded(context, async () => {
        await refuseUnderOwnerStop(context);
        return command.run(context);
      }),
  };
}
