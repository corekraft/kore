import {
  composePlatformDelivery,
  platformUp,
  platformUpGated,
  refuseRecover,
  refuseWhileHoldLive,
} from "../platform/index.js";
import type { Runner } from "../runtime/index.js";
import type { CommandContext } from "./context.js";
import { boolFlag, stringFlag } from "./flags.js";

export async function platformUpAction(
  context: CommandContext,
  mutationRunner: Runner,
): Promise<void> {
  const locks = {
    chartLock: stringFlag(context.parsed, "platform-chart-lock"),
    templateLock: stringFlag(context.parsed, "platform-template-lock"),
  };
  if (boolFlag(context.parsed, "recover")) {
    refuseRecover(context.repository);
  }
  await platformUpGated({
    repository: context.repository,
    runner: mutationRunner,
    locks,
    onHost: boolFlag(context.parsed, "on-host"),
    up: async () => {
      await refuseWhileHoldLive(context.repository, mutationRunner);
      await platformUp(
        await composePlatformDelivery(
          context.repository,
          mutationRunner,
          locks,
        ),
        mutationRunner,
      );
    },
  });
}
