import { beforeEach, expect, test, vi } from "vitest";
import { backupProgram, reportBackup } from "./backup-main.js";
import { backupConfigFromEnv } from "./backup-config.js";
import { dumpSignerFromEnv } from "./backup-dump-signing.js";
import { runBackup } from "./backup-run.js";
import { s3ObjectStore } from "./backup-s3.js";
import { dumpDatabase, encryptDump } from "./backup-tools.js";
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
const OUTCOME = {
  object: "vps/golden-path/pg-main/app/x.sql.age",
  manifest: "vps/golden-path/pg-main/app/x.sql.age.manifest.json",
};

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

const withoutCluster = [
  "--environment",
  "vps",
  "--namespace",
  "golden-path",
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

beforeEach(() => {
  vi.mocked(dumpSignerFromEnv).mockReturnValue(SIGNER);
  vi.mocked(backupConfigFromEnv).mockReturnValue({
    target: TARGET,
    credentials: CREDENTIALS,
    kind: "interim",
  });
  vi.mocked(s3ObjectStore).mockReturnValue({ put: vi.fn(), list: vi.fn() });
  vi.mocked(runBackup).mockResolvedValue(OUTCOME);
});

test("a real-data backup runs with the job's names, the configured kind, and its two recipients", async () => {
  await expect(program()).resolves.toEqual(OUTCOME);
  expect(vi.mocked(runBackup).mock.calls[0]?.[1]).toEqual({
    environment: "vps",
    namespace: "golden-path",
    cluster: "pg-main",
    database: "app",
    kind: "interim",
    canary: false,
    recipients: RECIPIENTS,
    now: NOW,
  });
});

test("a canary backup is marked as one and carries the drill-only recipient", async () => {
  await program([...argv, "--canary", "--drill-recipient", "age1drill"]);
  expect(vi.mocked(runBackup).mock.calls[0]?.[1]).toMatchObject({
    canary: true,
    drillRecipient: "age1drill",
  });
});

test("the object store is the S3 target from the environment, with its write credential", async () => {
  await program();
  expect(s3ObjectStore).toHaveBeenCalledWith({
    target: TARGET,
    credentials: CREDENTIALS,
  });
});

test("the dump and the encryption are the pg_dump and age adapters over the runner", async () => {
  const header = { postgresMajor: 17, dumpVersion: "18.1" };
  vi.mocked(dumpDatabase).mockResolvedValue({ plaintext: "DUMP", header });
  vi.mocked(encryptDump).mockResolvedValue("CIPHER");
  await program();
  const deps = vi.mocked(runBackup).mock.calls[0]?.[0];
  await expect(deps?.dump("app")).resolves.toEqual({
    plaintext: "DUMP",
    header,
  });
  await expect(deps?.encrypt(RECIPIENTS, "DUMP")).resolves.toBe("CIPHER");
  expect(dumpDatabase).toHaveBeenCalledWith(expect.anything(), "app");
  expect(encryptDump).toHaveBeenCalledWith(
    expect.anything(),
    RECIPIENTS,
    "DUMP",
  );
});

test("the backup signs manifests with the signer from the job environment", async () => {
  await program();
  expect(dumpSignerFromEnv).toHaveBeenCalledWith({});
  expect(vi.mocked(runBackup).mock.calls[0]?.[0].sign).toBe(SIGNER);
});

test("a missing name is refused by its flag, and nothing is dumped", async () => {
  await expect(program(withoutCluster)).rejects.toThrow(
    "--cluster is required",
  );
  expect(runBackup).not.toHaveBeenCalled();
});

test("a bad target stops the run before anything is dumped, and the config error is what is reported", async () => {
  vi.mocked(backupConfigFromEnv).mockImplementation(() => {
    throw new Error("KORE_BACKUP_KIND must be interim or off-host");
  });
  await expect(program()).rejects.toThrow(
    "KORE_BACKUP_KIND must be interim or off-host",
  );
  expect(runBackup).not.toHaveBeenCalled();
});

test("an unknown flag is refused rather than ignored", async () => {
  await expect(program([...argv, "--purge"])).rejects.toThrow(/Unknown option/);
});

test("the openbao-snapshot mode with no openbao-snapshots value refuses before anything runs, and names the flag", async () => {
  await expect(
    program([...argv, "--mode", "openbao-snapshot"]),
  ).rejects.toThrow(
    "--openbao-snapshots is required: the chart hands the openbao-snapshots flag state to the job, so a run with no value refuses before anything is read",
  );
  expect(backupConfigFromEnv).not.toHaveBeenCalled();
  expect(runBackup).not.toHaveBeenCalled();
});

test("the weekly-restore-drill mode refuses before anything runs, naming database-backups and #1663", async () => {
  await expect(
    program([...argv, "--mode", "weekly-restore-drill"]),
  ).rejects.toThrow(
    "kore-backup --mode weekly-restore-drill is not built yet: it is gated by the flag database-backups and built by #1663, so it refuses until then",
  );
  expect(runBackup).not.toHaveBeenCalled();
});

test("an unknown mode is refused rather than run as a dump", async () => {
  await expect(program([...argv, "--mode", "dump"])).rejects.toThrow(
    '--mode must be backup, openbao-snapshot or weekly-restore-drill, not "dump"',
  );
  expect(runBackup).not.toHaveBeenCalled();
});

test("the backup mode is the default and runs the real-data backup", async () => {
  const defaulted = await program();
  const explicit = await program([...argv, "--mode", "backup"]);
  expect(defaulted).toEqual(OUTCOME);
  expect(explicit).toEqual(defaulted);
  expect(runBackup).toHaveBeenCalledTimes(2);
});

test("a backup that fails rejects the program with its cause, so no outcome is reported", async () => {
  vi.mocked(runBackup).mockRejectedValue(
    new Error(
      "storing vps/golden-path/pg-main/app/x.sql.age.manifest.json in backups failed with HTTP 500",
    ),
  );
  await expect(program()).rejects.toThrow(
    "storing vps/golden-path/pg-main/app/x.sql.age.manifest.json in backups failed with HTTP 500",
  );
});

test("a rerun whose object is already stored is refused by the program, and reports no outcome", async () => {
  vi.mocked(runBackup).mockRejectedValue(
    new Error(
      "vps/golden-path/pg-main/app/x.sql.age already exists in backups; a backup never overwrites an object, so this run is refused",
    ),
  );
  await expect(program()).rejects.toThrow(
    "a backup never overwrites an object, so this run is refused",
  );
  expect(runBackup).toHaveBeenCalledTimes(1);
});

function backedUpOutcome(key: string) {
  return { object: `${key}.sql.age`, manifest: `${key}.sql.age.manifest.json` };
}

test("a run whose databases all backed up reports one outcome line each and exits clean", () => {
  const log = vi.fn();
  const error = vi.fn();
  const code = reportBackup(
    {
      backups: [
        {
          namespace: "leads--vps",
          cluster: "leads-db",
          ...backedUpOutcome("leads"),
        },
        {
          namespace: "orders--vps",
          cluster: "orders-db",
          ...backedUpOutcome("orders"),
        },
      ],
      failures: [],
    },
    { log, error },
  );
  expect(code).toBe(0);
  expect(log.mock.calls.map(([line]) => JSON.parse(String(line)))).toEqual([
    expect.objectContaining({ namespace: "leads--vps", cluster: "leads-db" }),
    expect.objectContaining({ namespace: "orders--vps", cluster: "orders-db" }),
  ]);
  expect(error).not.toHaveBeenCalled();
});

test("a run with a failed database names its namespace and cluster with the error, still reports the others, and exits 1", () => {
  const log = vi.fn();
  const error = vi.fn();
  const code = reportBackup(
    {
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
          error: "pg_dump refused the connection",
        },
      ],
    },
    { log, error },
  );
  expect(code).toBe(1);
  expect(error).toHaveBeenCalledWith(
    "error: leads--vps/leads-db: pg_dump refused the connection",
  );
  expect(log).toHaveBeenCalledTimes(1);
});

test("a single-database outcome is reported as one JSON line and exits clean, as before", () => {
  const log = vi.fn();
  expect(reportBackup(OUTCOME, { log, error: vi.fn() })).toBe(0);
  expect(log).toHaveBeenCalledWith(JSON.stringify(OUTCOME));
});
