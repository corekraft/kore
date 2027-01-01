import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { DrillRecord } from "../security/index.js";
import { s3ObjectAdmin } from "./backup-s3-admin.js";
import { buildOpenBaoSnapshotManifest } from "./backup-openbao-manifest.js";
import {
  openBaoDrillRecordReader,
  readOpenBaoRestore,
  type OpenBaoDrillRecordReader,
  type OpenBaoRestoreReadOptions,
} from "./restore-openbao-read.js";

vi.mock("./backup-s3-admin.js", () => ({ s3ObjectAdmin: vi.fn() }));

const NOW = new Date("2026-12-20T12:05:06.000Z");
const IDENTITY = "/keys/controller.txt";
const CIPHER = "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n";
const SNAPSHOT_ID = "2026-12-20T04-05-06Z";
const OBJECT =
  "nonprod/kore-openbao/openbao/raft/2026-12-20T04-05-06Z.snap.age";
const MANIFEST_KEY = `${OBJECT}.manifest.json`;
const OTHER_OPENBAO = "nonprod/other/other/raft/2026-12-20T04-05-06Z.snap.age";
const DOCUMENT =
  "/repo/infra/environments/nonprod/controller-secrets/backup-write-read.enc.yaml";
const TARGET = {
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
const READ = {
  accessKeyId: "AK-READ",
  secretAccessKey: "SK-READ-SECRET",
};
const FACTS = {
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

function repository(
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

function manifestOf(
  changes: {
    environment?: string;
    sealKeyId?: string;
    ciphertext?: string;
  } = {},
): string {
  return JSON.stringify(
    buildOpenBaoSnapshotManifest({
      environment: changes.environment ?? "nonprod",
      createdAt: "2026-12-20T04:05:06.000Z",
      namespace: "kore-openbao",
      cluster: "openbao",
      file: "2026-12-20T04-05-06Z.snap.age",
      ciphertext: changes.ciphertext ?? CIPHER,
      kind: "off-host",
      recipients: [`age1${"q".repeat(58)}`],
      dumpVersion: "2.5.0",
      sealKeyId: changes.sealKeyId ?? "seal-one",
    }),
  );
}

function drillRecord(changes: Partial<DrillRecord> = {}): DrillRecord {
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

function madeUpReader(record: DrillRecord | undefined = drillRecord()): {
  reader: OpenBaoDrillRecordReader;
  read: ReturnType<typeof vi.fn>;
} {
  const read = vi.fn(async () => record);
  return { reader: { read }, read };
}

function options(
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

function scriptedRunner() {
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

function scriptedAdmin(
  world: {
    keys?: readonly string[];
    stored?: string;
    manifest?: string;
  } = {},
) {
  const objects: Record<string, string> = {
    [OBJECT]: world.stored ?? CIPHER,
    [MANIFEST_KEY]: world.manifest ?? manifestOf(),
  };
  const keys = world.keys ?? [OBJECT, MANIFEST_KEY];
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

beforeEach(() => {
  vi.clearAllMocks();
});

test("reads the newest snapshot through the controller read credential, checks the manifest before the drill record, and returns the facts", async () => {
  const older =
    "nonprod/kore-openbao/openbao/raft/2026-12-19T04-05-06Z.snap.age";
  const { runner, calls } = scriptedRunner();
  const { reader, read } = madeUpReader();
  const admin = scriptedAdmin({ keys: [older, OBJECT, MANIFEST_KEY] });
  expect(
    await readOpenBaoRestore(
      repository(),
      runner,
      options({ identity: undefined, env: { SOPS_AGE_KEY_FILE: IDENTITY } }),
      reader,
    ),
  ).toEqual(FACTS);
  expect(calls).toEqual([
    ["sops", "--decrypt", "--output-type", "json", DOCUMENT],
  ]);
  expect(s3ObjectAdmin).toHaveBeenCalledWith({
    target: TARGET,
    credentials: READ,
  });
  expect(admin.list).toHaveBeenCalledWith("nonprod/");
  expect(admin.get.mock.calls.map(([key]) => key)).toEqual([
    MANIFEST_KEY,
    OBJECT,
  ]);
  expect(read).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(FACTS)).not.toContain("SK-READ-SECRET");
  expect(JSON.stringify(FACTS)).not.toContain(IDENTITY);
});

test.each([
  [
    "no declared backup target",
    () => repository(false),
    options(),
    "no backup.target is declared for nonprod, so there is no OpenBao snapshot to restore; declare backup.target in the nonprod overlay",
  ],
  [
    "a run inside a cluster",
    () => repository(),
    options({ inCluster: true }),
    "kore data openbao-restore never runs from a job or a pod; run it from the controller's terminal, where the read credential is held",
  ],
  [
    "--overwrite-data",
    () => repository(),
    options({ overwriteData: true }),
    "kore data openbao-restore has no --overwrite-data path: it never replaces OpenBao data; drop --overwrite-data",
  ],
  [
    "no age identity",
    () => repository(),
    options({ identity: undefined, env: {} }),
    "restore needs your age identity: pass --identity <path to your age key file> or set SOPS_AGE_KEY_FILE; Kore passes the path to age and never reads the key",
  ],
  [
    "no seal key id",
    () => repository(true, null),
    options(),
    "the OpenBao seal key id is not set for nonprod: set current_key_id in the static seal block of a values file the OpenBao render reads for nonprod, and keep openbao-snapshots on",
  ],
] as const)(
  "refuses %s before reading the target or the drill record",
  async (_name, repo, opts, refusal) => {
    const { runner, calls } = scriptedRunner();
    const { reader, read } = madeUpReader();
    scriptedAdmin();
    await expect(
      readOpenBaoRestore(repo(), runner, opts, reader),
    ).rejects.toThrow(refusal);
    expect(calls).toEqual([]);
    expect(s3ObjectAdmin).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  },
);

test.each([
  [
    "another environment in the manifest",
    { manifest: manifestOf({ environment: "local" }) },
    `the snapshot ${OBJECT} is from environment "local", not "nonprod"; nothing was decrypted. Pick a snapshot of nonprod`,
  ],
  [
    "another seal key id",
    { manifest: manifestOf({ sealKeyId: "seal-two" }) },
    `the snapshot ${OBJECT} was taken under seal key id "seal-two", and this OpenBao holds "seal-one"; a restore works only with the same seal key, so nothing was decrypted. Pick a snapshot taken under the current seal key`,
  ],
  [
    "a digest mismatch",
    { stored: CIPHER.replace("abc", "abd") },
    `the stored object ${OBJECT} does not match its manifest (digest or size differs); nothing was decrypted. Pick another snapshot, or check that the target holds the object the job wrote`,
  ],
  [
    "a size mismatch",
    { stored: `${CIPHER}extra` },
    `the stored object ${OBJECT} does not match its manifest (digest or size differs); nothing was decrypted. Pick another snapshot, or check that the target holds the object the job wrote`,
  ],
  [
    "no OpenBao snapshot",
    { keys: [MANIFEST_KEY] },
    "the backup target holds no OpenBao snapshot for nonprod; the daily OpenBao snapshot job writes one under nonprod/<namespace>/<cluster>/raft/, so wait for its first run, or check that the job is on",
  ],
  [
    "snapshots of more than one OpenBao",
    { keys: [OBJECT, OTHER_OPENBAO] },
    "the backup target holds OpenBao snapshots of more than one OpenBao in nonprod (kore-openbao/openbao, other/other); this command restores the newest snapshot of one OpenBao, so ask the owner which OpenBao to restore",
  ],
] as const)(
  "refuses %s before reading the drill record",
  async (_name, world, refusal) => {
    const { runner } = scriptedRunner();
    const { reader, read } = madeUpReader();
    scriptedAdmin(world);
    await expect(
      readOpenBaoRestore(repository(), runner, options(), reader),
    ).rejects.toThrow(refusal);
    expect(read).not.toHaveBeenCalled();
  },
);

test("the real drill reader refuses with no drill recorder yet and names the live drill ticket", async () => {
  const { runner } = scriptedRunner();
  scriptedAdmin();
  await expect(
    readOpenBaoRestore(
      repository(),
      runner,
      options(),
      openBaoDrillRecordReader(),
    ),
  ).rejects.toThrow(
    /no drill recorder yet: .*Live drill: restore an OpenBao snapshot into a throwaway OpenBao and read a made-up value back.*https:\/\/github\.com\/corekraft\/kore\/issues\/9463/,
  );
});
