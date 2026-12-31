import { vi } from "vitest";
import { createHash } from "node:crypto";
import {
  runBackup,
  runWeeklyRestoreDrill,
  type DrillEvidence,
  type DrillEvidenceRecord,
} from "../src/cluster/index.js";

export const healthyAudit = {
  rows: [
    { id: 1, label: "created" },
    { id: 2, label: "approved" },
    { id: 3, label: "closed" },
  ],
  triggers: ["canary_audit_append_only"],
  grants: [{ grantee: "canary_auditor", privilege: "SELECT" }],
};

type CanaryDeps = Parameters<typeof runWeeklyRestoreDrill>[0]["canary"];

export const NOW = new Date("2026-12-12T03:30:00.000Z");
export const CANARY_OLD_TIME = new Date("2026-12-05T02:00:00.000Z");
export const CANARY_NEW_TIME = new Date("2026-12-12T02:00:00.000Z");
export const APP_TIME = new Date("2026-12-12T02:30:00.000Z");

export const VPS = `age1${"q".repeat(58)}`;
export const RECOVERY = `age1${"p".repeat(58)}`;
export const DRILL = `age1${"z".repeat(58)}`;

export const CANARY_PREFIX = "vps/golden-path/pg-main/canary/";
export const CANARY_NEW_OBJECT = `${CANARY_PREFIX}2026-12-12T02-00-00Z.sql.age`;
export const CANARY_NEW_MANIFEST = `${CANARY_NEW_OBJECT}.manifest.json`;
export const APP_OBJECT =
  "vps/golden-path/pg-main/app/2026-12-12T02-30-00Z.sql.age";

export const WEEKLY_JOB = {
  environment: "vps",
  namespace: "golden-path",
  cluster: "pg-main",
  database: "canary",
  drillRecipient: DRILL,
};

export const VPS_ENVIRONMENT = {
  name: "vps",
  features: { "database-backups": true },
};

export const CANARY_PLAINTEXT = "alpha\nbravo\ncharlie";

export const REFUSED_OUTSIDE_PREFIX = async () => {};

export function decryptWith(identity: string, armored: string): string {
  const [header, ...rest] = armored.split("\n");
  if (!header!.split(" ").includes(identity)) {
    throw new Error("age: no identity matched the ciphertext");
  }
  return rest.join("\n");
}

export function rowsOf(plaintext: string) {
  return plaintext
    .split("\n")
    .map((label, index) => ({ id: index + 1, label }));
}

export function memoryEvidence(): DrillEvidence & {
  records: DrillEvidenceRecord[];
} {
  const records: DrillEvidenceRecord[] = [];
  return {
    records,
    append: async (record) => {
      records.push(record);
    },
    read: async () => [...records],
  };
}

export function backupDeps(objects: Map<string, string>, plaintext: string) {
  return {
    dump: async () => ({
      plaintext,
      header: { postgresMajor: 17, dumpVersion: "18.1" },
    }),
    encrypt: async (recipients: readonly string[], text: string) =>
      `AGE ${recipients.join(" ")}\n${text}`,
    sign: async (manifest: string) => ({
      keyName: "backup-dump",
      keyVersion: 1,
      manifestSha256: createHash("sha256").update(manifest).digest("hex"),
      signature: "c2ln",
    }),
    store: {
      put: async (key: string, body: Buffer<ArrayBuffer>) => {
        objects.set(key, body.toString("utf8"));
      },
      list: async () => [],
    },
  };
}

export function backupJob(database: string, now: Date, canary: boolean) {
  return {
    environment: "vps",
    namespace: "golden-path",
    cluster: "pg-main",
    database,
    kind: "interim" as const,
    canary,
    recipients: [VPS, RECOVERY],
    drillRecipient: canary ? DRILL : undefined,
    now,
  };
}

export async function storeWithBackups(): Promise<Map<string, string>> {
  const objects = new Map<string, string>();
  await runBackup(
    backupDeps(objects, CANARY_PLAINTEXT),
    backupJob("canary", CANARY_OLD_TIME, true),
  );
  await runBackup(
    backupDeps(objects, CANARY_PLAINTEXT),
    backupJob("canary", CANARY_NEW_TIME, true),
  );
  await runBackup(
    backupDeps(objects, "real customer rows"),
    backupJob("app", APP_TIME, false),
  );
  return objects;
}

export function canaryDeps(
  objects: Map<string, string>,
  overrides: Partial<CanaryDeps> = {},
): CanaryDeps {
  return {
    list: vi.fn(async (prefix: string) =>
      [...objects.keys()].filter((key) => key.startsWith(prefix)),
    ),
    get: vi.fn(async (key: string) => {
      const body = objects.get(key);
      if (body === undefined) {
        throw new Error(`no object ${key}`);
      }
      return body;
    }),
    serverMajor: vi.fn(async () => 17),
    decrypt: vi.fn(async (armored: string) => decryptWith(DRILL, armored)),
    restore: vi.fn(async (plaintext: string) => ({
      rows: rowsOf(plaintext),
      audit: healthyAudit,
    })),
    ...overrides,
  };
}

export function freshnessOf(objects: Map<string, string>, manifestKey: string) {
  const manifest = JSON.parse(objects.get(manifestKey)!);
  return {
    database: "canary",
    manifestDigest: manifest.artifact.sha256,
    sizeBytes: manifest.artifact.bytes,
    time: CANARY_NEW_TIME.toISOString(),
    uploadDigest: manifest.artifact.sha256,
    uploadSizeBytes: manifest.artifact.bytes,
  };
}
