import { beforeEach, expect, test, vi } from "vitest";
import { MANIFEST_SUFFIX } from "./export-manifest.js";
import { parseBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { decryptBackup } from "./backup-restore.js";
import type {
  DrillRecordOutcome,
  RestoreDrill,
} from "./backup-drill-record.js";
import {
  canaryRows,
  runWeeklyRestoreDrill,
  type WeeklyDrillDeps,
  type WeeklyDrillJob,
} from "./backup-drill.js";

vi.mock("./backup-manifest.js");
vi.mock("./backup-restore.js");

const DRILL_RECIPIENT = "age1drillonlyrecipient";
const REAL_RECIPIENTS = ["age1vpsrecipient", "age1recoveryrecipient"];
const PREFIX = "vps/kore-backup/canary-db/canary/";
const OLDER = `${PREFIX}2026-12-01T03-30-00Z.sql.age`;
const NEWEST = `${PREFIX}2026-12-08T03-30-00Z.sql.age`;

const JOB: WeeklyDrillJob = {
  environment: "vps",
  namespace: "kore-backup",
  cluster: "canary-db",
  database: "canary",
  drillRecipient: DRILL_RECIPIENT,
};

function manifestFor(
  recipients: readonly string[],
  database = "canary",
): BackupManifest {
  return {
    version: 1,
    environment: "vps",
    createdAt: "2026-12-08T03:30:00.000Z",
    recipient: recipients.join(","),
    contents: {
      kind: "cnpg-database",
      namespace: "kore-backup",
      cluster: "canary-db",
      database,
      format: "pg_dump-plain",
    },
    artifact: { file: "2026-12-08T03-30-00Z.sql.age", sha256: "0", bytes: 1 },
    target: { kind: "off-host" },
    recipients: [...recipients],
    dump: { tool: "pg_dump", version: "16.4", postgresMajor: 16 },
  };
}

function canaryObjects(key: string): Record<string, string> {
  return {
    [key]: `ciphertext of ${key}`,
    [`${key}${MANIFEST_SUFFIX}`]: JSON.stringify(
      manifestFor([...REAL_RECIPIENTS, DRILL_RECIPIENT]),
    ),
  };
}

function drillDeps(
  objects: Record<string, string>,
  overrides: Partial<WeeklyDrillDeps> = {},
) {
  const deps = {
    list: vi.fn(async (prefix: string) =>
      Object.keys(objects).filter((key) => key.startsWith(prefix)),
    ),
    get: vi.fn(async (key: string) => {
      const value = objects[key];
      if (value === undefined) {
        throw new Error(`no object ${key} in the target`);
      }
      return value;
    }),
    serverMajor: vi.fn(async () => 16),
    decrypt: vi.fn(async (armored: string) => `plaintext of ${armored}`),
    restore: vi.fn(async (_plaintext: string) => canaryRows),
    record: vi.fn(
      async (_drill: RestoreDrill): Promise<DrillRecordOutcome> => ({
        recorded: false,
        reason: "the drill record is not wired in this test",
      }),
    ),
    ...overrides,
  };
  return deps;
}

beforeEach(() => {
  vi.mocked(parseBackupManifest).mockReset();
  vi.mocked(parseBackupManifest).mockImplementation(
    (text: string) => JSON.parse(text) as BackupManifest,
  );
  vi.mocked(decryptBackup).mockReset();
  vi.mocked(decryptBackup).mockImplementation(
    async (_manifest, _serverMajor, ciphertext, decrypt) => decrypt(ciphertext),
  );
});

test("a canary backup whose rows match the fixed rows passes and records a passing weekly-canary drill", async () => {
  const deps = drillDeps(canaryObjects(NEWEST));

  const outcome = await runWeeklyRestoreDrill(JOB, deps);

  expect(outcome).toEqual({
    result: "passed",
    object: NEWEST,
    recorded: {
      recorded: false,
      reason: "the drill record is not wired in this test",
    },
  });
  expect(deps.record).toHaveBeenCalledWith({
    database: "canary",
    source: "weekly-canary",
    result: "passed",
  });
  expect(deps.restore).toHaveBeenCalledWith(
    `plaintext of ciphertext of ${NEWEST}`,
  );
});

test("the drill restores the newest canary backup by its UTC stamp when the older one is listed first", async () => {
  const deps = drillDeps({ ...canaryObjects(OLDER), ...canaryObjects(NEWEST) });

  const outcome = await runWeeklyRestoreDrill(JOB, deps);

  expect(outcome.result).toBe("passed");
  expect(deps.get).toHaveBeenCalledWith(NEWEST);
  expect(deps.get).not.toHaveBeenCalledWith(OLDER);
});

test("the drill restores the newest canary backup by its UTC stamp when the newer one is listed first", async () => {
  const deps = drillDeps({ ...canaryObjects(NEWEST), ...canaryObjects(OLDER) });

  const outcome = await runWeeklyRestoreDrill(JOB, deps);

  expect(outcome.result).toBe("passed");
  expect(deps.get).toHaveBeenCalledWith(NEWEST);
  expect(deps.get).not.toHaveBeenCalledWith(OLDER);
});

test("a real-data backup filed under the canary prefix is refused before anything is decrypted", async () => {
  const objects = {
    [NEWEST]: "ciphertext of a real-data backup",
    [`${NEWEST}${MANIFEST_SUFFIX}`]: JSON.stringify(
      manifestFor(REAL_RECIPIENTS),
    ),
  };
  const deps = drillDeps(objects);

  const outcome = await runWeeklyRestoreDrill(JOB, deps);

  expect(outcome).toMatchObject({ result: "failed" });
  expect(outcome.result === "failed" && outcome.reason).toMatch(
    /not a canary backup.*nothing was decrypted/,
  );
  expect(deps.get).not.toHaveBeenCalledWith(NEWEST);
  expect(deps.decrypt).not.toHaveBeenCalled();
  expect(deps.restore).not.toHaveBeenCalled();
  expect(deps.record).toHaveBeenCalledWith({
    database: "canary",
    source: "weekly-canary",
    result: "failed",
  });
});

test("a backup whose manifest names another database is refused before anything is decrypted", async () => {
  const objects = {
    [NEWEST]: "ciphertext of the app database",
    [`${NEWEST}${MANIFEST_SUFFIX}`]: JSON.stringify(
      manifestFor([...REAL_RECIPIENTS, DRILL_RECIPIENT], "app"),
    ),
  };
  const deps = drillDeps(objects);

  const outcome = await runWeeklyRestoreDrill(JOB, deps);

  expect(outcome.result).toBe("failed");
  expect(outcome.result === "failed" && outcome.reason).toMatch(
    /not of the canary database kore-backup\/canary-db\/canary.*names kore-backup\/canary-db\/app.*nothing was decrypted/,
  );
  expect(deps.decrypt).not.toHaveBeenCalled();
});

test("no canary backup under the prefix records a failed drill that names the prefix", async () => {
  const deps = drillDeps({});

  const outcome = await runWeeklyRestoreDrill(JOB, deps);

  expect(outcome.result).toBe("failed");
  expect(outcome.result === "failed" && outcome.reason).toMatch(
    /no canary backup under vps\/kore-backup\/canary-db\/canary\/.*nothing was decrypted/,
  );
  expect(deps.record).toHaveBeenCalledWith({
    database: "canary",
    source: "weekly-canary",
    result: "failed",
  });
});

test("a backup of another database in the same cluster is not taken as the canary backup, so the drill fails and records the failure", async () => {
  const deps = drillDeps({
    ...canaryObjects(
      "vps/kore-backup/canary-db/app/2026-12-08T03-30-00Z.sql.age",
    ),
  });

  const outcome = await runWeeklyRestoreDrill(JOB, deps);

  expect(outcome.result).toBe("failed");
  expect(outcome.result === "failed" && outcome.reason).toMatch(
    /no canary backup under vps\/kore-backup\/canary-db\/canary\//,
  );
  expect(deps.decrypt).not.toHaveBeenCalled();
  expect(deps.record).toHaveBeenCalledWith({
    database: "canary",
    source: "weekly-canary",
    result: "failed",
  });
});

test("restored rows that differ from the fixed rows record a failed drill and name the rows read", async () => {
  const deps = drillDeps(canaryObjects(NEWEST), {
    restore: vi.fn(async () => [canaryRows[0]!]),
  });

  const outcome = await runWeeklyRestoreDrill(JOB, deps);

  expect(outcome.result).toBe("failed");
  expect(outcome.result === "failed" && outcome.reason).toMatch(
    /differ from the fixed canary rows.*1 read, 3 expected/,
  );
  expect(deps.record).toHaveBeenCalledWith({
    database: "canary",
    source: "weekly-canary",
    result: "failed",
  });
});

test("a ciphertext that fails its manifest check is not restored, and the drill records a failure", async () => {
  vi.mocked(decryptBackup).mockRejectedValueOnce(
    new Error(
      "the stored object does not match its manifest (digest or size differs); nothing was decrypted",
    ),
  );
  const deps = drillDeps(canaryObjects(NEWEST));

  const outcome = await runWeeklyRestoreDrill(JOB, deps);

  expect(outcome.result === "failed" && outcome.reason).toMatch(
    /does not match its manifest/,
  );
  expect(deps.restore).not.toHaveBeenCalled();
  expect(deps.record).toHaveBeenCalledWith({
    database: "canary",
    source: "weekly-canary",
    result: "failed",
  });
});

test("a restore that throws records a failed drill with the error text", async () => {
  const deps = drillDeps(canaryObjects(NEWEST), {
    restore: vi.fn(async () => {
      throw new Error("psql stopped on the first statement");
    }),
  });

  const outcome = await runWeeklyRestoreDrill(JOB, deps);

  expect(outcome).toMatchObject({
    result: "failed",
    reason: "psql stopped on the first statement",
  });
  expect(deps.record).toHaveBeenCalledWith({
    database: "canary",
    source: "weekly-canary",
    result: "failed",
  });
});

test("the drill result is reported as the record writer returns it, so a refused record is visible", async () => {
  const refused: DrillRecordOutcome = {
    recorded: false,
    reason: "database-backups is off in vps",
  };
  const deps = drillDeps(canaryObjects(NEWEST), {
    record: vi.fn(async () => refused),
  });

  const outcome = await runWeeklyRestoreDrill(JOB, deps);

  expect(outcome).toMatchObject({ result: "passed", recorded: refused });
});
