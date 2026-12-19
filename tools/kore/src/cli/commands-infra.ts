import { appDown, appStatus, appUpRelease } from "../app/index.js";
import {
  clusterDestroy,
  clusterStatus,
  clusterStop,
  clusterUp,
} from "../cluster/index.js";
import {
  backupFreshnessStatusName,
  backupUnprotectedRowName,
  bootstrapControllers,
  chartVersionRowPrefix,
  closeGateIfDegraded,
  fetchCharts,
  platformClaimsStatus,
  platformDestroy,
  platformRender,
  platformStatusReport,
  platformStop,
  composePlatformDelivery,
  shadowDigestPullRequest,
  readinessFailureSummary,
  uninstallGatedRelease,
  writeDigestPullRequestFile,
} from "../platform/index.js";
import { mutateAction } from "./context.js";
import type { CommandContext } from "./context.js";
import { platformUpAction } from "./platform-up-action.js";
import { boolFlag, stringFlag, throwawayAdminPasswordOption } from "./flags.js";
import { imageLockFlag } from "./image-lock-flag.js";
import { print } from "./output.js";

export { backupCommand, dataCommand } from "./commands-backup.js";

function destroyOptions(context: CommandContext): {
  yes: boolean;
  purgeData: boolean;
  force: boolean;
} {
  return {
    yes: boolFlag(context.parsed, "yes"),
    purgeData: boolFlag(context.parsed, "purge-data"),
    force: boolFlag(context.parsed, "force"),
  };
}

export async function clusterCommand(context: CommandContext): Promise<number> {
  const { repository, runner, json } = context;
  if (context.action === "status") {
    print(await clusterStatus(repository, runner), json);
    return 0;
  }
  return await mutateAction(context, {
    up: async (_context, mutationRunner) =>
      await clusterUp(repository, mutationRunner),
    stop: async (_context, mutationRunner) =>
      await clusterStop(repository, mutationRunner),
    destroy: async (_context, mutationRunner) =>
      await clusterDestroy(repository, mutationRunner, destroyOptions(context)),
  });
}

async function platformRenderCommand(context: CommandContext): Promise<number> {
  const output = stringFlag(context.parsed, "output");
  const chartCache = stringFlag(context.parsed, "chart-cache");
  if (context.parsed.flags.has("chart-cache") && !chartCache) {
    throw new Error(
      "platform render --chart-cache needs a directory. To fix: rerun with --chart-cache /path/to/cache",
    );
  }
  await platformRender(context.repository, context.runner, output, {
    offline: boolFlag(context.parsed, "offline"),
    chartCache,
    ...(await throwawayAdminPasswordOption(context.parsed)),
  });
  print(
    { status: "valid", output: output ?? "stdout discarded" },
    context.json,
  );
  return 0;
}

export async function statusCommand(context: CommandContext): Promise<number> {
  const report = await platformClaimsStatus(context.repository, context.runner);
  print(report, context.json);
  return report.status === "degraded" ? 1 : 0;
}

function renderLocksGiven(context: CommandContext): boolean {
  return (
    stringFlag(context.parsed, "platform-chart-lock") !== undefined ||
    stringFlag(context.parsed, "platform-template-lock") !== undefined
  );
}

async function platformRenderWithLocks(
  context: CommandContext,
): Promise<number> {
  const output = stringFlag(context.parsed, "output");
  const admin = await throwawayAdminPasswordOption(context.parsed);
  const composed = await composePlatformDelivery(
    context.repository,
    context.runner,
    {
      chartLock: stringFlag(context.parsed, "platform-chart-lock"),
      templateLock: stringFlag(context.parsed, "platform-template-lock"),
    },
  );
  await platformRender(composed, context.runner, output, {
    offline: boolFlag(context.parsed, "offline"),
    ...admin,
  });
  print(
    { status: "valid", output: output ?? "stdout discarded" },
    context.json,
  );
  return 0;
}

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

export async function platformCommand(
  context: CommandContext,
): Promise<number> {
  const { repository, runner, json } = context;
  if (context.action === "status") {
    const rows = await platformStatusReport(repository, runner);
    print(rows, json);
    return rows.some(
      ({ name, status }) =>
        name !== "crd-ownership" &&
        name !== "backups" &&
        name !== backupFreshnessStatusName &&
        name !== backupUnprotectedRowName &&
        !name.startsWith(chartVersionRowPrefix) &&
        status !== "ready" &&
        status !== "gated-off",
    )
      ? 1
      : 0;
  }
  if (context.action === "digest-pr") {
    return await digestPrCommand(context);
  }
  if (context.action === "fetch-charts") {
    return await fetchChartsCommand(context);
  }
  if (context.action === "render" && renderLocksGiven(context)) {
    return await platformRenderWithLocks(context);
  }
  if (context.action === "render") {
    return await platformRenderCommand(context);
  }
  return await mutateAction(context, {
    bootstrap: async (_context, mutationRunner) =>
      void (await bootstrapControllers(repository, mutationRunner)),
    up: async (_context, mutationRunner) =>
      await platformUpAction(context, mutationRunner),
    "gate-check": async (_context, mutationRunner) => {
      const result = await closeGateIfDegraded(repository, mutationRunner);
      print(
        {
          gate: result.failures.length === 0 ? "healthy" : "unhealthy",
          closed: result.closed,
          failures: result.failures,
        },
        json,
      );
      if (result.failures.length > 0) {
        throw new Error(
          `the application admission gate is closed for new applications: ${readinessFailureSummary(result.evidence)}. Running workloads are untouched; fix the prerequisite and run kore platform up`,
        );
      }
    },
    stop: async (_context, mutationRunner) =>
      await platformStop(
        repository,
        mutationRunner,
        {},
        { force: boolFlag(context.parsed, "force") },
      ),
    destroy: async (_context, mutationRunner) =>
      await platformDestroy(
        repository,
        mutationRunner,
        destroyOptions(context),
      ),
    uninstall: async (_context, mutationRunner) =>
      await platformUninstall(context, mutationRunner),
  });
}

async function platformUninstall(
  context: CommandContext,
  runner: CommandContext["runner"],
): Promise<void> {
  const name = context.parsed.positional[0];
  if (!name) {
    throw new Error(
      "platform uninstall requires the component name: kore platform uninstall <component> --environment <name> [--yes] [--purge-data]",
    );
  }
  print(
    await uninstallGatedRelease(context.repository, runner, name, {
      yes: boolFlag(context.parsed, "yes"),
      purgeData: boolFlag(context.parsed, "purge-data"),
    }),
    context.json,
  );
}

export async function appCommand(context: CommandContext): Promise<number> {
  const { repository, runner, json } = context;
  const name = context.parsed.positional[0];
  if (!name) {
    throw new Error("application name is required");
  }
  if (context.action === "status") {
    print(await appStatus(repository, runner, name), json);
    return 0;
  }
  return await mutateAction(
    context,
    {
      up: async (_context, mutationRunner) =>
        await appUpRelease(
          repository,
          mutationRunner,
          name,
          imageLockFlag(context.parsed, repository.root),
        ),
      down: async (_context, mutationRunner) => {
        const { retained, warnings } = await appDown(
          repository,
          mutationRunner,
          name,
        );
        for (const warning of warnings) {
          process.stderr.write(`warning: ${warning}\n`);
        }
        if (json) {
          print({ name, retained, ...(warnings.length && { warnings }) }, json);
        } else if (retained.length) {
          print({ name, retained }, json);
        }
      },
    },
    `app ${context.action ?? ""} ${name}`,
  );
}
