import { expect, test } from "vitest";
import type { Repository } from "../config/index.js";
import {
  checkOpenBaoRestore,
  newestOpenBaoSnapshot,
  openBaoRestoreAccess,
  openBaoRestoreNamespace,
  openBaoRestoreServiceAccount,
  requireFreshAndUnsealed,
  type OpenBaoRestoreOptions,
  type OpenBaoStatus,
} from "./restore-openbao-run.js";

const IDENTITY = "/keys/controller.txt";
const TARGET = {
  endpoint: "https://s3.example.com",
  bucket: "backups",
  region: "eu-west-1",
  pathStyle: true,
  kind: "off-host",
  credentials: { secret: "backup-write" },
};
const READY: OpenBaoStatus = {
  initialized: true,
  sealed: false,
  populated: false,
};
const BASE: OpenBaoRestoreOptions = {
  identity: IDENTITY,
  overwriteData: false,
  yes: false,
  inCluster: false,
  env: {},
};
const OPENBAO_OLDER = "vps/openbao/openbao/raft/2026-12-26T04-05-06Z.snap.age";
const OPENBAO_NEWER = "vps/openbao/openbao/raft/2026-12-27T04-05-06Z.snap.age";
const DATABASE_BACKUP =
  "vps/golden-path/pg-main/app/2026-12-28T04-05-06Z.sql.age";
const OTHER_OPENBAO = "vps/other/other/raft/2026-12-27T04-05-06Z.snap.age";

function repository(declared: boolean): Repository {
  return {
    root: "/repo",
    environment: {
      name: "vps",
      features: { "openbao-snapshots": true },
      ...(declared
        ? {
            backup: {
              target: TARGET,
              retention: { daily: 14 },
              schedule: "02:00",
            },
          }
        : {}),
    },
    openbaoSealKeyId: "kore-vps-static-seal-1",
  } as unknown as Repository;
}

const NO_TARGET =
  "no backup.target is declared for vps, so there is no OpenBao snapshot to restore; declare backup.target in the vps overlay. Nothing was read.";
const IN_CLUSTER =
  "kore data openbao-restore never runs from a job or a pod; run it from the controller's terminal, where the read credential is held. Nothing was read or decrypted.";
const OVERWRITE_WITHOUT_YES =
  "--overwrite-data replaces the existing OpenBao data and requires --yes. Nothing was read or decrypted.";
const NO_IDENTITY =
  "restore needs your age identity: pass --identity <path to your age key file> or set SOPS_AGE_KEY_FILE; Kore passes the path to age and never reads the key. Nothing was read or decrypted.";
const NO_SNAPSHOT =
  "the backup target holds no OpenBao snapshot for vps; nothing was read or decrypted. The daily OpenBao snapshot job writes one under vps/<namespace>/<cluster>/raft/, so wait for its first run, or check that the job is on.";
const TWO_OPENBAOS =
  "the backup target holds OpenBao snapshots of more than one OpenBao in vps (openbao/openbao, other/other); this command restores the newest snapshot of one OpenBao, so nothing was read or decrypted. Ask the owner which OpenBao to restore.";
const SEALED =
  "OpenBao is sealed, so nothing was restored. Wait until auto-unseal finishes, then rerun kore data openbao-restore.";
const NOT_INITIALISED =
  "OpenBao is not initialised, so nothing was restored. Wait until OpenBao initialises fresh on the rebuilt box, then rerun kore data openbao-restore.";
const POPULATED =
  "OpenBao in vps holds data, and the restore targets a fresh instance, so nothing was restored. Repeat with --overwrite-data --yes to replace it.";
const REAL_ACCESS_REFUSED =
  "the OpenBao snapshot restore cannot reach OpenBao yet: the Kubernetes login role of the ServiceAccount kore-backup-openbao-restore in namespace kore-backup is not on. That role must be on before the fresh OpenBao first starts. It needs its own login mount and update on one restore path. Nothing was written to OpenBao. Build that access behind the OpenBao restore interface, as part of Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660).";

test("refuses a restore when no backup target is declared, before anything is read", () => {
  expect(() => checkOpenBaoRestore(repository(false), BASE)).toThrow(
    new Error(NO_TARGET),
  );
});

test("refuses a restore run inside a cluster, since the read credential is held only on the controller", () => {
  expect(() =>
    checkOpenBaoRestore(repository(true), { ...BASE, inCluster: true }),
  ).toThrow(new Error(IN_CLUSTER));
});

test("refuses --overwrite-data without --yes, before anything is read", () => {
  expect(() =>
    checkOpenBaoRestore(repository(true), { ...BASE, overwriteData: true }),
  ).toThrow(new Error(OVERWRITE_WITHOUT_YES));
});

test("refuses a restore with no age identity named by --identity or SOPS_AGE_KEY_FILE", () => {
  expect(() =>
    checkOpenBaoRestore(repository(true), { ...BASE, identity: undefined }),
  ).toThrow(new Error(NO_IDENTITY));
});

test("names the identity given by --identity before the one in SOPS_AGE_KEY_FILE", () => {
  expect(
    checkOpenBaoRestore(repository(true), {
      ...BASE,
      env: { SOPS_AGE_KEY_FILE: "/keys/other.txt" },
    }),
  ).toBe(IDENTITY);
});

test("takes the identity in SOPS_AGE_KEY_FILE when --identity is not given", () => {
  expect(
    checkOpenBaoRestore(repository(true), {
      ...BASE,
      identity: undefined,
      env: { SOPS_AGE_KEY_FILE: "/keys/other.txt" },
    }),
  ).toBe("/keys/other.txt");
});

test("takes the newest OpenBao snapshot by its UTC stamp, and ignores database backups and manifests", () => {
  expect(
    newestOpenBaoSnapshot(
      [
        OPENBAO_OLDER,
        OPENBAO_NEWER,
        `${OPENBAO_NEWER}.manifest.json`,
        DATABASE_BACKUP,
      ],
      "vps",
    ),
  ).toBe(OPENBAO_NEWER);
});

test("refuses when the target holds no OpenBao snapshot, and says what to wait for", () => {
  expect(() => newestOpenBaoSnapshot([DATABASE_BACKUP], "vps")).toThrow(
    new Error(NO_SNAPSHOT),
  );
});

test("refuses when the target holds snapshots of two OpenBaos, and restores from neither", () => {
  expect(() =>
    newestOpenBaoSnapshot([OPENBAO_NEWER, OTHER_OPENBAO], "vps"),
  ).toThrow(new Error(TWO_OPENBAOS));
});

test("refuses a sealed OpenBao, before any restore", () => {
  expect(() =>
    requireFreshAndUnsealed({ ...READY, sealed: true }, "vps", BASE),
  ).toThrow(new Error(SEALED));
});

test("refuses an OpenBao that is not initialised yet", () => {
  expect(() =>
    requireFreshAndUnsealed({ ...READY, initialized: false }, "vps", BASE),
  ).toThrow(new Error(NOT_INITIALISED));
});

test("refuses a populated OpenBao without --overwrite-data and --yes", () => {
  expect(() =>
    requireFreshAndUnsealed({ ...READY, populated: true }, "vps", BASE),
  ).toThrow(new Error(POPULATED));
});

test("accepts a populated OpenBao when --overwrite-data and --yes are both given", () => {
  expect(() =>
    requireFreshAndUnsealed({ ...READY, populated: true }, "vps", {
      ...BASE,
      overwriteData: true,
      yes: true,
    }),
  ).not.toThrow();
});

test("accepts a fresh, initialised and unsealed OpenBao", () => {
  expect(() => requireFreshAndUnsealed(READY, "vps", BASE)).not.toThrow();
});

test("the restore role is one ServiceAccount, kore-backup-openbao-restore, in namespace kore-backup, each in one constant", () => {
  expect(openBaoRestoreServiceAccount).toBe("kore-backup-openbao-restore");
  expect(openBaoRestoreNamespace).toBe("kore-backup");
});

test("the real OpenBao access refuses to read its status, naming the missing right", async () => {
  await expect(openBaoRestoreAccess().status()).rejects.toThrow(
    new Error(REAL_ACCESS_REFUSED),
  );
});

test("the real OpenBao access refuses to restore, and writes nothing to OpenBao", async () => {
  await expect(
    openBaoRestoreAccess().restore(Buffer.from("snapshot bytes")),
  ).rejects.toThrow(new Error(REAL_ACCESS_REFUSED));
});
