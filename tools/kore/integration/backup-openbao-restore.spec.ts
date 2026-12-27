import { afterEach, expect, test, vi } from "vitest";
import { sha256 } from "../src/cluster/export-manifest.js";
import {
  buildOpenBaoSnapshotManifest,
  type OpenBaoRestoreAccess,
  type OpenBaoStatus,
  restoreOpenBaoSnapshot,
} from "../src/cluster/index.js";
import type { Repository } from "../src/config/index.js";
import { COMMANDS } from "../src/testing/index.js";
import type { Runner } from "../src/runtime/index.js";

const IDENTITY = "/keys/controller.txt";
const SEAL_KEY_ID = "kore-vps-static-seal-1";
const OTHER_SEAL_KEY_ID = "kore-vps-static-seal-2";
const RECIPIENT = ["age1", "q".repeat(58)].join("");
const CIPHER =
  "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n-----END AGE ENCRYPTED FILE-----\n";
const PLAIN = Buffer.from("raft snapshot bytes", "utf8");
const OBJECT = "vps/openbao/openbao/raft/2026-12-27T04-05-06Z.snap.age";
const OLDER = "vps/openbao/openbao/raft/2026-12-26T04-05-06Z.snap.age";
const DATABASE_BACKUP =
  "vps/golden-path/pg-main/app/2026-12-28T04-05-06Z.sql.age";
const MANIFEST_KEY = `${OBJECT}.manifest.json`;
const READ_CREDENTIAL = {
  AWS_ACCESS_KEY_ID: "AKIA-READ-EXAMPLE",
  AWS_SECRET_ACCESS_KEY: "read-secret-EXAMPLE",
};
const FRESH: OpenBaoStatus = {
  initialized: true,
  sealed: false,
  populated: false,
};
const OPTIONS = {
  identity: IDENTITY,
  overwriteData: false,
  yes: false,
  inCluster: false,
  env: {},
};
const NO_REAL_ACCESS =
  "the OpenBao snapshot restore cannot reach OpenBao yet: the Kubernetes login role of the ServiceAccount kore-backup-openbao-restore in namespace kore-backup is not on. That role must be on before the fresh OpenBao first starts. It needs its own login mount and update on one restore path. Nothing was written to OpenBao. Build that access behind the OpenBao restore interface, as part of Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660).";
const FLAG_OFF_OUTPUT =
  "the OpenBao snapshot restore is not built yet: it is gated by the flag openbao-snapshots and built by Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660), so it refuses until then";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function manifest(sealKeyId: string = SEAL_KEY_ID): string {
  return JSON.stringify(
    buildOpenBaoSnapshotManifest({
      environment: "vps",
      createdAt: "2026-12-27T04:05:06.000Z",
      namespace: "openbao",
      cluster: "openbao",
      file: "2026-12-27T04-05-06Z.snap.age",
      ciphertext: CIPHER,
      kind: "off-host",
      recipients: [RECIPIENT],
      dumpVersion: "2.7.3",
      sealKeyId,
    }),
  );
}

function bucketOf(stored: Record<string, string>, log: string[]) {
  const target = vi.fn(async (url: string | URL) => {
    const request = new URL(String(url));
    if (request.pathname === "/backups/") {
      log.push("list");
      const prefix = request.searchParams.get("prefix") ?? "";
      const keys = Object.keys(stored).filter((key) => key.startsWith(prefix));
      const contents = keys.map(
        (key) => `<Contents><Key>${key}</Key></Contents>`,
      );
      return new Response(
        `<ListBucketResult>${contents.join("")}</ListBucketResult>`,
        {
          status: 200,
        },
      );
    }
    const key = decodeURIComponent(
      request.pathname.replace(/^\/backups\//, ""),
    );
    log.push(`get:${key}`);
    const body = stored[key];
    return body === undefined
      ? new Response("NoSuchKey", { status: 404 })
      : new Response(body, { status: 200 });
  });
  vi.stubGlobal("fetch", target);
  return target;
}

function scriptedRunner(log: string[]): Runner {
  return {
    run: async (command: string, args: readonly string[], options) => {
      if (command === "sops") {
        return {
          stdout: JSON.stringify({
            apiVersion: "v1",
            kind: "Secret",
            metadata: { name: "backup-write-read", namespace: "kore-backup" },
            type: "Opaque",
            stringData: READ_CREDENTIAL,
          }),
          stderr: "",
          code: 0,
        };
      }
      if (command === "age") {
        log.push("age");
        if (
          !options?.inputBytes?.equals(Buffer.from(CIPHER)) ||
          !args.includes(IDENTITY)
        ) {
          throw new Error("age: no identity matched the ciphertext");
        }
        return { stdout: "", stdoutBytes: PLAIN, stderr: "", code: 0 };
      }
      throw new Error(`unexpected command ${command} in the restore`);
    },
  };
}

function repository(
  features: Record<string, boolean>,
  sealKeyId: string | undefined = SEAL_KEY_ID,
): Repository {
  return {
    root: "/repo",
    environment: {
      name: "vps",
      provider: "managed",
      kubeContext: "kore-vps",
      features,
      backup: {
        target: {
          endpoint: "https://s3.example.com",
          bucket: "backups",
          region: "eu-west-1",
          pathStyle: true,
          kind: "off-host",
          credentials: { secret: "backup-write" },
        },
        retention: { daily: 14 },
        schedule: "02:00",
      },
    },
    openbaoSealKeyId: sealKeyId,
  } as unknown as Repository;
}

function scriptedAccess(
  log: string[],
  status: OpenBaoStatus = FRESH,
): OpenBaoRestoreAccess {
  return {
    status: async () => {
      log.push("status");
      return status;
    },
    restore: async (snapshot: Buffer) => {
      log.push(`restore:${snapshot.toString("utf8")}`);
    },
  };
}

function standardBucket(
  manifestText: string = manifest(),
): Record<string, string> {
  return {
    [OLDER]: CIPHER,
    [`${OLDER}.manifest.json`]: manifest(),
    [OBJECT]: CIPHER,
    [MANIFEST_KEY]: manifestText,
    [DATABASE_BACKUP]: CIPHER,
  };
}

test("the newest snapshot is checked, then OpenBao is seen fresh and unsealed, then the snapshot is decrypted on the controller, and restored last", async () => {
  const log: string[] = [];
  bucketOf(standardBucket(), log);
  const result = await restoreOpenBaoSnapshot(
    repository({ "openbao-snapshots": true }),
    scriptedRunner(log),
    OPTIONS,
    scriptedAccess(log),
  );
  expect(log).toEqual([
    `list`,
    `get:${MANIFEST_KEY}`,
    `get:${OBJECT}`,
    "status",
    "age",
    `restore:${PLAIN.toString("utf8")}`,
  ]);
  expect(result).toEqual({
    restored: true,
    source: "target",
    object: OBJECT,
    sha256: sha256(CIPHER),
    proven: false,
    unproven:
      "the restore into a self-initialised instance is proven only in the rebuild drill",
    rule: "apply no setup of an OpenBao store before the restore",
  });
});

test("a snapshot whose manifest names another seal key is refused before anything is decrypted", async () => {
  const log: string[] = [];
  bucketOf(standardBucket(manifest(OTHER_SEAL_KEY_ID)), log);
  await expect(
    restoreOpenBaoSnapshot(
      repository({ "openbao-snapshots": true }),
      scriptedRunner(log),
      OPTIONS,
      scriptedAccess(log),
    ),
  ).rejects.toThrow(
    new Error(
      `the snapshot ${OBJECT} was taken under seal key id "${OTHER_SEAL_KEY_ID}", and this OpenBao holds "${SEAL_KEY_ID}"; a restore works only with the same seal key, so nothing was decrypted. Pick a snapshot taken under the current seal key`,
    ),
  );
  expect(log).toEqual([`list`, `get:${MANIFEST_KEY}`, `get:${OBJECT}`]);
});

test("overwrite-data without --yes is refused before the target is read", async () => {
  const log: string[] = [];
  const target = bucketOf(standardBucket(), log);
  await expect(
    restoreOpenBaoSnapshot(
      repository({ "openbao-snapshots": true }),
      scriptedRunner(log),
      { ...OPTIONS, overwriteData: true },
      scriptedAccess(log),
    ),
  ).rejects.toThrow(
    new Error(
      "--overwrite-data replaces the existing OpenBao data and requires --yes. Nothing was read or decrypted.",
    ),
  );
  expect(log).toEqual([]);
  expect(target).not.toHaveBeenCalled();
});

test("a sealed OpenBao is refused before the snapshot is decrypted, so no plaintext is made", async () => {
  const log: string[] = [];
  bucketOf(standardBucket(), log);
  await expect(
    restoreOpenBaoSnapshot(
      repository({ "openbao-snapshots": true }),
      scriptedRunner(log),
      OPTIONS,
      scriptedAccess(log, { ...FRESH, sealed: true }),
    ),
  ).rejects.toThrow(
    new Error(
      "OpenBao is sealed, so nothing was restored. Wait until auto-unseal finishes, then rerun kore data openbao-restore.",
    ),
  );
  expect(log).toEqual([
    `list`,
    `get:${MANIFEST_KEY}`,
    `get:${OBJECT}`,
    "status",
  ]);
});

test("a populated OpenBao is refused without consent before the snapshot is decrypted, and nothing is restored", async () => {
  const log: string[] = [];
  bucketOf(standardBucket(), log);
  await expect(
    restoreOpenBaoSnapshot(
      repository({ "openbao-snapshots": true }),
      scriptedRunner(log),
      OPTIONS,
      scriptedAccess(log, { ...FRESH, populated: true }),
    ),
  ).rejects.toThrow(
    new Error(
      "OpenBao in vps holds data, and the restore targets a fresh instance, so nothing was restored. Repeat with --overwrite-data --yes to replace it.",
    ),
  );
  expect(log).toEqual([
    `list`,
    `get:${MANIFEST_KEY}`,
    `get:${OBJECT}`,
    "status",
  ]);
});

test("with openbao-snapshots off, the command refuses with the same output as before and reads nothing", async () => {
  const target = bucketOf(standardBucket(), []);
  const context = {
    command: "data",
    action: "openbao-restore",
    parsed: { positional: [], flags: new Map() },
    repository: repository({ "openbao-snapshots": false }),
    environmentName: "vps",
    runner: scriptedRunner([]),
    json: true,
    mutate: async (_label: string, work: (runner: Runner) => Promise<number>) =>
      await work(scriptedRunner([])),
  } as never;
  await expect(COMMANDS.get("data")!.run(context)).rejects.toThrow(
    new Error(FLAG_OFF_OUTPUT),
  );
  expect(target).not.toHaveBeenCalled();
});

test("with openbao-snapshots on, the real access refuses before the snapshot is decrypted, so the controller decrypts nothing", async () => {
  const log: string[] = [];
  bucketOf(standardBucket(), log);
  const context = {
    command: "data",
    action: "openbao-restore",
    parsed: { positional: [], flags: new Map([["identity", IDENTITY]]) },
    repository: repository({ "openbao-snapshots": true }),
    environmentName: "vps",
    runner: scriptedRunner(log),
    json: true,
    mutate: async (_label: string, work: (runner: Runner) => Promise<number>) =>
      await work(scriptedRunner(log)),
  } as never;
  await expect(COMMANDS.get("data")!.run(context)).rejects.toThrow(
    new Error(NO_REAL_ACCESS),
  );
  expect(log).toEqual([`list`, `get:${MANIFEST_KEY}`, `get:${OBJECT}`]);
});
