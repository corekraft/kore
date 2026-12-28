import { expect, test } from "vitest";
import { MANIFEST_SUFFIX } from "./export-manifest.js";
import {
  backupObject,
  backupStamp,
  ledgerObject,
  openbaoSnapshotObject,
  parseBackupObject,
  parseOpenBaoSnapshotObject,
  serviceBackupObject,
} from "./backup-layout.js";

const target = {
  environment: "vps",
  namespace: "golden-path",
  cluster: "pg-main",
  database: "app",
};

test("the stamp is the UTC creation time with no fraction and no colons, so it is a plain object name", () => {
  expect(backupStamp(new Date("2026-11-23T04:05:06.789Z"))).toBe(
    "2026-11-23T04-05-06Z",
  );
});

test("an object lives under one prefix per environment, namespace, cluster and database", () => {
  expect(backupObject(target, "2026-11-23T04-05-06Z").object).toBe(
    "vps/golden-path/pg-main/app/2026-11-23T04-05-06Z.sql.age",
  );
});

test("the artifact's file name is the object's last segment, which is what its manifest names", () => {
  expect(backupObject(target, "2026-11-23T04-05-06Z").file).toBe(
    "2026-11-23T04-05-06Z.sql.age",
  );
});

test("the manifest sits beside its object under the export manifest suffix", () => {
  const { object, manifest } = backupObject(target, "2026-11-23T04-05-06Z");
  expect(MANIFEST_SUFFIX).toBe(".manifest.json");
  expect(manifest).toBe(`${object}${MANIFEST_SUFFIX}`);
  expect(manifest).toBe(
    "vps/golden-path/pg-main/app/2026-11-23T04-05-06Z.sql.age.manifest.json",
  );
});

test("a name that could leave its prefix is refused, and the message names the field", () => {
  expect(() =>
    backupObject({ ...target, namespace: "../other" }, "2026-11-23T04-05-06Z"),
  ).toThrow(
    'invalid backup name "../other" for namespace: use lower-case letters, digits, "-" or "_", starting with a letter or digit',
  );
});

test("an empty name is refused rather than becoming an empty path segment", () => {
  expect(() =>
    backupObject({ ...target, database: "" }, "2026-11-23T04-05-06Z"),
  ).toThrow('invalid backup name "" for database');
});

test("a stage ledger copy lives under its own prefix in the environment, beside the databases and never among them", () => {
  expect(ledgerObject("vps", "2026-11-23T04-05-06Z")).toEqual({
    object: "vps/stage-ledger/2026-11-23T04-05-06Z.jsonl.age",
    file: "2026-11-23T04-05-06Z.jsonl.age",
    manifest: "vps/stage-ledger/2026-11-23T04-05-06Z.jsonl.age.manifest.json",
  });
});

test("a stage ledger copy refuses an environment name that could leave its prefix", () => {
  expect(() => ledgerObject("../vps", "2026-11-23T04-05-06Z")).toThrow(
    'invalid backup name "../vps" for environment: use lower-case letters, digits, "-" or "_", starting with a letter or digit',
  );
});

test("a key the target holds reads back into its parts, with the object and manifest names beside it", () => {
  const key = "vps/golden-path/pg-main/app/2026-11-23T04-05-06Z.sql.age";
  expect(parseBackupObject(key, "vps")).toEqual({
    ...target,
    file: "2026-11-23T04-05-06Z.sql.age",
    object: key,
    manifest: `${key}${MANIFEST_SUFFIX}`,
  });
});

test("a key that backupObject could not have written is refused before anything is read", () => {
  const refused = [
    "prod/golden-path/pg-main/app/2026-11-23T04-05-06Z.sql.age",
    "vps/golden-path/pg-main/app/latest.sql.age",
    "vps/golden-path/pg-main/app/2026-11-23T04-05-06Z.sql",
    "vps/golden-path/pg-main/2026-11-23T04-05-06Z.sql.age",
    "vps/golden-path/pg-main/app/../2026-11-23T04-05-06Z.sql.age",
  ];
  for (const key of refused) {
    expect(() => parseBackupObject(key, "vps")).toThrow(
      `"${key}" is not an object the vps backup target holds; use the key the backup printed, <environment>/<namespace>/<cluster>/<database>/<UTC timestamp>.sql.age`,
    );
  }
});

const snapshotTarget = {
  environment: "vps",
  namespace: "openbao",
  cluster: "openbao",
  database: "raft",
};
const snapshotKey = "vps/openbao/openbao/raft/2026-11-23T04-05-06Z.snap.age";

test("an OpenBao snapshot lives under the raft database of its cluster and ends in .snap.age", () => {
  expect(openbaoSnapshotObject(snapshotTarget, "2026-11-23T04-05-06Z")).toEqual(
    {
      object: snapshotKey,
      file: "2026-11-23T04-05-06Z.snap.age",
      manifest: `${snapshotKey}${MANIFEST_SUFFIX}`,
    },
  );
});

test("a database restore refuses a key that names an OpenBao snapshot, and says what the snapshot is", () => {
  expect(() => parseBackupObject(snapshotKey, "vps")).toThrow(
    `"${snapshotKey}" is an OpenBao snapshot, not a database backup: no database is restored from it, and nothing was read or decrypted. The restore of an OpenBao snapshot is not built yet, so pass --from a database backup key that ends in .sql.age. Its build is tracked by [Restore an OpenBao snapshot from the controller into a fresh instance](https://github.com/corekraft/kore/issues/1660)`,
  );
});

test("an OpenBao snapshot key reads back into its parts, and a database key is refused by the snapshot parser", () => {
  expect(parseOpenBaoSnapshotObject(snapshotKey, "vps")).toEqual({
    ...snapshotTarget,
    file: "2026-11-23T04-05-06Z.snap.age",
    object: snapshotKey,
    manifest: `${snapshotKey}${MANIFEST_SUFFIX}`,
  });
  const database = "vps/golden-path/pg-main/app/2026-11-23T04-05-06Z.sql.age";
  expect(() => parseOpenBaoSnapshotObject(database, "vps")).toThrow(
    `"${database}" is not an OpenBao snapshot the vps backup target holds; use the key the snapshot job printed, <environment>/<namespace>/<cluster>/raft/<UTC timestamp>.snap.age`,
  );
});

const serviceTarget = {
  organization: "corekraft",
  suborganization: "platform",
  service: "flagger",
  environment: "nonprod",
  database: "flag-service-db",
};
const serviceKey =
  "corekraft/platform/svc/flagger/environment=nonprod/database=flag-service-db/date=2026-11-23/2026-11-23T04-05-06Z.sql.age";

test("a backup with a service path lives under its organization, suborganization and service, then under Hive partitions that end in the UTC day", () => {
  expect(serviceBackupObject(serviceTarget, "2026-11-23T04-05-06Z")).toEqual({
    object: serviceKey,
    file: "2026-11-23T04-05-06Z.sql.age",
    manifest: `${serviceKey}${MANIFEST_SUFFIX}`,
  });
});

test("a service path refuses a part that could leave its prefix or add a partition, and names the part", () => {
  for (const [label, value] of [
    ["organization", "../other"],
    ["suborganization", ""],
    ["service", "a/b"],
    ["database", "x=y"],
  ] as const) {
    expect(() =>
      serviceBackupObject(
        { ...serviceTarget, [label]: value },
        "2026-11-23T04-05-06Z",
      ),
    ).toThrow(`invalid backup name "${value}" for ${label}`);
  }
});

test("a key with a service path reads back into its parts", () => {
  expect(parseBackupObject(serviceKey, "nonprod")).toEqual({
    ...serviceTarget,
    file: "2026-11-23T04-05-06Z.sql.age",
    object: serviceKey,
    manifest: `${serviceKey}${MANIFEST_SUFFIX}`,
  });
});

test("a service path key of another environment, another day than its file, or another shape is refused, and the message names both layouts", () => {
  const refused = [
    serviceKey.replace("environment=nonprod", "environment=prod"),
    serviceKey.replace("date=2026-11-23", "date=2026-11-22"),
    serviceKey.replace("/svc/", "/app/"),
    serviceKey.replace("database=", "db="),
    serviceKey.replace("corekraft/", "../"),
    `${serviceKey}/more`,
  ];
  for (const key of refused) {
    expect(() => parseBackupObject(key, "nonprod")).toThrow(
      "<organization>/<suborganization>/svc/<service>/environment=<environment>/database=<database>/date=<YYYY-MM-DD>/<UTC timestamp>.sql.age",
    );
  }
});
