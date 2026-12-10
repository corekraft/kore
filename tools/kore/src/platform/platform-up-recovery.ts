import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  composePlatformDelivery,
  type DeliveryLocks,
} from "./platform-delivery.js";
import { recoveryHoldFor, renderRecoveryHold } from "./recovery-hold-up.js";
import type { RecoveryHold } from "./recovery-hold.js";
import { platformUp } from "./up.js";

export function holdDelivery(
  repository: Repository,
  hold: RecoveryHold | undefined,
): Repository {
  if (hold === undefined) {
    return repository;
  }
  const chartDelivery = repository.chartDelivery;
  if (chartDelivery === undefined) {
    throw new Error(
      `--recover needs the chart delivery values of ${repository.environment.name}, which are composed from --platform-chart-lock; pass the platform-charts.lock.json attached to the release`,
    );
  }
  return {
    ...repository,
    chartDelivery: { ...chartDelivery, maintenanceHold: true },
  };
}

export async function platformUpWithRecovery(
  repository: Repository,
  runner: Runner,
  locks: DeliveryLocks,
  recover: boolean,
  report: (line: string) => void,
): Promise<void> {
  const hold = await recoveryHoldFor(repository, recover);
  const composed = await composePlatformDelivery(repository, runner, locks);
  if (hold === undefined) {
    await platformUp(composed, runner);
    return;
  }
  const held = holdDelivery(composed, hold);
  report(renderRecoveryHold(repository.environment.name, hold));
  await platformUp(held, runner, { recover: true });
}
