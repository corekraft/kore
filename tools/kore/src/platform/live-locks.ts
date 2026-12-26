import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  composePlatformDelivery,
  type DeliveryLocks,
} from "./platform-delivery.js";
import { platformUp } from "./up.js";

export const chartLockVariable = "KORE_PLATFORM_CHART_LOCK";
export const templateLockVariable = "KORE_PLATFORM_TEMPLATE_LOCK";

function requiredLock(
  env: NodeJS.ProcessEnv,
  variable: string,
  file: string,
): string {
  const value = env[variable];
  if (value === undefined || value === "") {
    throw new Error(
      `${variable} must name the ${file} that the nightly fetched; set ${variable} to its path, as kore local up takes it with --platform-chart-lock or --platform-template-lock`,
    );
  }
  return value;
}

export function liveDeliveryLocks(
  env: NodeJS.ProcessEnv = process.env,
): DeliveryLocks {
  return {
    chartLock: requiredLock(
      env,
      chartLockVariable,
      "platform-charts.lock.json",
    ),
    templateLock: requiredLock(
      env,
      templateLockVariable,
      "template-images.lock.json",
    ),
  };
}

export async function platformUpLive(
  repository: Repository,
  runner: Runner,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const locks = liveDeliveryLocks(env);
  await platformUp(
    await composePlatformDelivery(repository, runner, locks),
    runner,
  );
}
