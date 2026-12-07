import { readFile } from "node:fs/promises";
import {
  bootstrapControllers,
  chartVersionRowPrefix,
  closeGateIfDegraded,
  platformClaimsStatus,
  platformDestroy,
  platformRender,
  platformStatusReport,
  platformStop,
  composePlatformDelivery,
  platformUp,
  platformUpGated,
  readinessFailureSummary,
  uninstallGatedRelease,
} from "../platform/index.js";
import type { Runner } from "../runtime/index.js";
import { mutateAction } from "./context.js";
import type { CommandContext } from "./context.js";
import { destroyOptions } from "./destroy-options.js";
import { boolFlag, stringFlag } from "./flags.js";
import { print } from "./output.js";

const throwawayAdminPasswordFlag = "throwaway-admin-password-stdin";

async function throwawayAdminPassword(
  context: CommandContext,
): Promise<string | undefined> {
  if (stringFlag(context.parsed, throwawayAdminPasswordFlag) !== undefined) {
    throw new Error(
      "--throwaway-admin-password-stdin takes no value: pipe the throwaway admin password on stdin instead",
    );
  }
  if (!boolFlag(context.parsed, throwawayAdminPasswordFlag)) {
    return undefined;
  }
  if (!boolFlag(context.parsed, "offline")) {
    throw new Error(
      "--throwaway-admin-password-stdin needs --offline: a throwaway admin password is accepted only by an offline render, so it never reaches a cluster",
    );
  }
  const password = (await readFile("/dev/stdin", "utf8")).replace(/\n$/, "");
  if (password === "") {
    throw new Error(
      "--throwaway-admin-password-stdin read an empty password from stdin: pipe a non-empty value, or drop the flag",
    );
  }
  return password;
}

async function platformRenderOptions(context: CommandContext): Promise<{
  offline: boolean;
  throwawayAdminPassword?: string;
}> {
  const offline = boolFlag(context.parsed, "offline");
  const password = await throwawayAdminPassword(context);
  return password === undefined
    ? { offline }
    : { offline, throwawayAdminPassword: password };
}

async function platformRenderCommand(context: CommandContext): Promise<number> {
  const output = stringFlag(context.parsed, "output");
  await platformRender(
    context.repository,
    context.runner,
    output,
    await platformRenderOptions(context),
  );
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

async function platformUpAction(
  context: CommandContext,
  mutationRunner: Runner,
): Promise<void> {
  const locks = {
    chartLock: stringFlag(context.parsed, "platform-chart-lock"),
    templateLock: stringFlag(context.parsed, "platform-template-lock"),
  };
  await platformUpGated({
    repository: context.repository,
    runner: mutationRunner,
    locks,
    up: async () =>
      await platformUp(
        await composePlatformDelivery(
          context.repository,
          mutationRunner,
          locks,
        ),
        mutationRunner,
      ),
  });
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
  const options = await platformRenderOptions(context);
  const composed = await composePlatformDelivery(
    context.repository,
    context.runner,
    {
      chartLock: stringFlag(context.parsed, "platform-chart-lock"),
      templateLock: stringFlag(context.parsed, "platform-template-lock"),
    },
  );
  await platformRender(composed, context.runner, output, options);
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
