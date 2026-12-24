import { homedir } from "node:os";
import {
  backupJobPolicy,
  isR2Endpoint,
  pruneBackups,
  r2BackupLock,
  s3ObjectAdmin,
} from "../cluster/index.js";
import {
  featureEnabled,
  loadRunTimeFile,
  runTimeFilePath,
  runTimeValue,
  runTimeValues,
  runTimeVariables,
} from "../config/index.js";
import { terminalConfirm } from "../resolver/index.js";
import { writeBackupWriteCredential } from "../security/index.js";
import { ledgerCopy } from "./commands-backup-ledger.js";
import { mutateAction } from "./context.js";
import type { CommandContext } from "./context.js";
import { print } from "./output.js";

export { dataCommand } from "./commands-backup-data.js";

type RunTimeLoader = () => Promise<Readonly<Record<string, string>>>;

async function readRunTimeValues(): Promise<Record<string, string>> {
  return runTimeValues(await loadRunTimeFile(runTimeFilePath(homedir())));
}

function databaseFlag(
  { flags }: CommandContext["parsed"],
  databaseBackups: boolean,
): string | undefined {
  const database = flags.get("database");
  if (typeof database === "boolean" || database === "") {
    throw new Error(
      databaseBackups
        ? `--database needs a database name, so nothing was applied. Every --database is refused, so drop the flag to write the shared target's key, which only the vps environment may do; no database may have its own backup target, since that path is refused for good (ticket 8927, "A database with its own backup target has no allowed key source", https://github.com/corekraft/kore/issues/8927)`
        : `--database needs a database name: pass --database <claim name>, or drop --database to write the credential of the shared target`,
    );
  }
  return database;
}

export async function backupCommand(
  context: CommandContext,
  loadValues: RunTimeLoader = readRunTimeValues,
): Promise<number> {
  const { repository, json } = context;
  const declared = repository.environment.backup;
  if (declared === undefined) {
    throw new Error(
      `no backup.target is declared for ${repository.environment.name}; declare backup.target in the ${repository.environment.name} overlay (ADR 0155)`,
    );
  }
  if (context.action === "policy") {
    const { bucket } = declared.target;
    const endpoint = featureEnabled(repository.environment, "database-backups")
      ? (runTimeValue(
          runTimeVariables.backupEndpoint,
          process.env,
          await loadValues(),
        ) ?? declared.target.endpoint)
      : declared.target.endpoint;
    const policy = isR2Endpoint(endpoint)
      ? { type: "r2-lock", ...r2BackupLock(bucket) }
      : {
          type: "s3",
          ...backupJobPolicy(bucket, repository.environment.name),
        };
    print(policy, json);
    return 0;
  }
  return await mutateAction(context, {
    "ledger-copy": async (_context, runner) => {
      print(await ledgerCopy(repository, runner), json);
    },
    "write-credential": async (_context, runner) => {
      const database = databaseFlag(
        context.parsed,
        featureEnabled(repository.environment, "database-backups"),
      );
      print(
        await writeBackupWriteCredential(
          repository,
          runner,
          undefined,
          database,
        ),
        json,
      );
    },
    prune: async (_context, runner) => {
      print(
        await pruneBackups(repository, {
          runner,
          admin: (credentials) =>
            s3ObjectAdmin({ target: declared.target, credentials }),
          confirm: terminalConfirm(Boolean(process.stdin.isTTY)),
          inCluster: process.env["KUBERNETES_SERVICE_HOST"] !== undefined,
        }),
        json,
      );
    },
  });
}
