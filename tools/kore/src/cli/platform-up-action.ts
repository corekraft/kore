import { featureEnabled, platformRolloutRemoveFlag } from "../config/index.js";
import {
  checkVersionFence,
  composePlatformDelivery,
  platformUp,
  platformUpGated,
  readRunVersion,
  writeVersionRecord,
} from "../platform/index.js";
import type { CommandContext } from "./context.js";
import { boolFlag, stringFlag } from "./flags.js";

export async function platformUpAction(
  context: CommandContext,
  mutationRunner: CommandContext["runner"],
): Promise<void> {
  const locks = {
    chartLock: stringFlag(context.parsed, "platform-chart-lock"),
    templateLock: stringFlag(context.parsed, "platform-template-lock"),
  };
  const note = await checkVersionFence(context.repository, mutationRunner);
  if (note !== undefined) {
    console.log(note);
  }
  const runVersion = featureEnabled(
    context.repository.environment,
    "platform-up-version-fence",
  )
    ? await readRunVersion(context.repository, mutationRunner, locks)
    : undefined;
  await platformUpGated({
    repository: context.repository,
    runner: mutationRunner,
    locks,
    onHost: boolFlag(context.parsed, "on-host"),
    recover: context.parsed.flags.has("recover"),
    up: async (options = { onHost: false }) =>
      await platformUp(
        await composePlatformDelivery(
          context.repository,
          mutationRunner,
          locks,
        ),
        mutationRunner,
        {
          onHost:
            options.onHost &&
            featureEnabled(
              context.repository.environment,
              platformRolloutRemoveFlag,
            ),
        },
      ),
  });
  if (runVersion !== undefined) {
    await writeVersionRecord(context.repository, mutationRunner, runVersion);
  }
}
