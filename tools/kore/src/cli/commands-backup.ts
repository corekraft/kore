import {
  backupJobPolicy,
  pruneBackups,
  s3ObjectAdmin,
} from "../cluster/index.js";
import { backupEndpointErrors, backupTarget } from "../config/index.js";
import { terminalConfirm } from "../resolver/index.js";
import { mutateAction } from "./context.js";
import type { CommandContext } from "./context.js";
import { print } from "./output.js";

export async function backupCommand(context: CommandContext): Promise<number> {
  const { repository, json } = context;
  const declared = repository.environment.backup;
  if (declared === undefined) {
    throw new Error(
      `no backup.target is declared for ${repository.environment.name}; declare backup.target in the ${repository.environment.name} overlay (ADR 0155)`,
    );
  }
  if (context.action === "policy") {
    print(
      backupJobPolicy(declared.target.bucket, repository.environment.name),
      json,
    );
    return 0;
  }
  return await mutateAction(context, {
    prune: async (_context, runner) => {
      const refusals = backupEndpointErrors(
        repository.environment,
        process.env,
      );
      if (refusals.length > 0) {
        throw new Error(refusals.join("\n"));
      }
      const target = backupTarget(declared.target, process.env);
      print(
        await pruneBackups(repository, {
          runner,
          target,
          admin: (credentials) => s3ObjectAdmin({ target, credentials }),
          confirm: terminalConfirm(Boolean(process.stdin.isTTY)),
          inCluster: process.env["KUBERNETES_SERVICE_HOST"] !== undefined,
        }),
        json,
      );
    },
  });
}
