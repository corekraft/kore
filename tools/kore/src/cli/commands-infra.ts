import { appDown, appStatus, appUpRelease } from "../app/index.js";
import {
  clusterDestroy,
  clusterStatus,
  clusterStop,
  clusterUp,
  exportRetainedData,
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
import { boolFlag, stringFlag } from "./flags.js";
import { imageLockFlag } from "./image-lock-flag.js";
import { print } from "./output.js";

// Backup prune and policy sit with the data commands, since they manage retained data's copies.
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

/**
 * Reports the Organization and Service claims' readiness. Read-only; exits 1
 * while a claim is not ready, and 0 while the flag is off.
 */
export async function statusCommand(context: CommandContext): Promise<number> {
  const report = await platformClaimsStatus(context.repository, context.runner);
  print(report, context.json);
  return report.status === "degraded" ? 1 : 0;
}

/**
 * The repository `platform up` installs: the chart lock, the template lock and the Kore
 * URL the suborg projects admit, all composed before any cluster call (issue 1553).
 */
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

/**
 * Installs the platform. A vps run is preflighted first, which names every
 * missing prerequisite before the first change (ADR 0147); then the repository
 * delivery is composed, with the chart lock schema-checked before any cluster
 * call, and the install runs.
 */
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

/** Whether the render was given a release lock. With neither, the render is the one it always was. */
function renderLocksGiven(context: CommandContext): boolean {
  return (
    stringFlag(context.parsed, "platform-chart-lock") !== undefined ||
    stringFlag(context.parsed, "platform-template-lock") !== undefined
  );
}

/**
 * Renders with the locks it was given. Each lock is composed through the platform
 * composition before anything is rendered, so a refused lock stops the render with
 * nothing printed or written (issue 2483).
 */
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
    // Plain rows print scalar fields; --json carries the nested findings.
    const rows = await platformStatusReport(repository, runner);
    print(rows, json);
    // Success is never reported before the gate is open, nor while any
    // prerequisite is unready (ADR 0067). CRD ownership, backup freshness and
    // the chart rows are audit-only: none is a prerequisite of admitting applications.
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

/**
 * Uninstalls the release of a turned-off feature flag, named by the positional
 * argument. Without --yes it removes nothing and says what it would remove.
 */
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
          "data restore requires --from <artifact file name in .kore/exports/<environment>>",
        );
      }
      const identity = stringFlag(parsed, "identity");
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
