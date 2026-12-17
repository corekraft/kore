import {
  appliedRevisionHeaderFlag,
  featureEnabled,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { composeChartDelivery } from "./chart-delivery.js";
import { composeGoldenPathDelivery } from "./golden-path-delivery.js";
import { git } from "./kore-repository.js";
import { composeSuborgDelivery } from "./suborg-delivery.js";

export interface DeliveryLocks {
  chartLock: string | undefined;
  templateLock: string | undefined;
}

export async function composePlatformDelivery(
  repository: Repository,
  runner: Runner,
  locks: DeliveryLocks,
): Promise<Repository> {
  const appliedCommit = featureEnabled(
    repository.environment,
    appliedRevisionHeaderFlag,
  )
    ? await git(repository, runner, ["rev-parse", "HEAD"])
    : undefined;
  const charts = await composeChartDelivery(
    repository,
    locks.chartLock,
    appliedCommit,
  );
  const golden = await composeGoldenPathDelivery(
    charts,
    runner,
    locks.templateLock,
  );
  return await composeSuborgDelivery(golden, runner);
}
