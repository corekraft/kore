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
import { mutateAction } from "./context.js";
import type { CommandContext } from "./context.js";
import { destroyOptions } from "./destroy-options.js";
import { boolFlag, scratchDatabaseFlag, stringFlag } from "./flags.js";
import { imageLockFlag } from "./image-lock-flag.js";
import { print } from "./output.js";

export { backupCommand } from "./commands-backup.js";
export { platformCommand, statusCommand } from "./commands-platform.js";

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
