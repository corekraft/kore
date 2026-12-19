import {
  composeConfigDeliveryFeatures,
  writeComposedFile,
} from "../platform/index.js";
import type { CommandContext } from "./context.js";
import { stringFlag } from "./flags.js";
import { print } from "./output.js";

export async function composeConfigDeliveryCommand(
  context: CommandContext,
): Promise<number> {
  const commit = stringFlag(context.parsed, "commit");
  if (commit === undefined) {
    throw new Error(
      "platform compose-config-delivery needs --commit <sha>, the commit whose overlay the features are read from. To fix: rerun with --commit 9f3c2ab, the name of a commit in this checkout",
    );
  }
  const output = stringFlag(context.parsed, "output");
  if (output === undefined) {
    throw new Error(
      "platform compose-config-delivery needs --output <directory>, the directory the file is written to. To fix: rerun with --output /path/to/directory",
    );
  }
  const { repository } = context;
  const composed = await composeConfigDeliveryFeatures(
    {
      root: repository.root,
      environment: repository.environment,
      commit,
    },
    context.runner,
  );
  if (composed === undefined) {
    const name = repository.environment.name;
    throw new Error(
      `\`config-delivery-composer\` is off in ${name}, so no file was composed or written. Run \`harness flag progress\` to see the flags, then rerun once the flag is on for ${name}.`,
    );
  }
  const written = await writeComposedFile(output, composed);
  print({ written }, context.json);
  return 0;
}
