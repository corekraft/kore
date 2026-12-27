import { featureEnabled } from "../config/index.js";
import {
  composeConfigDeliveryFeatures,
  writeComposedFile,
} from "../platform/index.js";
import type { CommandContext } from "./context.js";
import { stringFlag } from "./flags.js";
import { print } from "./output.js";

function flagOffMessage(environment: string): string {
  return `\`config-delivery-composer\` is off in ${environment}, so no file was composed or written. Run \`harness flag progress\` to see the flags, then rerun once the flag is on for ${environment}.`;
}

export async function composeConfigDeliveryCommand(
  context: CommandContext,
): Promise<number> {
  const { repository } = context;
  if (!featureEnabled(repository.environment, "config-delivery-composer")) {
    throw new Error(flagOffMessage(repository.environment.name));
  }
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
  const composed = await composeConfigDeliveryFeatures(
    {
      root: repository.root,
      environment: repository.environment,
      commit,
    },
    context.runner,
  );
  if (composed === undefined) {
    throw new Error(flagOffMessage(repository.environment.name));
  }
  const written = await writeComposedFile(output, composed);
  print({ written }, context.json);
  return 0;
}
