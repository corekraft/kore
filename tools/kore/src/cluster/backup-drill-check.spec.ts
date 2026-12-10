import { beforeEach, expect, test, vi } from "vitest";
import { MANIFEST_SUFFIX } from "./export-manifest.js";
import { parseBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { decryptBackup } from "./backup-restore.js";
import {
  canaryRows,
  checkNewestCanary,
  DrillCheckError,
  type CanaryCheckDeps,
  type WeeklyDrillJob,
} from "./backup-drill-check.js";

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
    restore: vi.fn(async (_plaintext: string) => canaryRows),
    ...overrides,
  };
}

async function refusalOf(check: Promise<unknown>): Promise<unknown> {
  try {
    await check;
  } catch (error) {
    return error;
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
    async (_manifest, _serverMajor, ciphertext, decrypt) => decrypt(ciphertext),
  );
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
  expect((refusal as Error).message).toMatch(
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
  expect((refusal as Error).message).toMatch(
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
  expect((refusal as Error).message).toMatch(
    /not a canary backup.*nothing was decrypted/,
  );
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
  expect((refusal as Error).message).toMatch(
    /not of the canary database kore-backup\/canary-db\/canary.*names kore-backup\/canary-db\/app.*nothing was decrypted/,
  );
  expect(deps.decrypt).not.toHaveBeenCalled();
});

test("a manifest that cannot be parsed is refused as a drill failure that keeps the parse error, before anything is decrypted", async () => {
  vi.mocked(parseBackupManifest).mockImplementationOnce(() => {
    throw new Error("manifest is not valid JSON");
  });
  const deps = checkDeps(canaryObjects(NEWEST));

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect((refusal as Error).message).toBe("manifest is not valid JSON");
  expect(deps.decrypt).not.toHaveBeenCalled();
});

test("a ciphertext that fails its manifest check is not restored and is refused as a drill failure", async () => {
  vi.mocked(decryptBackup).mockRejectedValueOnce(
    new Error(
      "the stored object does not match its manifest (digest or size differs); nothing was decrypted",
    ),
  );
  const deps = checkDeps(canaryObjects(NEWEST));

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect((refusal as Error).message).toMatch(/does not match its manifest/);
  expect(deps.restore).not.toHaveBeenCalled();
});

test("restored rows that differ from the fixed rows are refused as a drill failure that names the rows read", async () => {
  const deps = checkDeps(canaryObjects(NEWEST), {
    restore: vi.fn(async () => [canaryRows[0]!]),
  });

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect((refusal as Error).message).toMatch(
    /differ from the fixed canary rows.*1 read, 3 expected/,
  );
});

test("a restore that throws is refused as a drill failure that keeps the error text and the original error as its cause", async () => {
  const restoreError = new Error("psql stopped on the first statement");
  const deps = checkDeps(canaryObjects(NEWEST), {
    restore: vi.fn(async () => {
      throw restoreError;
    }),
  });

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect((refusal as Error).message).toBe(
    "psql stopped on the first statement",
  );
  expect((refusal as Error).cause).toBe(restoreError);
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
