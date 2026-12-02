import { pathToFileURL } from "node:url";
import {
  type PlatformRequests,
  enabledComponents,
  findRoot,
  loadRepository,
  nodeCount,
} from "../config/index.js";
import { ProcessRunner, liveEnvironment } from "../runtime/index.js";
import { composeChartDelivery } from "./chart-delivery.js";
import { composeGoldenPathDelivery } from "./golden-path-delivery.js";
import { composeSuborgDelivery } from "./suborg-delivery.js";
import { helmRenderer, platformRequests } from "./platform-requests.js";

export async function renderPlatformRequests(
  env: NodeJS.ProcessEnv = process.env,
): Promise<PlatformRequests> {
  const chartLock = env["KORE_PLATFORM_CHART_LOCK"];
  const templateLock = env["KORE_PLATFORM_TEMPLATE_LOCK"];
  if (!chartLock || !templateLock) {
    throw new Error(
      "KORE_PLATFORM_CHART_LOCK and KORE_PLATFORM_TEMPLATE_LOCK must name the platform-charts.lock.json and template-images.lock.json the release publishes",
    );
  }
  const runner = new ProcessRunner();
  const repository = await composeSuborgDelivery(
    await composeGoldenPathDelivery(
      await composeChartDelivery(
        await loadRepository(liveEnvironment(), await findRoot()),
        chartLock,
      ),
      runner,
      templateLock,
    ),
    runner,
  );
  return platformRequests(
    enabledComponents(repository),
    nodeCount(repository.environment),
    helmRenderer(repository, runner),
  );
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.env["KORE_RUN_LIVE"] !== "1") {
    throw new Error("set KORE_RUN_LIVE=1 to render the real catalog with helm");
  }
  console.log(JSON.stringify(await renderPlatformRequests(), null, 2));
}
