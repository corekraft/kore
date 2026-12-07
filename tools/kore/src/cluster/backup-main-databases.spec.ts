import { beforeEach, expect, test, vi } from "vitest";
import { backupProgram } from "./backup-main.js";
import { backupConfigFromEnv } from "./backup-config.js";
import { runBackup, type BackupBatch } from "./backup-run.js";
import { s3ObjectStore } from "./backup-s3.js";
import { dumpDatabase, readPassword } from "./backup-tools.js";
import { fakeRunner } from "./cluster-support.js";

vi.mock("./backup-config.js");
vi.mock("./backup-run.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./backup-run.js")>();
  return { ...actual, runBackup: vi.fn() };
});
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

beforeEach(() => {
  vi.mocked(backupConfigFromEnv).mockReturnValue({
    target: TARGET,
    credentials: CREDENTIALS,
    kind: "interim",
  });
  vi.mocked(s3ObjectStore).mockReturnValue({ put: vi.fn() });
});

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

function program(args: readonly string[] = argv) {
  const { runner } = fakeRunner();
  return backupProgram({ argv: args, env: {}, runner, now: NOW });
}

const LEADS = {
  service: "leads",
  database: "leads-db",
  namespace: "leads--vps",
  cluster: "leads-db",
  postgresDatabase: "app",
  host: "leads-db-dump.leads--vps.svc",
  user: "app_backup",
  passwordSecret: "leads-db-backup",
};
const ORDERS = {
  service: "orders",
  database: "orders-db",
  namespace: "orders--vps",
  cluster: "orders-db",
  postgresDatabase: "app",
  host: "orders-db-dump.orders--vps.svc",
  user: "app_backup",
  passwordSecret: "orders-db-backup",
};

const batchArgv = [
  "--environment",
  "vps",
  "--databases",
  JSON.stringify([ORDERS, LEADS]),
  "--password-dir",
  "/run/kore/passwords",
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
  }) as Promise<BackupBatch>;
}

function backedUpOutcome(key: string) {
  return { object: `${key}.sql.age`, manifest: `${key}.sql.age.manifest.json` };
}

beforeEach(() => {
  vi.mocked(readPassword).mockImplementation(
    async (_directory, cluster) => `password-of-${cluster}`,
  );
  vi.mocked(dumpDatabase).mockResolvedValue({
    plaintext: "DUMP",
    header: { postgresMajor: 17, dumpVersion: "18.1" },
  });
});

test("a list of databases backs each one up alone, in namespace then cluster order, under its own namespace and cluster and its PostgreSQL database name", async () => {
  vi.mocked(runBackup).mockImplementation(async (_deps, job) =>
    backedUpOutcome(`${job.namespace}/${job.cluster}`),
  );
  await batch();
  expect(vi.mocked(runBackup).mock.calls.map(([, job]) => job)).toEqual([
    expect.objectContaining({
      environment: "vps",
      namespace: "leads--vps",
      cluster: "leads-db",
      database: "app",
      kind: "interim",
      recipients: RECIPIENTS,
    }),
    expect.objectContaining({
      environment: "vps",
      namespace: "orders--vps",
      cluster: "orders-db",
      database: "app",
      kind: "interim",
      recipients: RECIPIENTS,
    }),
  ]);
});

test("each database is dumped with its own host and user, and with the password read from the file named by its cluster", async () => {
  vi.mocked(runBackup).mockResolvedValue(backedUpOutcome("x"));
  await batch();
  const [leadsDeps] = vi.mocked(runBackup).mock.calls[0] ?? [];
  await leadsDeps?.dump("app");
  expect(readPassword).toHaveBeenCalledWith("/run/kore/passwords", "leads-db");
  expect(dumpDatabase).toHaveBeenCalledWith(expect.anything(), "app", {
    host: "leads-db-dump.leads--vps.svc",
    user: "app_backup",
    password: "password-of-leads-db",
  });
});

test("each database in the list takes its own timestamp from the clock, when its turn comes", async () => {
  vi.mocked(runBackup).mockResolvedValue(backedUpOutcome("x"));
  let tick = 0;
  await batch(batchArgv, () => new Date(Date.UTC(2026, 11, 7, 4, 0, tick++)));
  expect(vi.mocked(runBackup).mock.calls.map(([, job]) => job.now)).toEqual([
    new Date("2026-12-07T04:00:00.000Z"),
    new Date("2026-12-07T04:00:01.000Z"),
  ]);
});

test("a database whose password file cannot be read fails by its namespace and cluster, and the others are still backed up", async () => {
  vi.mocked(readPassword).mockImplementation(async (_directory, cluster) => {
    if (cluster === "leads-db") {
      throw new Error("password file for leads-db cannot be read");
    }
    return `password-of-${cluster}`;
  });
  vi.mocked(runBackup).mockResolvedValue(backedUpOutcome("orders"));
  const result = await batch();
  expect(result).toEqual({
    backups: [
      {
        namespace: "orders--vps",
        cluster: "orders-db",
        ...backedUpOutcome("orders"),
      },
    ],
    failures: [
      {
        namespace: "leads--vps",
        cluster: "leads-db",
        error: "password file for leads-db cannot be read",
      },
    ],
  });
  expect(runBackup).toHaveBeenCalledTimes(1);
});

test("a database whose backup is refused fails by its namespace and cluster, and the run goes on to the rest", async () => {
  vi.mocked(runBackup).mockImplementation(async (_deps, job) => {
    if (job.cluster === "leads-db") {
      throw new Error("storing the object in backups failed with HTTP 500");
    }
    return backedUpOutcome("orders");
  });
  const result = await batch();
  expect(result.failures).toEqual([
    {
      namespace: "leads--vps",
      cluster: "leads-db",
      error: "storing the object in backups failed with HTTP 500",
    },
  ]);
  expect(result.backups.map((b) => b.cluster)).toEqual(["orders-db"]);
});

test("a list mixed with a single-database flag is refused before anything runs, naming the flags it cannot take", async () => {
  await expect(batch([...batchArgv, "--cluster", "pg-main"])).rejects.toThrow(
    "--databases cannot be mixed with --namespace, --cluster or --database",
  );
  expect(readPassword).not.toHaveBeenCalled();
  expect(runBackup).not.toHaveBeenCalled();
});

test("a list without its password directory is refused by name, since no database can be dumped without its password", async () => {
  await expect(
    batch(batchArgv.filter((_, index) => index !== 4 && index !== 5)),
  ).rejects.toThrow("--password-dir is required");
  expect(runBackup).not.toHaveBeenCalled();
});

test("a list that is not JSON is refused before any password is read or any database is dumped", async () => {
  await expect(
    batch([
      "--environment",
      "vps",
      "--databases",
      "[{",
      "--password-dir",
      "/run/kore/passwords",
      "--recipient",
      "age1vps",
      "--recipient",
      "age1recovery",
    ]),
  ).rejects.toThrow("--databases must be a JSON list of databases");
  expect(readPassword).not.toHaveBeenCalled();
  expect(runBackup).not.toHaveBeenCalled();
});

test("a password directory without a list is refused, since the single database reads no password file", async () => {
  await expect(
    program([...argv, "--password-dir", "/run/kore/passwords"]),
  ).rejects.toThrow("--password-dir is only used with --databases");
  expect(runBackup).not.toHaveBeenCalled();
});
