import {
  exportRetainedData,
  kubectlRestoreObjectReader,
  refuseIfRestoreObjectsAbsent,
  restoreFromTarget,
  restoreRetainedData,
  runOnDemandBackup,
} from "../cluster/index.js";
import {
  databaseBackupsFlag,
  featureEnabled,
  openbaoRestoreLoginFlag,
  openbaoSnapshotsFlag,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { mutateAction } from "./context.js";
import type { CommandContext } from "./context.js";
import { boolFlag, scratchDatabaseFlag, stringFlag } from "./flags.js";
import { print } from "./output.js";

interface Ticket {
  title: string;
  url: string;
}

const cloneDatabase: Ticket = {
  title:
    "Clone a database from the live primary into a scratch database, never stored",
  url: "https://github.com/corekraft/kore/issues/1657",
};

const restoreOpenBaoSnapshot: Ticket = {
  title:
    "Restore an OpenBao snapshot from the controller into a fresh instance",
  url: "https://github.com/corekraft/kore/issues/1660",
};

const restorePolicyLifetime = "8 hours";

function notBuilt(
  subject: string,
  flag: string,
  ticket: Ticket,
  detail = "",
): Error {
  return new Error(
    `${subject} is not built yet: it is gated by the flag ${flag} and built by ${ticket.title} (${ticket.url}), so it refuses until then${detail}`,
  );
}

export async function dataBackupCommand(
  context: CommandContext,
  runner: Runner,
): Promise<void> {
  const { repository, parsed, json } = context;
  if (!featureEnabled(repository.environment, databaseBackupsFlag)) {
    throw new Error(
      `kore data backup is gated by the flag ${databaseBackupsFlag}, which is off in ${repository.environment.name}, so no backup job was started. The flag turns on only through harness flag activate, after its live-run outcome is recorded`,
    );
  }
  if (parsed.flags.get("service") === true) {
    throw new Error(
      "--service needs a service name: pass --service <name>, or drop --service to back up every service",
    );
  }
  print(
    await runOnDemandBackup(repository, runner, {
      service: stringFlag(parsed, "service"),
    }),
    json,
  );
}

export function dataCloneCommand(): never {
  throw notBuilt("kore data clone", databaseBackupsFlag, cloneDatabase);
}

export async function openbaoSnapshotRestoreCommand(
  context: CommandContext,
  runner: Runner,
): Promise<void> {
  const { repository } = context;
  if (!featureEnabled(repository.environment, openbaoRestoreLoginFlag)) {
    throw notBuilt(
      "the OpenBao snapshot restore",
      openbaoSnapshotsFlag,
      restoreOpenBaoSnapshot,
      `. The restore policy it uses has a lifetime of ${restorePolicyLifetime}`,
    );
  }
  await refuseIfRestoreObjectsAbsent(
    kubectlRestoreObjectReader(runner, repository.environment.kubeContext),
  );
  throw new Error(
    `the OpenBao snapshot restore itself is not built yet: it is built by ${restoreOpenBaoSnapshot.title} (${restoreOpenBaoSnapshot.url}), so it refuses until then`,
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
    backup: async (backupContext, runner) =>
      dataBackupCommand(backupContext, runner),
    clone: async () => dataCloneCommand(),
    "openbao-restore": async (openbaoContext, runner) =>
      openbaoSnapshotRestoreCommand(openbaoContext, runner),
  });
}
