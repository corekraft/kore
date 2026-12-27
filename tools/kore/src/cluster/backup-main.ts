import { parseArgs } from "node:util";
import { ProcessRunner, type Runner } from "../runtime/index.js";
import { backupConfigFromEnv, databaseStoreConfig } from "./backup-config.js";
import type {
  WeeklyRestoreDrillInputs,
  WeeklyRestoreDrillVerdict,
} from "./backup-drill.js";
import {
  NotBuiltError,
  databaseBackupsFlag,
  openbaoSnapshotsFlag,
} from "./backup-records.js";
import {
  freshnessRecorder,
  parseBatchDatabases,
  runBackup,
  runBackupBatch,
  type BackupBatch,
  type BackupOutcome,
} from "./backup-run.js";
import { s3ObjectStore } from "./backup-s3.js";
import { dumpDatabase, encryptDump, readPassword } from "./backup-tools.js";

export type WeeklyDrillDeps = Pick<
  WeeklyRestoreDrillInputs,
  "canary" | "evidence" | "refuseOutsidePrefix"
> & { features: Record<string, boolean> };

export interface BackupProgramInput {
  argv: readonly string[];
  env: NodeJS.ProcessEnv;
  runner: Runner;
  now: Date;
  clock?: () => Date;
  weeklyDrill?: WeeklyDrillDeps | undefined;
  openbaoSnapshot?: { features: Record<string, boolean> } | undefined;
}

const passwordDirWithoutDatabases =
  "--password-dir is only used with --databases, which names each database's password file; a single database takes --namespace, --cluster and --database";

const credentialsDirWithoutDatabases =
  "--credentials-dir is only used with --databases, where an entry can name its own bucket; a single database uses the shared target";

const unbuiltModes = new Map<string, { flag: string; ticket: number }>([
  ["openbao-snapshot", { flag: openbaoSnapshotsFlag, ticket: 1659 }],
  ["weekly-restore-drill", { flag: databaseBackupsFlag, ticket: 1663 }],
]);

function requiredFlag(value: string | undefined, name: string): string {
  if (!value) {
    throw new Error(`--${name} is required`);
  }
  return value;
}

function refuseUnbuiltMode(mode: string | undefined): void {
  if (mode === undefined || mode === "backup") {
    return;
  }
  const unbuilt = unbuiltModes.get(mode);
  if (unbuilt === undefined) {
    throw new Error(
      `--mode must be backup, openbao-snapshot or weekly-restore-drill, not "${mode}"`,
    );
  }
  throw new NotBuiltError(
    `kore-backup --mode ${mode}`,
    unbuilt.flag,
    unbuilt.ticket,
  );
}

function parseBackupArgs(argv: readonly string[]) {
  return parseArgs({
    args: [...argv],
    options: {
      environment: { type: "string" },
      namespace: { type: "string" },
      cluster: { type: "string" },
      database: { type: "string" },
      recipient: { type: "string", multiple: true },
      "drill-recipient": { type: "string" },
      canary: { type: "boolean" },
      mode: { type: "string" },
      "seal-key-id": { type: "string" },
      databases: { type: "string" },
      "password-dir": { type: "string" },
      "credentials-dir": { type: "string" },
    },
    strict: true,
  }).values;
}

type BackupArgs = ReturnType<typeof parseBackupArgs>;

async function backupDatabases(
  input: BackupProgramInput,
  values: BackupArgs,
  databases: string,
): Promise<BackupBatch> {
  if (
    values.namespace !== undefined ||
    values.cluster !== undefined ||
    values.database !== undefined
  ) {
    throw new Error(
      "--databases cannot be mixed with --namespace, --cluster or --database: the list names every database the run backs up",
    );
  }
  if (values.canary !== undefined || values["drill-recipient"] !== undefined) {
    throw new Error(
      "--canary and --drill-recipient cannot be given with --databases: each entry in the list names its own drillRecipient",
    );
  }
  const environment = requiredFlag(values.environment, "environment");
  const passwordDir = requiredFlag(values["password-dir"], "password-dir");
  const list = parseBatchDatabases(databases);
  const config = backupConfigFromEnv(input.env);
  const clock = input.clock ?? (() => new Date());
  const record = freshnessRecorder(input.env);
  return await runBackupBatch(list, async (database) => {
    const store = s3ObjectStore(
      await databaseStoreConfig(config, database, values["credentials-dir"]),
    );
    const password = await readPassword(passwordDir, database.cluster);
    return await runBackup(
      {
        dump: (name) =>
          dumpDatabase(input.runner, name, {
            host: database.host,
            user: database.user,
            password,
          }),
        encrypt: (recipients, plaintext) =>
          encryptDump(input.runner, recipients, plaintext),
        store,
        record,
      },
      {
        environment,
        namespace: database.namespace,
        cluster: database.cluster,
        database: database.postgresDatabase,
        servicePath: database.ownTarget?.servicePath,
        kind: config.kind,
        canary: database.drillRecipient !== undefined,
        recipients: values.recipient ?? [],
        drillRecipient: database.drillRecipient,
        now: clock(),
      },
    );
  });
}

async function weeklyRestoreDrill(
  input: BackupProgramInput,
  drill: WeeklyDrillDeps,
  values: BackupArgs,
): Promise<WeeklyRestoreDrillVerdict> {
  if (values.databases !== undefined) {
    throw new Error(
      "the weekly restore drill checks one canary database: --databases names a list, so give --namespace, --cluster and --database instead",
    );
  }
  if (values["password-dir"] !== undefined) {
    throw new Error(passwordDirWithoutDatabases);
  }
  const environment = requiredFlag(values.environment, "environment");
  const { runWeeklyRestoreDrill } = await import("./backup-drill.js");
  return await runWeeklyRestoreDrill({
    job: {
      environment,
      namespace: requiredFlag(values.namespace, "namespace"),
      cluster: requiredFlag(values.cluster, "cluster"),
      database: requiredFlag(values.database, "database"),
      drillRecipient: requiredFlag(
        values["drill-recipient"],
        "drill-recipient",
      ),
    },
    canary: drill.canary,
    refuseOutsidePrefix: drill.refuseOutsidePrefix,
    environment: { name: environment, features: drill.features },
    evidence: drill.evidence,
    now: input.now,
  });
}

export async function backupProgram(
  input: BackupProgramInput,
): Promise<BackupOutcome | BackupBatch | WeeklyRestoreDrillVerdict> {
  const values = parseBackupArgs(input.argv);
  if (
    values.mode === "weekly-restore-drill" &&
    input.weeklyDrill?.features[databaseBackupsFlag] === true
  ) {
    return await weeklyRestoreDrill(input, input.weeklyDrill, values);
  }
  if (
    values.mode === "openbao-snapshot" &&
    input.openbaoSnapshot?.features[openbaoSnapshotsFlag] === true
  ) {
    const wiring = await import("./backup-openbao-wiring.js");
    return await wiring.runOpenBaoSnapshotFromFlags(input, values);
  }
  refuseUnbuiltMode(values.mode);
  if (values.databases !== undefined) {
    return await backupDatabases(input, values, values.databases);
  }
  if (values["password-dir"] !== undefined) {
    throw new Error(passwordDirWithoutDatabases);
  }
  if (values["credentials-dir"] !== undefined) {
    throw new Error(credentialsDirWithoutDatabases);
  }
  const job = {
    environment: requiredFlag(values.environment, "environment"),
    namespace: requiredFlag(values.namespace, "namespace"),
    cluster: requiredFlag(values.cluster, "cluster"),
    database: requiredFlag(values.database, "database"),
  };
  const config = backupConfigFromEnv(input.env);
  const { runner } = input;
  return await runBackup(
    {
      dump: (database) => dumpDatabase(runner, database),
      encrypt: (recipients, plaintext) =>
        encryptDump(runner, recipients, plaintext),
      store: s3ObjectStore({
        target: config.target,
        credentials: config.credentials,
      }),
    },
    {
      ...job,
      kind: config.kind,
      canary: values.canary ?? false,
      recipients: values.recipient ?? [],
      drillRecipient: values["drill-recipient"],
      now: input.now,
    },
  );
}

export type BackupMainInput = Omit<BackupProgramInput, "weeklyDrill">;

async function loadWeeklyDrill(
  input: BackupMainInput,
  values: BackupArgs,
): Promise<WeeklyDrillDeps | undefined> {
  const { weeklyDrillDepsOf } = await import("./backup-drill-wiring.js");
  return await weeklyDrillDepsOf({
    environment: requiredFlag(values.environment, "environment"),
    env: input.env,
    runner: input.runner,
  });
}

export async function backupMain(
  input: BackupMainInput,
): Promise<BackupOutcome | BackupBatch | WeeklyRestoreDrillVerdict> {
  const values = parseBackupArgs(input.argv);
  const weeklyDrill =
    values.mode === "weekly-restore-drill"
      ? await loadWeeklyDrill(input, values)
      : undefined;
  const wiring = await import("./backup-openbao-wiring.js");
  const openbaoSnapshot = await wiring.openbaoSnapshotWiringOf(values);
  return await backupProgram({ ...input, weeklyDrill, openbaoSnapshot });
}

export function reportBackup(
  outcome: BackupOutcome | BackupBatch | WeeklyRestoreDrillVerdict,
  output: Pick<Console, "log" | "error">,
): number {
  if ("verdict" in outcome) {
    output.log(JSON.stringify(outcome));
    return outcome.verdict === "failed" ? 1 : 0;
  }
  if (!("backups" in outcome)) {
    output.log(JSON.stringify(outcome));
    return 0;
  }
  for (const backup of outcome.backups) {
    output.log(JSON.stringify(backup));
  }
  for (const failure of outcome.failures) {
    output.error(
      `error: ${failure.namespace}/${failure.cluster}: ${failure.error}`,
    );
  }
  return outcome.failures.length === 0 ? 0 : 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  backupMain({
    argv: process.argv.slice(2),
    env: process.env,
    runner: new ProcessRunner(),
    now: new Date(),
  })
    .then((outcome) => {
      process.exitCode = reportBackup(outcome, console);
    })
    .catch((error: unknown) => {
      console.error(
        `error: ${error instanceof Error ? error.message : String(error)}`,
      );
      process.exitCode = 1;
    });
}
