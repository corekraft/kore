import { createHash } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";
import { MANIFEST_SUFFIX, SIGNATURE_SUFFIX } from "./export-manifest.js";
import { parseBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { decryptBackup } from "./backup-restore.js";
import { keys, signatureFor } from "./backup-restore.fixtures.js";
import {
  auditGrant,
  auditRows,
  auditTable,
  auditTrigger,
  canaryRows,
  checkNewestCanary,
  DrillCheckError,
  expectedAudit,
  type AuditSnapshot,
  type CanaryCheckDeps,
  type WeeklyDrillJob,
} from "./backup-drill-check.js";

vi.mock("./backup-manifest.js");
vi.mock("./backup-restore.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./backup-restore.js")>()),
  decryptBackup: vi.fn(),
}));

const DRILL_RECIPIENT = "age1drillonlyrecipient";
const NEWEST = "vps/kore-backup/canary-db/canary/2026-12-08T03-30-00Z.sql.age";

const JOB: WeeklyDrillJob = {
  environment: "vps",
  namespace: "kore-backup",
  cluster: "canary-db",
  database: "canary",
  drillRecipient: DRILL_RECIPIENT,
};

const MANIFEST = {
  version: 1,
  environment: "vps",
  createdAt: "2026-12-08T03:30:00.000Z",
  recipient: `age1vpsrecipient,${DRILL_RECIPIENT}`,
  contents: {
    kind: "cnpg-database",
    namespace: "kore-backup",
    cluster: "canary-db",
    database: "canary",
    format: "pg_dump-plain",
  },
  artifact: { file: "2026-12-08T03-30-00Z.sql.age", sha256: "0", bytes: 1 },
  target: { kind: "off-host" },
  recipients: ["age1vpsrecipient", DRILL_RECIPIENT],
  dump: { tool: "pg_dump", version: "16.4", postgresMajor: 16 },
};

function auditWithout(
  change: Partial<Omit<AuditSnapshot, "rows">> & {
    dropRowLabel?: string;
  },
): AuditSnapshot {
  const { dropRowLabel, ...rest } = change;
  return {
    rows:
      dropRowLabel === undefined
        ? auditRows
        : auditRows.filter((row) => row.label !== dropRowLabel),
    triggers: expectedAudit.triggers,
    grants: expectedAudit.grants,
    ...rest,
  };
}

function checkDeps(audit: AuditSnapshot) {
  const ciphertext = `ciphertext of ${NEWEST}`;
  const manifest = {
    ...MANIFEST,
    artifact: {
      file: MANIFEST.artifact.file,
      sha256: createHash("sha256").update(ciphertext).digest("hex"),
      bytes: Buffer.byteLength(ciphertext),
    },
  };
  const objects: Record<string, string> = {
    [NEWEST]: ciphertext,
    [`${NEWEST}${MANIFEST_SUFFIX}`]: JSON.stringify(manifest),
  };
  const deps: CanaryCheckDeps = {
    list: vi.fn(async (prefix: string) =>
      Object.keys(objects).filter((key) => key.startsWith(prefix)),
    ),
    get: vi.fn(async (key: string) => objects[key] ?? ""),
    serverMajor: vi.fn(async () => 16),
    decrypt: vi.fn(async (armored: string) => `plaintext of ${armored}`),
    restore: vi.fn(async () => ({ rows: canaryRows, audit })),
  };
  return deps;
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

test("a restored database that keeps its canary rows, its audit rows, the append-only trigger and the grant passes", async () => {
  const deps = checkDeps(expectedAudit);

  await expect(checkNewestCanary(JOB, deps)).resolves.toBe(NEWEST);
});

test("the drill refuses a valid old set of object, manifest and signature under a newer name", async () => {
  const older = "vps/kore-backup/canary-db/canary/2026-12-01T03-30-00Z.sql.age";
  const ciphertext = `ciphertext of ${older}`;
  const oldManifest = {
    ...MANIFEST,
    artifact: {
      file: "2026-12-01T03-30-00Z.sql.age",
      sha256: createHash("sha256").update(ciphertext).digest("hex"),
      bytes: Buffer.byteLength(ciphertext),
    },
  };
  const manifestText = JSON.stringify(oldManifest);
  const signature = signatureFor(manifestText);
  const objects: Record<string, string> = {
    [older]: ciphertext,
    [`${older}${MANIFEST_SUFFIX}`]: manifestText,
    [`${older}${MANIFEST_SUFFIX}${SIGNATURE_SUFFIX}`]: signature,
    [NEWEST]: ciphertext,
    [`${NEWEST}${MANIFEST_SUFFIX}`]: manifestText,
    [`${NEWEST}${MANIFEST_SUFFIX}${SIGNATURE_SUFFIX}`]: signature,
  };
  const deps: CanaryCheckDeps = {
    list: vi.fn(async (prefix: string) =>
      Object.keys(objects).filter((key) => key.startsWith(prefix)),
    ),
    get: vi.fn(async (key: string) => objects[key] ?? ""),
    serverMajor: vi.fn(async () => 16),
    decrypt: vi.fn(async (armored: string) => `plaintext of ${armored}`),
    restore: vi.fn(async () => ({ rows: canaryRows, audit: expectedAudit })),
    signingKeys: keys,
  };
  const actual = await vi.importActual<typeof import("./backup-restore.js")>(
    "./backup-restore.js",
  );
  vi.mocked(decryptBackup).mockImplementation(actual.decryptBackup);

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect(refusal.message).toContain(
    "names the object file 2026-12-01T03-30-00Z.sql.age, not 2026-12-08T03-30-00Z.sql.age",
  );
  expect(deps.decrypt).not.toHaveBeenCalled();
  expect(deps.restore).not.toHaveBeenCalled();
});

test("a restored database that lost one audit row is refused as a drill failure that names the lost row", async () => {
  const deps = checkDeps(auditWithout({ dropRowLabel: "approved" }));

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect(refusal.message).toMatch(
    /audit row 2 \("approved"\) of canary_audit in canary is missing after the restore/,
  );
});

test("a restored database whose append-only trigger is missing is refused as a drill failure that names the trigger", async () => {
  const deps = checkDeps(auditWithout({ triggers: [] }));

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect(refusal.message).toContain(
    `the append-only trigger ${auditTrigger} on ${auditTable} is missing after the restore`,
  );
});

test("a restored database without the grant is refused as a drill failure that names the grant", async () => {
  const deps = checkDeps(auditWithout({ grants: [] }));

  const refusal = await refusalOf(checkNewestCanary(JOB, deps));

  expect(refusal).toBeInstanceOf(DrillCheckError);
  expect(refusal.message).toContain(
    `the grant of ${auditGrant.privilege} on ${auditTable} to ${auditGrant.grantee} is missing after the restore`,
  );
});
