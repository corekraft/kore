import type { Repository } from "../config/index.js";
import {
  ChartPackagingError,
  chartLockDrift,
  chartLockDriftMessage,
  composeChartDelivery,
  composeGoldenPathDelivery,
  composeSuborgDelivery,
  fetchLocalStartLocks,
  fetchMainChartLock,
  fetchNewestMainChartLock,
  upChartLockDrift,
} from "../platform/index.js";
import type { Runner } from "../runtime/index.js";
import type { CommandContext } from "./context.js";
import { boolFlag, stringFlag } from "./flags.js";
import { print } from "./output.js";

async function checkChartLockFreshness(
  repository: Repository,
  runner: Runner,
  lockPath: string | undefined,
  required: boolean,
): Promise<void> {
  if (required && lockPath === undefined) {
    throw new Error(
      "--require-fresh-lock needs --platform-chart-lock <platform-charts.lock.json>, the lock the proof will install from",
    );
  }
  try {
    const rows = await upChartLockDrift(repository, runner, lockPath);
    if (rows.some((row) => row.drift) && lockPath !== undefined) {
      const message = chartLockDriftMessage(rows, lockPath);
      if (required) {
        throw new Error(message);
      }
      process.stderr.write(`warning: ${message}\n`);
    }
  } catch (error) {
    if (required || !(error instanceof ChartPackagingError)) {
      throw error;
    }
    process.stderr.write(
      `warning: the chart lock was not compared with the checkout: ${error.message}\n`,
    );
  }
}

export async function fetchChartLock(context: CommandContext): Promise<number> {
  const output = stringFlag(context.parsed, "output");
  if (output === undefined) {
    throw new Error(
      "kore local fetch-lock needs --output <platform-charts.lock.json>, the path the lock is written to",
    );
  }
  if (context.parsed.flags.get("commit") === true) {
    throw new Error(
      "kore local fetch-lock --commit needs the sha of the commit whose lock to fetch; omit --commit for the checkout's HEAD",
    );
  }
  if (boolFlag(context.parsed, "newest-on-main")) {
    if (context.parsed.flags.has("commit")) {
      throw new Error(
        "kore local fetch-lock --newest-on-main picks the commit itself, so it takes no --commit; drop --commit, or drop --newest-on-main to fetch that commit's lock",
      );
    }
    const newest = await fetchNewestMainChartLock(context.runner, {
      root: context.repository.root,
      output,
    });
    print(
      {
        status: "fetched",
        commit: newest.commit,
        checkout: newest.checkout,
        passedOver: newest.passedOver,
        path: newest.path,
      },
      context.json,
    );
    return 0;
  }
  const lock = await fetchMainChartLock(context.runner, {
    root: context.repository.root,
    commit: stringFlag(context.parsed, "commit"),
    output,
  });
  print(
    { status: "fetched", commit: lock.commit, path: lock.path },
    context.json,
  );
  return 0;
}

export async function lockCheck(context: CommandContext): Promise<number> {
  const lockPath = stringFlag(context.parsed, "platform-chart-lock");
  if (lockPath === undefined) {
    throw new Error(
      "kore local lock-check needs --platform-chart-lock <platform-charts.lock.json>, the release asset published with the charts",
    );
  }
  const releases = await chartLockDrift(
    context.repository,
    context.runner,
    lockPath,
  );
  const drifted = releases.filter((row) => row.drift).map((row) => row.name);
  print(
    {
      verdict:
        drifted.length > 0
          ? `drift in ${drifted.join(", ")}: this run would test the published chart, not the repository's; the fix is a release or a main publish that contains the change`
          : `no drift: the chart lock matches this checkout for ${releases.length} release${releases.length === 1 ? "" : "s"}`,
      releases,
    },
    context.json,
  );
  return drifted.length > 0 ? 1 : 0;
}

export async function composeLocalDelivery(
  context: CommandContext,
  runner: Runner,
): Promise<Repository> {
  const { repository, parsed } = context;
  const locks = await fetchLocalStartLocks(repository, runner, {
    chartLock: stringFlag(parsed, "platform-chart-lock"),
    templateLock: stringFlag(parsed, "platform-template-lock"),
  });
  const charts = await composeChartDelivery(repository, locks.chartLock);
  await checkChartLockFreshness(
    repository,
    runner,
    locks.chartLock,
    boolFlag(parsed, "require-fresh-lock"),
  );
  const golden = await composeGoldenPathDelivery(
    charts,
    runner,
    locks.templateLock,
  );
  return await composeSuborgDelivery(golden, runner);
}
