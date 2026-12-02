import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { composeChartDelivery } from "./chart-delivery.js";
import { composeGoldenPathDelivery } from "./golden-path-delivery.js";
import { composeSuborgDelivery } from "./suborg-delivery.js";

/**
 * The release locks a platform delivery is composed from. Each is read only
 * while its release is installed; a missing one refuses, naming its flag.
 */
export interface DeliveryLocks {
  chartLock: string | undefined;
  templateLock: string | undefined;
}

/**
 * The repository the platform delivers from: the chart lock, then the template
 * lock, then the Kore URL, each composed on the one before. A render given a
 * lock composes through here, so it gives each chart the values the install
 * gives it (issue 2483). `platform up` keeps its own sequence, unchanged, and
 * the same composers. Nothing here touches the cluster.
 */
export async function composePlatformDelivery(
  repository: Repository,
  runner: Runner,
  locks: DeliveryLocks,
): Promise<Repository> {
  const charts = await composeChartDelivery(repository, locks.chartLock);
  const golden = await composeGoldenPathDelivery(
    charts,
    runner,
    locks.templateLock,
  );
  return await composeSuborgDelivery(golden, runner);
}
