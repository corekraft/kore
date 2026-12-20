import {
  fetchCharts,
  shadowDigestPullRequest,
  writeDigestPullRequestFile,
} from "../platform/index.js";
import type { CommandContext } from "./context.js";
import { composeConfigDeliveryCommand } from "./commands-compose-config-delivery.js";
import { boolFlag, stringFlag } from "./flags.js";
import { print } from "./output.js";

async function fetchChartsCommand(context: CommandContext): Promise<number> {
  const cacheDirectory = stringFlag(context.parsed, "chart-cache");
  if (cacheDirectory === undefined) {
    throw new Error(
      "platform fetch-charts needs --chart-cache <directory>: the directory the charts are written to, which kore platform render --offline --chart-cache reads. To fix: rerun with --chart-cache /path/to/cache",
    );
  }
  const fetched = await fetchCharts(
    context.repository,
    context.runner,
    cacheDirectory,
  );
  print({ fetched }, context.json);
  return 0;
}

async function digestPrCommand(context: CommandContext): Promise<number> {
  const tag = stringFlag(context.parsed, "tag");
  if (tag === undefined) {
    throw new Error(
      "platform digest-pr needs --tag <vX.Y.Z>, the release whose lock set the body records. To fix: rerun with --tag v1.2.3, the tag of a published release",
    );
  }
  if (boolFlag(context.parsed, "write")) {
    const path = await writeDigestPullRequestFile(
      context.runner,
      context.repository,
      tag,
    );
    print({ written: path }, context.json);
    return 0;
  }
  print(
    await shadowDigestPullRequest(context.runner, context.repository, tag),
    context.json,
  );
  return 0;
}

export async function platformChartsAction(
  context: CommandContext,
): Promise<number | undefined> {
  if (context.action === "digest-pr") {
    return await digestPrCommand(context);
  }
  if (context.action === "fetch-charts") {
    return await fetchChartsCommand(context);
  }
  if (context.action === "compose-config-delivery") {
    return await composeConfigDeliveryCommand(context);
  }
  return undefined;
}
