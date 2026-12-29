import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  composePlatformDelivery,
  type DeliveryLocks,
} from "./platform-delivery.js";
import { platformUp } from "./up.js";

interface LiveLock {
  variable: string;
  file: string;
  fetch: string;
  flag: string;
}

const chartLock: LiveLock = {
  variable: "KORE_PLATFORM_CHART_LOCK",
  file: "platform-charts.lock.json",
  fetch:
    "kore local fetch-lock --output <platform-charts.lock.json> --newest-on-main",
  flag: "--platform-chart-lock",
};

const templateLock: LiveLock = {
  variable: "KORE_PLATFORM_TEMPLATE_LOCK",
  file: "template-images.lock.json",
  fetch:
    "gh release download --pattern template-images.lock.json --dir <directory>",
  flag: "--platform-template-lock",
};

function requiredLock(env: NodeJS.ProcessEnv, lock: LiveLock): string {
  const value = env[lock.variable];
  if (value === undefined || value === "") {
    throw new Error(
      `${lock.variable} must name the ${lock.file}. Fetch it with \`${lock.fetch}\`, then set ${lock.variable} to its path. Live proofs install from it, as kore local up does with ${lock.flag}.`,
    );
  }
  return value;
}

export function liveDeliveryLocks(
  env: NodeJS.ProcessEnv = process.env,
): DeliveryLocks {
  return {
    chartLock: requiredLock(env, chartLock),
    templateLock: requiredLock(env, templateLock),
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
