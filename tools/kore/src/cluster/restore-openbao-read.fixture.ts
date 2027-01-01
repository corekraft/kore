import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { DrillRecord } from "../security/index.js";
import { s3ObjectAdmin } from "./backup-s3-admin.js";
import { buildOpenBaoSnapshotManifest } from "./backup-openbao-manifest.js";
import type {
  OpenBaoDrillRecordReader,
  OpenBaoRestoreReadOptions,
} from "./restore-openbao-read.js";

export const NOW = new Date("2026-12-20T12:05:06.000Z");
export const IDENTITY = "/keys/controller.txt";
export const CIPHER = "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n";
const SNAPSHOT_ID = "2026-12-20T04-05-06Z";
export const OBJECT =
  "nonprod/kore-openbao/openbao/raft/2026-12-20T04-05-06Z.snap.age";
export const MANIFEST_KEY = `${OBJECT}.manifest.json`;
export const OTHER_OPENBAO =
  "nonprod/other/other/raft/2026-12-20T04-05-06Z.snap.age";
export const OLDER_ID = "2026-12-19T04-05-06Z";
export const OLDER_OBJECT = `nonprod/kore-openbao/openbao/raft/${OLDER_ID}.snap.age`;
export const OLDER_MANIFEST_KEY = `${OLDER_OBJECT}.manifest.json`;
export const DOCUMENT =
  "/repo/infra/environments/nonprod/controller-secrets/backup-write-read.enc.yaml";
export const TARGET = {
  endpoint: "https://s3.example.com",
  bucket: "backups",
  region: "eu-west-1",
  pathStyle: true,
  kind: "off-host" as const,
  credentials: { secret: "backup-write" },
};
const SECRET_DOCUMENT = JSON.stringify({
  kind: "Secret",
  metadata: { name: "backup-write-read", namespace: "kore-backup" },
  stringData: {
    AWS_ACCESS_KEY_ID: "AK-READ",
    AWS_SECRET_ACCESS_KEY: "SK-READ-SECRET",
  },
});
export const READ = {
  accessKeyId: "AK-READ",
  secretAccessKey: "SK-READ-SECRET",
};
export const FACTS = {
  environment: "nonprod",
  snapshotId: SNAPSHOT_ID,
  snapshotDate: "2026-12-20T04:05:06.000Z",
  ageHours: 8,
  drillDate: "2026-12-20T09:30:00Z",
  checks: [
    { name: "target", passed: true },
    { name: "manifest", passed: true },
    { name: "drill record", passed: true },
  ],
};

export function repository(
  backup: boolean = true,
  sealKeyId: string | null = "seal-one",
): Repository {
  return {
    root: "/repo",
    openbaoSealKeyId: sealKeyId ?? undefined,
    environment: {
      name: "nonprod",
      features: { "openbao-restore-login": true, "openbao-snapshots": true },
      ...(backup
        ? {
            backup: {
              target: TARGET,
              retention: { daily: 14 },
              schedule: "02:00",
            },
          }
        : {}),
    },
  } as unknown as Repository;
}

export function manifestOf(
  changes: {
    environment?: string;
    sealKeyId?: string;
    ciphertext?: string;
    createdAt?: string;
    file?: string;
  } = {},
): string {
  return JSON.stringify(
    buildOpenBaoSnapshotManifest({
      environment: changes.environment ?? "nonprod",
      createdAt: changes.createdAt ?? "2026-12-20T04:05:06.000Z",
      namespace: "kore-openbao",
      cluster: "openbao",
      file: changes.file ?? "2026-12-20T04-05-06Z.snap.age",
      ciphertext: changes.ciphertext ?? CIPHER,
      kind: "off-host",
      recipients: [`age1${"q".repeat(58)}`],
      dumpVersion: "2.5.0",
      sealKeyId: changes.sealKeyId ?? "seal-one",
    }),
  );
}

export function drillRecord(changes: Partial<DrillRecord> = {}): DrillRecord {
  return {
    fact: "restoreDrillPassed",
    environment: "nonprod",
    drillName: "rebuild-rehearsal",
    date: "2026-12-20T09:30:00Z",
    snapshotId: SNAPSHOT_ID,
    sealKeyId: "seal-one",
    passed: true,
    ...changes,
  };
}

export function madeUpReader(record: DrillRecord | undefined = drillRecord()): {
  reader: OpenBaoDrillRecordReader;
  read: ReturnType<typeof vi.fn>;
} {
  const read = vi.fn(async () => record);
  return { reader: { read }, read };
}

export function options(
  overrides: Partial<OpenBaoRestoreReadOptions> = {},
): OpenBaoRestoreReadOptions {
  return {
    identity: IDENTITY,
    overwriteData: false,
    inCluster: false,
    env: {},
    now: () => NOW,
    ...overrides,
  };
}

export function scriptedRunner() {
  const calls: string[][] = [];
  const run = vi.fn(async (command: string, args: string[]) => {
    calls.push([command, ...args]);
    if (command === "sops") {
      return { stdout: SECRET_DOCUMENT, stderr: "", code: 0 };
    }
    throw new Error(`unscripted command: ${command} ${args.join(" ")}`);
  });
  return { run, runner: { run } as unknown as Runner, calls };
}

export function scriptedAdmin(
  world: {
    object?: string;
    keys?: readonly string[];
    stored?: string;
    manifest?: string;
  } = {},
): {
  get: ReturnType<typeof vi.fn>;
  list: ReturnType<typeof vi.fn>;
  remove: ReturnType<typeof vi.fn>;
} {
  const object = world.object ?? OBJECT;
  const manifestKey = `${object}.manifest.json`;
  const objects: Record<string, string> = {
    [object]: world.stored ?? CIPHER,
    [manifestKey]: world.manifest ?? manifestOf(),
  };
  const keys = world.keys ?? [object, manifestKey];
  const get = vi.fn(async (key: string) => {
    const value = objects[key];
    if (value === undefined) {
      throw new Error(`no scripted object ${key}`);
    }
    return value;
  });
  const list = vi.fn(async () => [...keys]);
  const remove = vi.fn();
  vi.mocked(s3ObjectAdmin).mockReturnValue({ get, list, remove });
  return { get, list, remove };
}
