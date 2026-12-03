import { appDown, appStatus, appUpRelease } from "../app/index.js";
import {
  clusterDestroy,
  clusterStatus,
  clusterStop,
  clusterUp,
  exportRetainedData,
  restoreFromTarget,
  restoreRetainedData,
} from "../cluster/index.js";
import {
  bootstrapControllers,
  chartVersionRowPrefix,
  closeGateIfDegraded,
  platformClaimsStatus,
  platformDestroy,
  platformRender,
  platformStatusReport,
  platformStop,
  composeChartDelivery,
  composeGoldenPathDelivery,
  composeSuborgDelivery,
  composePlatformDelivery,
  platformPreflight,
  platformUp,
  readinessFailureSummary,
  uninstallGatedRelease,
} from "../platform/index.js";
import type { Runner } from "../runtime/index.js";
import { mutateAction } from "./context.js";
import type { CommandContext } from "./context.js";
import { boolFlag, scratchDatabaseFlag, stringFlag } from "./flags.js";
import { imageLockFlag } from "./image-lock-flag.js";
import { print } from "./output.js";

export { backupCommand } from "./commands-backup.js";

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
  await platformRender(context.repository, context.runner, output, {
    offline: boolFlag(context.parsed, "offline"),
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

async function platformUpRepository(context: CommandContext, runner: Runner) {
  const charts = await composeChartDelivery(
    context.repository,
    stringFlag(context.parsed, "platform-chart-lock"),
  );
  const golden = await composeGoldenPathDelivery(
    charts,
    runner,
    stringFlag(context.parsed, "platform-template-lock"),
  );
  return await composeSuborgDelivery(golden, runner);
}

async function platformUpAction(
  context: CommandContext,
  mutationRunner: Runner,
): Promise<void> {
  const { repository } = context;
  const chartLock = stringFlag(context.parsed, "platform-chart-lock");
  const templateLock = stringFlag(context.parsed, "platform-template-lock");
  await platformPreflight(repository, mutationRunner, {
    chartLock,
    templateLock,
  });
  await platformUp(
    await platformUpRepository(context, mutationRunner),
    mutationRunner,
  );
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
  });
  print(
    { status: "valid", output: output ?? "stdout discarded" },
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
        !name.startsWith(chartVersionRowPrefix) &&
        status !== "ready" &&
        status !== "gated-off",
    )
      ? 1
      : 0;
  }
  if (context.action === "render" && renderLocksGiven(context)) {
    return await platformRenderWithLocks(context);
  }
  if (context.action === "render") {
    return await platformRenderCommand(context);
  }
  return await mutateAction(context, {
    bootstrap: async (_context, mutationRunner) =>
      await bootstrapControllers(repository, mutationRunner),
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
  runner: Runner,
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

export async function dataCommand(context: CommandContext): Promise<number> {
  const { repository, parsed, json } = context;
  return await mutateAction(context, {
    export: async (_context, runner) =>
      print(
        await exportRetainedData(repository, runner, {
          namespace: stringFlag(parsed, "namespace") ?? "reference",
        }),
        json,
      ),
    restore: async (_context, runner) => {
      const from = stringFlag(parsed, "from");
      if (!from) {
        throw new Error(
          "data restore requires --from <artifact file name in .kore/exports/<environment>>, or the object key the backup target holds",
        );
      }
      const identity = stringFlag(parsed, "identity");
      const into = scratchDatabaseFlag(parsed);
      if (from.includes("/")) {
        const restored = await restoreFromTarget(repository, runner, {
          from,
          ...(into ? { into } : {}),
          ...(identity ? { identity } : {}),
          overwriteData: boolFlag(parsed, "overwrite-data"),
          yes: boolFlag(parsed, "yes"),
          inCluster: process.env["KUBERNETES_SERVICE_HOST"] !== undefined,
        });
        print(restored, json);
        return;
      }
      if (into !== undefined) {
        throw new Error(
          "--into applies only to a restore from the backup target (an object key with a slash); a local export loads into the database it holds, so drop --into or pass the object key of a backup in the target",
        );
      }
      print(
        await restoreRetainedData(repository, runner, {
          from,
          ...(identity ? { identity } : {}),
          overwriteData: boolFlag(parsed, "overwrite-data"),
          yes: boolFlag(parsed, "yes"),
        }),
        json,
      );
    },
  });
}
