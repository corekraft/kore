import { loopOwnerStopOn } from "../decision/index.js";
import { FlagError } from "../flag/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { ROLE_VARIABLE } from "../sender/index.js";
import { guarded, root } from "./flag-command-helpers.js";
import { ownerStopOf } from "./owner-stop-gate.js";
import { DEFAULT_REPO, ownerLogin } from "./poll-helpers.js";

async function refuseUnderOwnerStop(context: CommandContext): Promise<void> {
  if ((context.deps.env[ROLE_VARIABLE] ?? "") === "") {
    return;
  }
  const base = await root(context);
  if (!(await loopOwnerStopOn(context.deps.fs, base))) {
    return;
  }
  const owner = await ownerLogin(context, DEFAULT_REPO);
  if (typeof owner !== "string") {
    throw new FlagError(owner.error);
  }
  const stop = await ownerStopOf(context, base, DEFAULT_REPO, owner);
  if ("error" in stop) {
    throw new FlagError(stop.error);
  }
  if (stop.stopped) {
    throw new FlagError(
      `Not turning ${context.operand ?? "the flag"} on, since a loop session may not activate a flag during the owner's stop. ${stop.reason}`,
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
