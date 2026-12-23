import { beforeEach, expect, test, vi } from "vitest";
import { buildBackupManifest, type BackupManifest } from "./backup-manifest.js";
import {
  backupObject,
  backupStamp,
  serviceBackupObject,
} from "./backup-layout.js";
import { backupRecipients } from "./backup-recipients.js";
import {
  parseBatchDatabases,
  runBackup,
  runBackupBatch,
  type BackupDeps,
  type BackupJob,
} from "./backup-run.js";
import { ObjectExistsError } from "./backup-s3.js";

vi.mock("./backup-layout.js");
vi.mock("./backup-manifest.js");
vi.mock("./backup-recipients.js");

const NOW = new Date("2026-11-23T04:05:06.000Z");
const RECIPIENTS = ["age1vps", "age1recovery"];
const OBJECT = "vps/golden-path/pg-main/app/2026-11-23T04-05-06Z.sql.age";
const MANIFEST = `${OBJECT}.manifest.json`;
const HEADER = { postgresMajor: 17, dumpVersion: "18.1" };
const BUILT: BackupManifest = {
  version: 1,
  environment: "vps",
  createdAt: "2026-11-23T04:05:06.000Z",
  recipient: "age1vps,age1recovery",
  contents: {
    kind: "cnpg-database",
    namespace: "golden-path",
    cluster: "pg-main",
    database: "app",
    format: "pg_dump-plain",
  },
  artifact: {
    file: "2026-11-23T04-05-06Z.sql.age",
    sha256: "digest-of-the-ciphertext",
    bytes: 6,
  },
  target: { kind: "off-host" },
  recipients: RECIPIENTS,
  dump: { tool: "pg_dump", version: "18.1", postgresMajor: 17 },
};

const job: BackupJob = {
  environment: "vps",
  namespace: "golden-path",
  cluster: "pg-main",
  database: "app",
  kind: "off-host",
  canary: false,
  recipients: RECIPIENTS,
  now: NOW,
};

function deps(log: string[]): BackupDeps {
  return {
    dump: vi.fn(async (database: string) => {
      log.push(`dump:${database}`);
      return { plaintext: "PLAIN", header: HEADER };
    }),
    encrypt: vi.fn(async () => {
      log.push("encrypt");
      return "CIPHER";
    }),
    store: {
      put: vi.fn(async (key: string) => {
        log.push(`put:${key}`);
      }),
    },
  };
}

beforeEach(() => {
  vi.mocked(backupStamp).mockReturnValue("2026-11-23T04-05-06Z");
  vi.mocked(backupObject).mockReturnValue({
    object: OBJECT,
    file: "2026-11-23T04-05-06Z.sql.age",
    manifest: MANIFEST,
  });
  vi.mocked(backupRecipients).mockReturnValue(RECIPIENTS);
  vi.mocked(buildBackupManifest).mockReturnValue(BUILT);
});

test("a backup dumps, encrypts, stores the object, and only then stores its manifest beside it", async () => {
  const log: string[] = [];
  const outcome = await runBackup(deps(log), job);
  expect(log).toEqual([
    "dump:app",
    "encrypt",
    `put:${OBJECT}`,
    `put:${MANIFEST}`,
  ]);
  expect(outcome).toEqual({ object: OBJECT, manifest: MANIFEST });
});

test("only the ciphertext is ever stored, and the manifest is built from the stored bytes and the dump header", async () => {
  const collaborators = deps([]);
  await runBackup(collaborators, job);
  expect(collaborators.store.put).toHaveBeenNthCalledWith(
    1,
    OBJECT,
    Buffer.from("CIPHER"),
    "application/octet-stream",
  );
  expect(collaborators.store.put).toHaveBeenNthCalledWith(
    2,
    MANIFEST,
    Buffer.from(`${JSON.stringify(BUILT, null, 2)}\n`),
    "application/json",
  );
  expect(buildBackupManifest).toHaveBeenCalledWith(
    expect.objectContaining({
      environment: "vps",
      createdAt: "2026-11-23T04:05:06.000Z",
      file: "2026-11-23T04-05-06Z.sql.age",
      ciphertext: "CIPHER",
      kind: "off-host",
      recipients: RECIPIENTS,
      header: HEADER,
    }),
  );
});

test("the recipients and the object name are checked before any dump, so a bad config touches nothing", async () => {
  vi.mocked(backupRecipients).mockImplementation(() => {
    throw new Error("a backup lists exactly two recipients");
  });
  const log: string[] = [];
  await expect(runBackup(deps(log), job)).rejects.toThrow(
    "a backup lists exactly two recipients",
  );
  expect(log).toEqual([]);
});

test("a failed dump fails the run, and nothing is encrypted or stored", async () => {
  const log: string[] = [];
  const collaborators = deps(log);
  vi.mocked(collaborators.dump).mockRejectedValue(
    new Error("pg_dump exited 1"),
  );
  await expect(runBackup(collaborators, job)).rejects.toThrow(
    "pg_dump exited 1",
  );
  expect(log).toEqual([]);
});

test("a failed encryption fails the run, and no plaintext or ciphertext is stored", async () => {
  const log: string[] = [];
  const collaborators = deps(log);
  vi.mocked(collaborators.encrypt).mockRejectedValue(new Error("age failed"));
  await expect(runBackup(collaborators, job)).rejects.toThrow("age failed");
  expect(log).toEqual(["dump:app"]);
});

test("an object that already exists is refused: the run fails and its manifest is never written", async () => {
  const log: string[] = [];
  const collaborators = deps(log);
  vi.mocked(collaborators.store.put).mockImplementation(async (key) => {
    log.push(`put:${key}`);
    throw new ObjectExistsError(key, "backups");
  });
  await expect(runBackup(collaborators, job)).rejects.toBeInstanceOf(
    ObjectExistsError,
  );
  expect(log).toEqual(["dump:app", "encrypt", `put:${OBJECT}`]);
});

test("a failed manifest write fails the run, so no success is reported for an object with no manifest", async () => {
  const log: string[] = [];
  const collaborators = deps(log);
  vi.mocked(collaborators.store.put).mockImplementation(async (key) => {
    log.push(`put:${key}`);
    if (key === MANIFEST) {
      throw new Error("manifest write refused");
    }
  });
  await expect(runBackup(collaborators, job)).rejects.toThrow(
    "manifest write refused",
  );
});

test("a stored backup records its freshness last, with its manifest and the bytes it sent", async () => {
  const log: string[] = [];
  const record = vi.fn(async () => {
    log.push("record");
  });
  await runBackup({ ...deps(log), record }, job);
  expect(log).toEqual([
    "dump:app",
    "encrypt",
    `put:${OBJECT}`,
    `put:${MANIFEST}`,
    "record",
  ]);
  expect(record).toHaveBeenCalledWith(BUILT, Buffer.from("CIPHER"));
});

test("a refused freshness record fails the run, so the database is reported as not backed up", async () => {
  const collaborators = {
    ...deps([]),
    record: vi.fn(async () => {
      throw new Error("freshness write refused");
    }),
  };
  await expect(runBackup(collaborators, job)).rejects.toThrow(
    "freshness write refused",
  );
});

const LEADS = {
  namespace: "leads--vps",
  cluster: "leads-db",
  postgresDatabase: "app",
  host: "leads-db-dump.leads--vps.svc",
  user: "app_backup",
};
const ORDERS = {
  namespace: "orders--vps",
  cluster: "orders-db",
  postgresDatabase: "app",
  host: "orders-db-dump.orders--vps.svc",
  user: "app_backup",
};

const listed = (entries: readonly unknown[]) => JSON.stringify(entries);

test("the databases list parses into its entries in the order it lists them", () => {
  expect(parseBatchDatabases(listed([ORDERS, LEADS]))).toEqual([ORDERS, LEADS]);
});

test("a list that is not JSON is refused by name before any database is dumped", () => {
  expect(() => parseBatchDatabases("[{namespace:")).toThrow(
    "--databases must be a JSON list of databases",
  );
});

test("a list that is not an array, or names no database, is refused by name", () => {
  expect(() => parseBatchDatabases('{"namespace":"leads--vps"}')).toThrow(
    "--databases must be a JSON list of databases",
  );
  expect(() => parseBatchDatabases("[]")).toThrow(
    "--databases must list at least one database",
  );
});

test("an entry without its namespace, cluster, PostgreSQL database, host or user is refused by its index and field", () => {
  expect(() =>
    parseBatchDatabases(listed([LEADS, { ...ORDERS, host: "" }])),
  ).toThrow("--databases entry 1 needs a non-empty host");
  expect(() =>
    parseBatchDatabases(listed([{ ...LEADS, namespace: undefined }])),
  ).toThrow("--databases entry 0 needs a non-empty namespace");
  expect(() => parseBatchDatabases(listed([null]))).toThrow(
    "--databases entry 0 needs a non-empty namespace",
  );
});

test("a namespace and cluster listed twice is refused by name, since each database is dumped once per run", () => {
  expect(() => parseBatchDatabases(listed([LEADS, LEADS]))).toThrow(
    "--databases lists leads--vps/leads-db twice",
  );
});

test("the batch runs its databases one at a time, sorted by namespace then cluster, each after the one before it has finished", async () => {
  const log: string[] = [];
  const batch = await runBackupBatch([ORDERS, LEADS], async (database) => {
    log.push(`start:${database.namespace}/${database.cluster}`);
    await Promise.resolve();
    log.push(`end:${database.namespace}/${database.cluster}`);
    return {
      object: `o/${database.cluster}`,
      manifest: `m/${database.cluster}`,
    };
  });
  expect(log).toEqual([
    "start:leads--vps/leads-db",
    "end:leads--vps/leads-db",
    "start:orders--vps/orders-db",
    "end:orders--vps/orders-db",
  ]);
  expect(batch.backups.map((b) => `${b.namespace}/${b.cluster}`)).toEqual([
    "leads--vps/leads-db",
    "orders--vps/orders-db",
  ]);
  expect(batch.failures).toEqual([]);
});

test("a database that fails is recorded by its namespace, cluster and error, and the run goes on to the rest", async () => {
  const batch = await runBackupBatch([LEADS, ORDERS], async (database) => {
    if (database.cluster === "leads-db") {
      throw new Error("pg_dump refused the connection");
    }
    return { object: "o", manifest: "m" };
  });
  expect(batch.failures).toEqual([
    {
      namespace: "leads--vps",
      cluster: "leads-db",
      error: "pg_dump refused the connection",
    },
  ]);
  expect(batch.backups).toEqual([
    {
      namespace: "orders--vps",
      cluster: "orders-db",
      object: "o",
      manifest: "m",
    },
  ]);
});

const SERVICE_PATH = {
  organization: "corekraft",
  suborganization: "platform",
  service: "flagger",
};

test("a database with a service path is stored under that path, with its cluster as the database name", async () => {
  vi.mocked(serviceBackupObject).mockReturnValue({
    object: "service-key",
    file: "2026-11-23T04-05-06Z.sql.age",
    manifest: "service-key.manifest.json",
  });
  const outcome = await runBackup(deps([]), {
    ...job,
    servicePath: SERVICE_PATH,
  });
  expect(serviceBackupObject).toHaveBeenCalledWith(
    { ...SERVICE_PATH, environment: "vps", database: "pg-main" },
    "2026-11-23T04-05-06Z",
  );
  expect(outcome).toEqual({
    object: "service-key",
    manifest: "service-key.manifest.json",
  });
});

test("an entry may name its service path, and the list keeps it", () => {
  const entry = { ...LEADS, servicePath: SERVICE_PATH };
  expect(parseBatchDatabases(listed([entry]))).toEqual([entry]);
});

test("a service path that misses a part is refused by its index and part, so no backup lands in the wrong place", () => {
  for (const servicePath of [
    { ...SERVICE_PATH, service: "" },
    { organization: "corekraft", suborganization: "platform" },
  ]) {
    expect(() =>
      parseBatchDatabases(listed([{ ...LEADS, servicePath }])),
    ).toThrow("--databases entry 0 has a servicePath with no service");
  }
  expect(() =>
    parseBatchDatabases(listed([{ ...LEADS, servicePath: "flagger" }])),
  ).toThrow("--databases entry 0 has a servicePath with no organization");
});
