import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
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
const SNAPSHOT_ID = "2026-12-20T04-05-06Z";
const OBJECT = `nonprod/kore-openbao/openbao/raft/${SNAPSHOT_ID}.snap.age`;
const MANIFEST_KEY = `${OBJECT}.manifest.json`;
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
const READ = { accessKeyId: "AK-READ", secretAccessKey: "SK-READ-SECRET" };
const NOT_BUILT =
  "decryption and restore are not built yet: ticket Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660) builds them";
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

function repository(): Repository {
  return {
    ...fakeRepository(
      {
        name: "nonprod",
        kubeContext: "kore-nonprod",
        features: { "openbao-restore-login": true, "openbao-snapshots": true },
        backup: {
          target: TARGET,
          retention: { daily: 14 },
          schedule: "02:00",
        },
      },
      "/repo",
    ),
    openbaoSealKeyId: "seal-one",
  } as Repository;
}

function manifestOf(environment: string = "nonprod"): string {
  const recipient = `age1${"q".repeat(58)}`;
  return JSON.stringify({
    version: 1,
    environment,
    createdAt: "2026-12-20T04:05:06.000Z",
    recipient,
    contents: {
      kind: "openbao-raft-snapshot",
      namespace: "kore-openbao",
      cluster: "openbao",
      database: "raft",
      format: "raft-snapshot",
    },
    artifact: {
      file: `${SNAPSHOT_ID}.snap.age`,
      sha256: createHash("sha256").update(CIPHER).digest("hex"),
      bytes: Buffer.byteLength(CIPHER),
    },
    target: { kind: "off-host" },
    recipients: [recipient],
    dump: { tool: "bao", version: "2.5.0" },
    sealKeyId: "seal-one",
  });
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

function madeUpReader(record: DrillRecord = drillRecord()): {
  reader: OpenBaoDrillRecordReader;
  read: ReturnType<typeof vi.fn>;
} {
  const read = vi.fn(async () => record);
  return { reader: { read }, read };
}

function scriptedRunner(presentNamespace: boolean = true) {
  const calls: string[][] = [];
  const run = vi.fn(async (command: string, args: string[]) => {
    calls.push([command, ...args]);
    if (command === "sops") {
      return { stdout: SECRET_DOCUMENT, stderr: "", code: 0 };
    }
    if (command === "kubectl") {
      const kind = args[args.indexOf("get") + 1];
      if (kind === "namespace") {
        return {
          stdout: presentNamespace ? "namespace/kore-backup\n" : "",
          stderr: "",
          code: 0,
        };
      }
      return {
        stdout: "serviceaccount/kore-backup-openbao-restore\n",
        stderr: "",
        code: 0,
      };
    }
    throw new Error(`unscripted command: ${command} ${args.join(" ")}`);
  });
  return { run, runner: { run } as unknown as Runner, calls };
}

function scriptedAdmin(manifest: string = manifestOf()) {
  const objects: Record<string, string> = {
    [OBJECT]: CIPHER,
    [MANIFEST_KEY]: manifest,
  };
  const admin = {
    get: vi.fn(async (key: string) => objects[key] ?? ""),
    list: vi.fn(async () => [OBJECT, MANIFEST_KEY]),
    remove: vi.fn(),
  };
  vi.mocked(s3ObjectAdmin).mockReturnValue(admin);
  return admin;
}

function flagArgs(flags: Record<string, string | boolean>): string[] {
  const args: string[] = [];
  for (const [name, value] of Object.entries(flags)) {
    if (value === true) {
      args.push(`--${name}`);
    } else if (value !== false) {
      args.push(`--${name}`, value);
    }
  }
  return args;
}

function context(options: {
  json?: boolean;
  flags?: Record<string, string | boolean>;
  runner: Runner;
}) {
  return fakeContext({
    command: "data",
    action: "openbao-restore",
    json: options.json ?? false,
    parsed: parseArgs(flagArgs(options.flags ?? { identity: IDENTITY })),
    repository: repository(),
    runner: options.runner,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env["SOPS_AGE_KEY_FILE"];
  delete process.env["KUBERNETES_SERVICE_HOST"];
});

afterEach(() => {
  delete process.env["SOPS_AGE_KEY_FILE"];
  delete process.env["KUBERNETES_SERVICE_HOST"];
});

test("refuses absent objects before reading the target or the drill record", async () => {
  const { runner, calls } = scriptedRunner(false);
  const { reader, read } = madeUpReader();
  const admin = scriptedAdmin();
  await expect(
    openbaoSnapshotRestoreCommand(context({ runner }), runner, {
      reader,
      now: () => NOW,
    }),
  ).rejects.toThrow(/namespace kore-backup is absent/);
  expect(calls.map((call) => call[0])).toEqual(["kubectl"]);
  expect(s3ObjectAdmin).not.toHaveBeenCalled();
  expect(admin.list).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
  expect(print).not.toHaveBeenCalled();
});

test("refuses a manifest mismatch before it reads the drill record", async () => {
  const { runner, calls } = scriptedRunner();
  const { reader, read } = madeUpReader();
  scriptedAdmin(manifestOf("local"));
  await expect(
    openbaoSnapshotRestoreCommand(context({ runner }), runner, {
      reader,
      now: () => NOW,
    }),
  ).rejects.toThrow(
    `the snapshot ${OBJECT} is from environment "local", not "nonprod"; nothing was decrypted. The command reads the newest snapshot under nonprod/, so check that the daily OpenBao snapshot job of nonprod writes to this target, then wait for a new snapshot and run the command again, or run it with --from <object key> to name an older snapshot of nonprod`,
  );
  expect(calls.map((call) => call[0])).toEqual(["kubectl", "kubectl", "sops"]);
  expect(s3ObjectAdmin).toHaveBeenCalledWith({
    target: TARGET,
    credentials: READ,
  });
  expect(read).not.toHaveBeenCalled();
  expect(print).not.toHaveBeenCalled();
});

test("refuses a drill record that did not pass", async () => {
  const { runner } = scriptedRunner();
  const { reader, read } = madeUpReader(drillRecord({ passed: false }));
  scriptedAdmin();
  await expect(
    openbaoSnapshotRestoreCommand(context({ runner }), runner, {
      reader,
      now: () => NOW,
    }),
  ).rejects.toThrow(/passed/);
  expect(read).toHaveBeenCalledTimes(1);
  expect(print).not.toHaveBeenCalled();
});

test("the real drill reader refuses with no drill recorder yet and names the live drill ticket", async () => {
  const { runner } = scriptedRunner();
  scriptedAdmin();
  await expect(
    openbaoSnapshotRestoreCommand(context({ runner }), runner, {
      now: () => NOW,
    }),
  ).rejects.toThrow(
    /no drill recorder yet: .*Live drill: restore an OpenBao snapshot into a throwaway OpenBao and read a made-up value back.*https:\/\/github\.com\/corekraft\/kore\/issues\/9463/,
  );
  expect(print).not.toHaveBeenCalled();
});

test("prints the facts and refuses with a non-zero exit in text when every check passes", async () => {
  process.env["SOPS_AGE_KEY_FILE"] = IDENTITY;
  const { runner, calls } = scriptedRunner();
  const { reader } = madeUpReader();
  scriptedAdmin();
  await expect(
    openbaoSnapshotRestoreCommand(context({ runner, flags: {} }), runner, {
      reader,
      now: () => NOW,
    }),
  ).rejects.toThrow(NOT_BUILT);
  expect(print).toHaveBeenCalledWith(FACTS, false);
  expect(calls.map((call) => call[0])).toEqual(["kubectl", "kubectl", "sops"]);
  const printed = JSON.stringify(vi.mocked(print).mock.calls[0]![0]);
  expect(printed).not.toContain("SK-READ-SECRET");
  expect(printed).not.toContain("AK-READ");
  expect(printed).not.toContain(IDENTITY);
  expect(printed).not.toContain("controller-secrets");
});

test("prints the facts with restored false and the reason in JSON, and refuses with a non-zero exit", async () => {
  const { runner } = scriptedRunner();
  const { reader } = madeUpReader();
  scriptedAdmin();
  await expect(
    openbaoSnapshotRestoreCommand(context({ runner, json: true }), runner, {
      reader,
      now: () => NOW,
    }),
  ).rejects.toThrow(NOT_BUILT);
  expect(print).toHaveBeenCalledWith(
    { ...FACTS, restored: false, reason: NOT_BUILT },
    true,
  );
  const printed = JSON.stringify(vi.mocked(print).mock.calls[0]![0]);
  expect(printed).not.toContain("SK-READ-SECRET");
  expect(printed).not.toContain("AK-READ");
  expect(printed).not.toContain(IDENTITY);
  expect(printed).not.toContain("controller-secrets");
});
