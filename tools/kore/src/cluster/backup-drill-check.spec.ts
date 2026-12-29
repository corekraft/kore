import { createHash } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";
import { MANIFEST_SUFFIX } from "./export-manifest.js";
import { parseBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { decryptBackup, DecryptRefusedError } from "./backup-restore.js";
import { keys, signatureFor } from "./backup-restore.fixtures.js";
import {
  canaryRows,
  expectedAudit,
  checkNewestCanary,
  DrillCheckError,
  RestoreFailedError,
  type CanaryCheckDeps,
  type WeeklyDrillJob,
} from "./backup-drill-check.js";

vi.mock("./backup-manifest.js");
vi.mock("./export-manifest.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./export-manifest.js")>()),
}));
vi.mock("./backup-restore.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./backup-restore.js")>()),
  decryptBackup: vi.fn(),
}));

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

function checkDeps(
  objects: Record<string, string>,
  overrides: Partial<CanaryCheckDeps> = {},
) {
  return {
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
    restore: vi.fn(async () => ({ rows: canaryRows, audit: expectedAudit })),
    ...overrides,
  };
}

async function refusalOf(check: Promise<unknown>): Promise<Error> {
  try {
    await check;
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }
    throw error;
  }
  throw new Error("the canary check resolved, but a refusal was expected");
}

beforeEach(() => {
  vi.mocked(parseBackupManifest).mockReset();
  vi.mocked(parseBackupManifest).mockImplementation(
    (text: string): BackupManifest => JSON.parse(text),
  );
  vi.mocked(decryptBackup).mockReset();
  vi.mocked(decryptBackup).mockImplementation(
    async (_signed, _request, _serverMajor, ciphertext, decrypt) =>
      decrypt(ciphertext),
  );
});

test("refuses a canary dump from another PostgreSQL major than the local server, before any decryption or restore", async () => {
  const ciphertext = `ciphertext of ${NEWEST}`;
  const manifest = {
    ...manifestFor([...REAL_RECIPIENTS, DRILL_RECIPIENT]),
    artifact: {
      file: "2026-12-08T03-30-00Z.sql.age",
      sha256: createHash("sha256").update(ciphertext).digest("hex"),
      bytes: Buffer.byteLength(ciphertext),
    },
  };
  const manifestText = JSON.stringify(manifest);
  const deps = checkDeps(
    {
      [NEWEST]: ciphertext,
      [`${NEWEST}${MANIFEST_SUFFIX}`]: manifestText,
      [`${NEWEST}${MANIFEST_SUFFIX}.sig`]: signatureFor(manifestText),
    },
    { serverMajor: vi.fn(async () => 17), signingKeys: keys },
  );
  const actual = await vi.importActual<typeof import("./backup-restore.js")>(
    "./backup-restore.js",
  );
  vi.mocked(decryptBackup).mockImplementation(actual.decryptBackup);

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect(refusal.message).toContain("PostgreSQL 16");
  expect(refusal.message).toContain("this server is 17");
  expect(deps.decrypt).not.toHaveBeenCalled();
  expect(deps.restore).not.toHaveBeenCalled();
});

test("a canary backup whose rows match the fixed rows returns its key and restores the decrypted plaintext", async () => {
  const deps = checkDeps(canaryObjects(NEWEST));

  await expect(checkNewestCanary(JOB, deps)).resolves.toBe(NEWEST);

  expect(deps.restore).toHaveBeenCalledWith(
    `plaintext of ciphertext of ${NEWEST}`,
  );
});

test("the check restores the newest canary backup by its UTC stamp when the older one is listed first", async () => {
  const deps = checkDeps({ ...canaryObjects(OLDER), ...canaryObjects(NEWEST) });

  await expect(checkNewestCanary(JOB, deps)).resolves.toBe(NEWEST);

  expect(deps.get).toHaveBeenCalledWith(NEWEST);
  expect(deps.get).not.toHaveBeenCalledWith(OLDER);
});

test("the check restores the newest canary backup by its UTC stamp when the newer one is listed first", async () => {
  const deps = checkDeps({ ...canaryObjects(NEWEST), ...canaryObjects(OLDER) });

  await expect(checkNewestCanary(JOB, deps)).resolves.toBe(NEWEST);

  expect(deps.get).toHaveBeenCalledWith(NEWEST);
  expect(deps.get).not.toHaveBeenCalledWith(OLDER);
});

test("no canary backup under the prefix is refused as a drill failure that names the prefix, before anything is decrypted", async () => {
  const deps = checkDeps({});

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect(refusal.message).toMatch(
    /no canary backup under vps\/kore-backup\/canary-db\/canary\/.*nothing was decrypted/,
  );
  expect(deps.decrypt).not.toHaveBeenCalled();
});

test("a backup of another database in the same cluster is not taken as the canary backup, so the check refuses it as a drill failure", async () => {
  const deps = checkDeps(
    canaryObjects("vps/kore-backup/canary-db/app/2026-12-08T03-30-00Z.sql.age"),
  );

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect(refusal.message).toMatch(
    /no canary backup under vps\/kore-backup\/canary-db\/canary\//,
  );
  expect(deps.decrypt).not.toHaveBeenCalled();
});

test("a real-data backup filed under the canary prefix is refused as a drill failure before anything is decrypted", async () => {
  const deps = checkDeps({
    [NEWEST]: "ciphertext of a real-data backup",
    [`${NEWEST}${MANIFEST_SUFFIX}`]: JSON.stringify(
      manifestFor(REAL_RECIPIENTS),
    ),
  });

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect(refusal.message).toMatch(/not a canary backup.*nothing was decrypted/);
  expect(deps.get).not.toHaveBeenCalledWith(NEWEST);
  expect(deps.decrypt).not.toHaveBeenCalled();
  expect(deps.restore).not.toHaveBeenCalled();
});

test("a backup whose manifest names another database is refused as a drill failure before anything is decrypted", async () => {
  const deps = checkDeps({
    [NEWEST]: "ciphertext of the app database",
    [`${NEWEST}${MANIFEST_SUFFIX}`]: JSON.stringify(
      manifestFor([...REAL_RECIPIENTS, DRILL_RECIPIENT], "app"),
    ),
  });

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect(refusal.message).toMatch(
    /not of the canary database kore-backup\/canary-db\/canary.*names kore-backup\/canary-db\/app.*nothing was decrypted/,
  );
  expect(deps.decrypt).not.toHaveBeenCalled();
});

test("a manifest that cannot be parsed rejects with the original parse error, not as a drill failure, and nothing is decrypted", async () => {
  const parseError = new Error("manifest is not valid JSON");
  vi.mocked(parseBackupManifest).mockImplementationOnce(() => {
    throw parseError;
  });
  const deps = checkDeps(canaryObjects(NEWEST));

  const failure = await refusalOf(checkNewestCanary(JOB, deps));

  expect(failure).toBe(parseError);
  expect(failure).not.toBeInstanceOf(DrillCheckError);
  expect(deps.decrypt).not.toHaveBeenCalled();
});

test("a ciphertext that fails its manifest check is not restored and is refused as a drill failure that keeps the cause", async () => {
  const refused = new DecryptRefusedError(
    "the stored object does not match its manifest (digest or size differs); nothing was decrypted",
  );
  vi.mocked(decryptBackup).mockRejectedValueOnce(refused);
  const deps = checkDeps(canaryObjects(NEWEST));

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect(refusal.message).toMatch(/does not match its manifest/);
  expect(refusal.cause).toBe(refused);
  expect(deps.restore).not.toHaveBeenCalled();
});

test("a plain error from the decrypt step rejects with the original error, not as a drill failure", async () => {
  const decryptError = new Error("the age binary is missing");
  const deps = checkDeps(canaryObjects(NEWEST), {
    decrypt: vi.fn(async () => {
      throw decryptError;
    }),
  });

  const failure = await refusalOf(checkNewestCanary(JOB, deps));

  expect(failure).toBe(decryptError);
  expect(failure).not.toBeInstanceOf(DrillCheckError);
  expect(deps.restore).not.toHaveBeenCalled();
});

test("restored rows that differ from the fixed rows are refused as a drill failure that names the rows read", async () => {
  const deps = checkDeps(canaryObjects(NEWEST), {
    restore: vi.fn(async () => ({
      rows: [canaryRows[0]!],
      audit: expectedAudit,
    })),
  });

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect(refusal.message).toMatch(
    /differ from the fixed canary rows.*1 read, 3 expected/,
  );
});

test("a restore that throws its restore error is refused as a drill failure that keeps the error text and the original error as its cause", async () => {
  const restoreError = new RestoreFailedError(
    "psql stopped on the first statement",
  );
  const deps = checkDeps(canaryObjects(NEWEST), {
    restore: vi.fn(async () => {
      throw restoreError;
    }),
  });

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect(refusal.message).toBe("psql stopped on the first statement");
  expect(refusal.cause).toBe(restoreError);
});

test("a plain error from the restore step rejects with the original error, not as a drill failure", async () => {
  const restoreError = new Error("the scratch database is unreachable");
  const deps = checkDeps(canaryObjects(NEWEST), {
    restore: vi.fn(async () => {
      throw restoreError;
    }),
  });

  const failure = await refusalOf(checkNewestCanary(JOB, deps));

  expect(failure).toBe(restoreError);
  expect(failure).not.toBeInstanceOf(DrillCheckError);
});

test("a failed list call rejects with the original error, not as a drill failure", async () => {
  const listError = new Error("the object store is unreachable");
  const deps = checkDeps(canaryObjects(NEWEST), {
    list: vi.fn(async () => {
      throw listError;
    }),
  });

  const failure = await refusalOf(checkNewestCanary(JOB, deps));

  expect(failure).toBe(listError);
  expect(failure).not.toBeInstanceOf(DrillCheckError);
});

test("a failed serverMajor call rejects with the original error, not as a drill failure", async () => {
  const majorError = new Error("the database server did not answer");
  const deps = checkDeps(canaryObjects(NEWEST), {
    serverMajor: vi.fn(async () => {
      throw majorError;
    }),
  });

  const failure = await refusalOf(checkNewestCanary(JOB, deps));

  expect(failure).toBe(majorError);
  expect(failure).not.toBeInstanceOf(DrillCheckError);
});
