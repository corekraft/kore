import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { backupProgram } from "./backup-main.js";
import { freshnessRecorder, type BackupBatch } from "./backup-run.js";
import { s3ObjectStore, type S3Target } from "./backup-s3.js";
import { dumpDatabase, encryptDump, readPassword } from "./backup-tools.js";
import { fakeRunner } from "./cluster-support.js";

vi.mock("./backup-s3.js");
vi.mock("./backup-tools.js");
vi.mock("./backup-run.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./backup-run.js")>()),
  freshnessRecorder: vi.fn(),
}));

const LEADS = {
  namespace: "leads--nonprod",
  cluster: "leads-db",
  postgresDatabase: "app",
  host: "leads-db-dump.leads--nonprod.svc",
  user: "app_backup",
};
const FLAGGER = {
  namespace: "flag-service--nonprod",
  cluster: "flag-service-db",
  postgresDatabase: "app",
  host: "flag-service-db-dump.flag-service--nonprod.svc",
  user: "app_backup",
  bucket: "kore-flagger-backups",
  credentialSecret: "flagger-backup-write",
  servicePath: {
    organization: "corekraft",
    suborganization: "platform",
    service: "flagger",
  },
};
const NOW = new Date("2026-12-23T04:05:06.000Z");
const FLAGGER_OBJECT =
  "corekraft/platform/svc/flagger/environment=nonprod/database=flag-service-db/date=2026-12-23/2026-12-23T04-05-06Z.sql.age";
const LEADS_OBJECT =
  "nonprod/leads--nonprod/leads-db/app/2026-12-23T04-05-06Z.sql.age";

let directory: string;
let writes: { bucket: string; accessKeyId: string; key: string }[];

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "backup-main-target-"));
  writes = [];
  vi.mocked(freshnessRecorder).mockReturnValue(async () => {});
  vi.mocked(readPassword).mockResolvedValue("password");
  vi.mocked(encryptDump).mockResolvedValue("CIPHER");
  vi.mocked(dumpDatabase).mockResolvedValue({
    plaintext: "DUMP",
    header: { postgresMajor: 17, dumpVersion: "18.1" },
  });
  vi.mocked(s3ObjectStore).mockImplementation(
    (options: { target: S3Target; credentials: { accessKeyId: string } }) => ({
      put: async (key) => {
        writes.push({
          bucket: options.target.bucket,
          accessKeyId: options.credentials.accessKeyId,
          key,
        });
      },
      list: async () => [],
    }),
  );
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

async function run(extra: readonly string[]): Promise<BackupBatch> {
  const outcome = await backupProgram({
    argv: [
      "--environment",
      "nonprod",
      "--recipient",
      "age12mqechtl4xrs0mtl9ase7ayup36t8ad7f3ut85v7hgcnwm9f0p6sgg8hrx",
      "--recipient",
      "age1q8yhuawfmjlqmtjq5mq3lulz3fru6u75323f0gdxfj4u4s80t95q9elfcf",
      "--databases",
      JSON.stringify([LEADS, FLAGGER]),
      "--password-dir",
      "/passwords",
      ...extra,
    ],
    env: {
      KORE_BACKUP_ENDPOINT: "https://s3.example.com",
      KORE_BACKUP_BUCKET: "kore-backups",
      KORE_BACKUP_REGION: "auto",
      KORE_BACKUP_PATH_STYLE: "true",
      KORE_BACKUP_KIND: "off-host",
      AWS_ACCESS_KEY_ID: "shared-id",
      AWS_SECRET_ACCESS_KEY: "shared-secret",
    },
    runner: fakeRunner().runner,
    now: NOW,
    clock: () => NOW,
  });
  if (!("backups" in outcome)) {
    throw new Error("the program reported one database, not a batch");
  }
  return outcome;
}

const written = (object: string, bucket: string, accessKeyId: string) => [
  { bucket, accessKeyId, key: object },
  { bucket, accessKeyId, key: `${object}.manifest.json` },
];

test("the database with its own target goes to its bucket with its key and path, and the other database stays in the shared bucket", async () => {
  await mkdir(join(directory, "flag-service-db"));
  await writeFile(join(directory, "flag-service-db/AWS_ACCESS_KEY_ID"), "own");
  await writeFile(
    join(directory, "flag-service-db/AWS_SECRET_ACCESS_KEY"),
    "own-secret",
  );
  const batch = await run(["--credentials-dir", directory]);
  expect(batch.failures).toEqual([]);
  expect(writes).toEqual([
    ...written(FLAGGER_OBJECT, "kore-flagger-backups", "own"),
    ...written(LEADS_OBJECT, "kore-backups", "shared-id"),
  ]);
});

test("a missing own credential fails only that database, by name, and nothing of it reaches the shared bucket", async () => {
  const batch = await run(["--credentials-dir", directory]);
  expect(batch.failures).toEqual([
    {
      namespace: "flag-service--nonprod",
      cluster: "flag-service-db",
      error: expect.stringContaining("flagger-backup-write"),
    },
  ]);
  expect(batch.backups.map(({ cluster }) => cluster)).toEqual(["leads-db"]);
  expect(writes).toEqual(written(LEADS_OBJECT, "kore-backups", "shared-id"));
  expect(dumpDatabase).toHaveBeenCalledTimes(1);
});

test("a credentials directory without a list is refused, since a single database uses the shared target", async () => {
  await expect(
    backupProgram({
      argv: ["--environment", "nonprod", "--credentials-dir", directory],
      env: {},
      runner: fakeRunner().runner,
      now: NOW,
    }),
  ).rejects.toThrow("--credentials-dir is only used with --databases");
});
