import { createHash } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { DrillRecord } from "../security/index.js";
import {
  s3ObjectAdmin,
  type OpenBaoDrillRecordReader,
} from "../cluster/index.js";
import { openbaoSnapshotRestoreCommand } from "./commands-backup-data.js";
import { fakeContext, fakeRepository } from "./cli-support.js";
import { parseArgs } from "./flags.js";
import { print } from "./output.js";

vi.mock("../cluster/backup-s3-admin.js", () => ({ s3ObjectAdmin: vi.fn() }));
vi.mock("./output.js");

const NOW = new Date("2026-12-20T12:05:06.000Z");
const IDENTITY = "/keys/controller.txt";
const CIPHER = "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n";
const OLDER_ID = "2026-12-19T04-05-06Z";
const OLDER_OBJECT = `nonprod/kore-openbao/openbao/raft/${OLDER_ID}.snap.age`;
const TARGET = {
  endpoint: "https://s3.example.com",
  bucket: "backups",
  region: "eu-west-1",
  pathStyle: true,
  kind: "off-host" as const,
  credentials: { secret: "backup-write" },
};
const NOT_BUILT =
  "decryption and restore are not built yet: ticket Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660) builds them";
const NOT_BUILT_FLAG_OFF =
  "the OpenBao snapshot restore is not built yet: it is gated by the flag openbao-snapshots and built by Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660), so it refuses until then";
const SECRET_DOCUMENT = JSON.stringify({
  kind: "Secret",
  metadata: { name: "backup-write-read", namespace: "kore-backup" },
  stringData: {
    AWS_ACCESS_KEY_ID: "AK-READ",
    AWS_SECRET_ACCESS_KEY: "SK-READ-SECRET",
  },
});
const OLDER_FACTS = {
  environment: "nonprod",
  snapshotId: OLDER_ID,
  snapshotDate: "2026-12-19T04:05:06.000Z",
  ageHours: 32,
  drillDate: "2026-12-20T09:30:00Z",
  checks: [
    { name: "target", passed: true },
    { name: "manifest", passed: true },
    { name: "drill record", passed: true },
  ],
};

function repository(
  features: Record<string, boolean> = {
    "openbao-restore-login": true,
    "openbao-snapshots": true,
  },
): Repository {
  return {
    ...fakeRepository(
      {
        name: "nonprod",
        kubeContext: "kore-nonprod",
        features,
        backup: { target: TARGET, retention: { daily: 14 }, schedule: "02:00" },
      },
      "/repo",
    ),
    openbaoSealKeyId: "seal-one",
  } as Repository;
}

function scriptedRunner() {
  const calls: string[][] = [];
  const run = vi.fn(async (command: string, args: string[]) => {
    calls.push([command, ...args]);
    if (command === "sops") {
      return { stdout: SECRET_DOCUMENT, stderr: "", code: 0 };
    }
    if (command === "kubectl") {
      const kind = args[args.indexOf("get") + 1];
      const stdout =
        kind === "namespace"
          ? "namespace/kore-backup\n"
          : "serviceaccount/kore-backup-openbao-restore\n";
      return { stdout, stderr: "", code: 0 };
    }
    throw new Error(`unscripted command: ${command} ${args.join(" ")}`);
  });
  return { calls, runner: { run } as unknown as Runner };
}

function scriptedAdmin(object: string, manifest: string) {
  const objects: Record<string, string> = {
    [object]: CIPHER,
    [`${object}.manifest.json`]: manifest,
  };
  const admin = {
    get: vi.fn(async (key: string) => objects[key] ?? ""),
    list: vi.fn(async (): Promise<string[]> => []),
    remove: vi.fn(),
  };
  vi.mocked(s3ObjectAdmin).mockReturnValue(admin);
  return admin;
}

function olderManifest(): string {
  const recipient = `age1${"q".repeat(58)}`;
  return JSON.stringify({
    version: 1,
    environment: "nonprod",
    createdAt: "2026-12-19T04:05:06.000Z",
    recipient,
    contents: {
      kind: "openbao-raft-snapshot",
      namespace: "kore-openbao",
      cluster: "openbao",
      database: "raft",
      format: "raft-snapshot",
    },
    artifact: {
      file: `${OLDER_ID}.snap.age`,
      sha256: createHash("sha256").update(CIPHER).digest("hex"),
      bytes: Buffer.byteLength(CIPHER),
    },
    target: { kind: "off-host" },
    recipients: [recipient],
    dump: { tool: "bao", version: "2.5.0" },
    sealKeyId: "seal-one",
  });
}

function readerFor(): OpenBaoDrillRecordReader {
  const record: DrillRecord = {
    fact: "restoreDrillPassed",
    environment: "nonprod",
    drillName: "rebuild-rehearsal",
    date: "2026-12-20T09:30:00Z",
    snapshotId: OLDER_ID,
    sealKeyId: "seal-one",
    passed: true,
  };
  return { read: vi.fn(async () => record) };
}

function context(flags: string[], runner: Runner, repo = repository()) {
  return fakeContext({
    command: "data",
    action: "openbao-restore",
    parsed: parseArgs(flags),
    repository: repo,
    runner,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env["KUBERNETES_SERVICE_HOST"];
});

test("with --from, the command reads the older snapshot the key names and prints its facts before refusing", async () => {
  const { runner, calls } = scriptedRunner();
  const admin = scriptedAdmin(OLDER_OBJECT, olderManifest());
  await expect(
    openbaoSnapshotRestoreCommand(
      context(["--identity", IDENTITY, "--from", OLDER_OBJECT], runner),
      runner,
      { reader: readerFor(), now: () => NOW },
    ),
  ).rejects.toThrow(NOT_BUILT);
  expect(print).toHaveBeenCalledWith(OLDER_FACTS, false);
  expect(calls.map((call) => call[0])).toEqual(["kubectl", "kubectl", "sops"]);
  expect(admin.list).not.toHaveBeenCalled();
  expect(admin.get.mock.calls.map(([key]) => key)).toEqual([
    `${OLDER_OBJECT}.manifest.json`,
    OLDER_OBJECT,
  ]);
});

test("with --from and no object key, the command refuses by name before it reads the cluster or the target", async () => {
  const { runner, calls } = scriptedRunner();
  scriptedAdmin(OLDER_OBJECT, olderManifest());
  await expect(
    openbaoSnapshotRestoreCommand(
      context(["--identity", IDENTITY, "--from"], runner),
      runner,
      { reader: readerFor(), now: () => NOW },
    ),
  ).rejects.toThrow(
    "--from needs an object key: pass --from <object key> of an OpenBao snapshot the backup target holds, or drop --from to read the newest snapshot",
  );
  expect(calls).toEqual([]);
  expect(s3ObjectAdmin).not.toHaveBeenCalled();
  expect(print).not.toHaveBeenCalled();
});

test("with --from and the flag off, the command refuses with the same text as without it and reads nothing", async () => {
  const { runner, calls } = scriptedRunner();
  const admin = scriptedAdmin(OLDER_OBJECT, olderManifest());
  await expect(
    openbaoSnapshotRestoreCommand(
      context(
        ["--identity", IDENTITY, "--from", OLDER_OBJECT],
        runner,
        repository({}),
      ),
      runner,
      { reader: readerFor(), now: () => NOW },
    ),
  ).rejects.toThrow(new Error(NOT_BUILT_FLAG_OFF));
  expect(calls).toEqual([]);
  expect(s3ObjectAdmin).not.toHaveBeenCalled();
  expect(admin.get).not.toHaveBeenCalled();
  expect(print).not.toHaveBeenCalled();
});
