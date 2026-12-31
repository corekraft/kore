import { beforeEach, expect, test, vi } from "vitest";
import { canaryClaim, canaryDrillRecipient } from "../config/index.js";
import { backupProgram } from "./backup-main.js";
import { backupConfigFromEnv } from "./backup-config.js";
import { dumpSignerFromEnv } from "./backup-dump-signing.js";
import {
  freshnessRecorder,
  parseBatchDatabases,
  runBackup,
  runBackupBatch,
  type BackupBatch,
  type BatchDatabase,
} from "./backup-run.js";
import { s3ObjectStore } from "./backup-s3.js";
import { dumpDatabase, readPassword } from "./backup-tools.js";
import { fakeRunner } from "./cluster-support.js";

vi.mock("./backup-config.js");
vi.mock("./backup-dump-signing.js");
vi.mock("./backup-run.js");
vi.mock("./backup-s3.js");
vi.mock("./backup-tools.js");

const NOW = new Date("2026-11-23T04:05:06.000Z");
const RECIPIENTS = ["age1vps", "age1recovery"];
const TARGET = {
  endpoint: "https://s3.example.com",
  bucket: "backups",
  region: "eu-west-1",
  pathStyle: true,
};
const CREDENTIALS = { accessKeyId: "AK", secretAccessKey: "SK" };
const SIGNER = vi.fn();

const LEADS: BatchDatabase = {
  namespace: "leads--vps",
  cluster: "leads-db",
  postgresDatabase: "app",
  host: "leads-db-dump.leads--vps.svc",
  user: "app_backup",
};
const ORDERS: BatchDatabase = {
  namespace: "orders--vps",
  cluster: "orders-db",
  postgresDatabase: "app",
  host: "orders-db-dump.orders--vps.svc",
  user: "app_backup",
};
const LISTED = [ORDERS, LEADS];
const BATCH: BackupBatch = {
  backups: [
    {
      namespace: "orders--vps",
      cluster: "orders-db",
      object: "orders.sql.age",
      manifest: "orders.sql.age.manifest.json",
    },
  ],
  failures: [{ namespace: "leads--vps", cluster: "leads-db", error: "x" }],
};

const batchArgv = [
  "--environment",
  "vps",
  "--databases",
  JSON.stringify(LISTED),
  "--password-dir",
  "/run/kore/passwords",
  "--recipient",
  "age1vps",
  "--recipient",
  "age1recovery",
];

const argv = [
  "--environment",
  "vps",
  "--namespace",
  "golden-path",
  "--cluster",
  "pg-main",
  "--database",
  "app",
  "--recipient",
  "age1vps",
  "--recipient",
  "age1recovery",
];

function batch(
  args: readonly string[] = batchArgv,
  clock: () => Date = () => NOW,
): Promise<BackupBatch> {
  const { runner } = fakeRunner();
  return backupProgram({
    argv: args,
    env: {},
    runner,
    now: NOW,
    clock,
  }).then((outcome) => {
    if (!("backups" in outcome)) {
      throw new Error("the program reported one database, not a batch");
    }
    return outcome;
  });
}

function program(args: readonly string[] = argv) {
  const { runner } = fakeRunner();
  return backupProgram({ argv: args, env: {}, runner, now: NOW });
}

function backupOne() {
  const callback = vi.mocked(runBackupBatch).mock.calls[0]?.[1];
  if (callback === undefined) {
    throw new Error("the batch was not run");
  }
  return callback;
}

beforeEach(() => {
  vi.mocked(dumpSignerFromEnv).mockReturnValue(SIGNER);
  vi.mocked(backupConfigFromEnv).mockReturnValue({
    target: TARGET,
    credentials: CREDENTIALS,
    kind: "interim",
  });
  vi.mocked(s3ObjectStore).mockReturnValue({ put: vi.fn(), list: vi.fn() });
  vi.mocked(parseBatchDatabases).mockReturnValue([...LISTED]);
  vi.mocked(runBackupBatch).mockResolvedValue(BATCH);
  vi.mocked(readPassword).mockImplementation(
    async (_directory, cluster) => `password-of-${cluster}`,
  );
  vi.mocked(dumpDatabase).mockResolvedValue({
    plaintext: "DUMP",
    header: { postgresMajor: 17, dumpVersion: "18.1" },
  });
});

test("the --databases text is parsed as the list, and its entries are the batch the run backs up", async () => {
  await batch();
  expect(parseBatchDatabases).toHaveBeenCalledWith(JSON.stringify(LISTED));
  expect(runBackupBatch).toHaveBeenCalledWith(LISTED, expect.any(Function));
});

test("the program reports the batch that the batch run returns", async () => {
  await expect(batch()).resolves.toEqual(BATCH);
});

test("a database is backed up as its own job, under its namespace and cluster, with its PostgreSQL database name and the configured kind", async () => {
  await batch();
  await backupOne()(ORDERS);
  expect(runBackup).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      environment: "vps",
      namespace: "orders--vps",
      cluster: "orders-db",
      database: "app",
      kind: "interim",
      recipients: RECIPIENTS,
    }),
  );
});

test("a database's backup run records its freshness through the recorder the batch builds from its environment", async () => {
  const record = vi.fn(async () => {});
  vi.mocked(freshnessRecorder).mockReturnValue(record);
  await batch();
  await backupOne()(LEADS);

  expect(freshnessRecorder).toHaveBeenCalledWith({});
  expect(runBackup).toHaveBeenCalledWith(
    expect.objectContaining({ record }),
    expect.objectContaining({ cluster: "leads-db" }),
  );
});

test("each database's backup signs manifests with the signer from the batch environment", async () => {
  await batch();
  await backupOne()(ORDERS);
  expect(dumpSignerFromEnv).toHaveBeenCalledWith({});
  expect(runBackup).toHaveBeenCalledWith(
    expect.objectContaining({ sign: SIGNER }),
    expect.objectContaining({ cluster: "orders-db" }),
  );
});

test("a database's dump connects with its own host and user, and with the password read from the file named by its cluster", async () => {
  await batch();
  await backupOne()(LEADS);
  const [deps] = vi.mocked(runBackup).mock.calls[0] ?? [];
  await deps?.dump("app");
  expect(readPassword).toHaveBeenCalledWith("/run/kore/passwords", "leads-db");
  expect(dumpDatabase).toHaveBeenCalledWith(expect.anything(), "app", {
    host: "leads-db-dump.leads--vps.svc",
    user: "app_backup",
    password: "password-of-leads-db",
  });
});

test("a database whose password file cannot be read is not dumped, and its error is what the batch records for it", async () => {
  vi.mocked(readPassword).mockRejectedValue(
    new Error("password file for leads-db cannot be read"),
  );
  await batch();
  await expect(backupOne()(LEADS)).rejects.toThrow(
    "password file for leads-db cannot be read",
  );
  expect(runBackup).not.toHaveBeenCalled();
});

test("each database's job takes its own timestamp from the clock, when its turn comes", async () => {
  let tick = 0;
  await batch(batchArgv, () => new Date(Date.UTC(2026, 11, 7, 4, 0, tick++)));
  await backupOne()(LEADS);
  await backupOne()(ORDERS);
  expect(vi.mocked(runBackup).mock.calls.map(([, job]) => job.now)).toEqual([
    new Date("2026-12-07T04:00:00.000Z"),
    new Date("2026-12-07T04:00:01.000Z"),
  ]);
});

test("a list mixed with a single-database flag is refused before anything runs, naming the flags it cannot take", async () => {
  await expect(batch([...batchArgv, "--cluster", "pg-main"])).rejects.toThrow(
    "--databases cannot be mixed with --namespace, --cluster or --database",
  );
  expect(parseBatchDatabases).not.toHaveBeenCalled();
  expect(runBackupBatch).not.toHaveBeenCalled();
});

test("a list without its password directory is refused by name, since no database can be dumped without its password", async () => {
  await expect(
    batch(batchArgv.filter((_, index) => index !== 4 && index !== 5)),
  ).rejects.toThrow("--password-dir is required");
  expect(runBackupBatch).not.toHaveBeenCalled();
});

test("a list the parser refuses stops the run before any password is read or any database is dumped", async () => {
  vi.mocked(parseBatchDatabases).mockImplementation(() => {
    throw new Error("--databases must be a JSON list of databases");
  });
  await expect(batch()).rejects.toThrow(
    "--databases must be a JSON list of databases",
  );
  expect(readPassword).not.toHaveBeenCalled();
  expect(runBackupBatch).not.toHaveBeenCalled();
});

test("a bad target stops the batch before anything is dumped, and the config error is what is reported", async () => {
  vi.mocked(backupConfigFromEnv).mockImplementation(() => {
    throw new Error("KORE_BACKUP_KIND must be interim or off-host");
  });
  await expect(batch()).rejects.toThrow(
    "KORE_BACKUP_KIND must be interim or off-host",
  );
  expect(runBackupBatch).not.toHaveBeenCalled();
});

test("a password directory without a list is refused, since the single database reads no password file", async () => {
  await expect(
    program([...argv, "--password-dir", "/run/kore/passwords"]),
  ).rejects.toThrow("--password-dir is only used with --databases");
  expect(runBackup).not.toHaveBeenCalled();
});

test("the canary entry is backed up with the drill-only recipient after the real-data recipients, and a real-data entry is backed up without it", async () => {
  const CANARY: BatchDatabase = {
    namespace: canaryClaim.namespace,
    cluster: canaryClaim.name,
    postgresDatabase: "app",
    host: `${canaryClaim.name}-dump.${canaryClaim.namespace}.svc`,
    user: "app_backup",
    drillRecipient: canaryDrillRecipient,
  };
  vi.mocked(parseBatchDatabases).mockReturnValue([CANARY, ORDERS]);
  await batch();
  await backupOne()(CANARY);
  await backupOne()(ORDERS);

  const [canaryJob, ordersJob] = vi
    .mocked(runBackup)
    .mock.calls.map(([, job]) => job);
  expect(canaryJob).toMatchObject({
    cluster: canaryClaim.name,
    canary: true,
    drillRecipient: canaryDrillRecipient,
    recipients: RECIPIENTS,
  });
  expect(ordersJob).toMatchObject({
    cluster: "orders-db",
    canary: false,
    recipients: RECIPIENTS,
  });
  expect(ordersJob?.drillRecipient).toBeUndefined();
});

test("a list given with --canary or --drill-recipient is refused before anything runs, since each entry names its own drill-only recipient", async () => {
  const refusal =
    "--canary and --drill-recipient cannot be given with --databases: each entry in the list names its own drillRecipient";
  await expect(batch([...batchArgv, "--canary"])).rejects.toThrow(refusal);
  await expect(
    batch([...batchArgv, "--drill-recipient", canaryDrillRecipient]),
  ).rejects.toThrow(refusal);
  expect(parseBatchDatabases).not.toHaveBeenCalled();
  expect(runBackupBatch).not.toHaveBeenCalled();
});
