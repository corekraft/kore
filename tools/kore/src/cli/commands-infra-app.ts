import { appDown, appStatus, appUpRelease } from "../app/index.js";
import { mutateAction } from "./context.js";
import type { CommandContext } from "./context.js";
import { imageLockFlag } from "./image-lock-flag.js";
import { print } from "./output.js";

export async function appCommand(context: CommandContext): Promise<number> {
  const { repository, runner, json } = context;
  const name = context.parsed.positional[0];
  if (!name) {
    throw new Error("application name is required");
  }
  if (context.action === "status") {
    print(await appStatus(repository, runner, name), json);
    return 0;
  }
  return await mutateAction(
    context,
    {
      up: async (_context, mutationRunner) =>
        await appUpRelease(
          repository,
          mutationRunner,
          name,
          imageLockFlag(context.parsed, repository.root),
        ),
      down: async (_context, mutationRunner) => {
        const { retained, warnings } = await appDown(
          repository,
          mutationRunner,
          name,
        );
        for (const warning of warnings) {
          process.stderr.write(`warning: ${warning}\n`);
        }
        if (json) {
          print({ name, retained, ...(warnings.length && { warnings }) }, json);
        } else if (retained.length) {
          print({ name, retained }, json);
        }
      },
    },
    `app ${context.action ?? ""} ${name}`,
  );
}
