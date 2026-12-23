import { beforeEach, expect, test, vi } from "vitest";
import { buildBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { backupStamp, serviceBackupObject } from "./backup-layout.js";
import { backupRecipients } from "./backup-recipients.js";
import {
  parseBatchDatabases,
  runBackup,
  type BackupDeps,
  type BackupJob,
} from "./backup-run.js";

vi.mock("./backup-layout.js");
vi.mock("./backup-manifest.js");
vi.mock("./backup-recipients.js");

const NOW = new Date("2026-11-23T04:05:06.000Z");
const RECIPIENTS = ["age1vps", "age1recovery"];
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

function deps(): BackupDeps {
  return {
    dump: vi.fn(async () => {
      return { plaintext: "PLAIN", header: HEADER };
    }),
    encrypt: vi.fn(async () => {
      return "CIPHER";
    }),
    store: {
      put: vi.fn(async () => {}),
    },
  };
}

beforeEach(() => {
  vi.mocked(backupStamp).mockReturnValue("2026-11-23T04-05-06Z");
  vi.mocked(backupRecipients).mockReturnValue(RECIPIENTS);
  vi.mocked(buildBackupManifest).mockReturnValue(BUILT);
});

const LEADS = {
  namespace: "leads--vps",
  cluster: "leads-db",
  postgresDatabase: "app",
  host: "leads-db-dump.leads--vps.svc",
  user: "app_backup",
};

const listed = (entries: readonly unknown[]) => JSON.stringify(entries);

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
  const outcome = await runBackup(deps(), {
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
