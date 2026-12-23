import { expect, test } from "vitest";
import type { Repository } from "../config/index.js";
import { checkTargetRestore } from "./restore-target-checks.js";

const FILE = "2026-12-23T04-05-06Z.sql.age";
const PARTITIONS = `environment=nonprod/database=flag-service-db/date=2026-12-23/${FILE}`;
const TARGET = {
  endpoint: "https://s3.example.com",
  bucket: "kore-backups",
  region: "auto",
  pathStyle: true,
  kind: "off-host",
  credentials: { secret: "backup-write" },
};
const FLAGGER = {
  database: "flag-service-db",
  bucket: "kore-flagger-backups",
  credentials: { secret: "flagger-backup-write" },
  servicePath: {
    organization: "corekraft",
    suborganization: "platform",
    service: "flagger",
  },
};

function targetOf(from: string, databaseTargets?: unknown[]) {
  const repository = {
    root: "/repo",
    environment: {
      name: "nonprod",
      features: { "database-backups": true },
      backup: { target: TARGET, databaseTargets },
    },
  } as unknown as Repository;
  return checkTargetRestore(repository, {
    from,
    identity: "/keys/controller.txt",
    overwriteData: false,
    yes: false,
    inCluster: false,
    env: {},
  }).target;
}

test("a backup under a service path is read from the bucket that the overlay gives its database, with that bucket's credential", () => {
  expect(
    targetOf(`corekraft/platform/svc/flagger/${PARTITIONS}`, [FLAGGER]),
  ).toEqual({
    ...TARGET,
    bucket: "kore-flagger-backups",
    credentials: { secret: "flagger-backup-write" },
  });
});

test("a backup under the shared path is read from the shared bucket, also when its database now has its own target", () => {
  expect(
    targetOf(`nonprod/flag-service--nonprod/flag-service-db/app/${FILE}`, [
      FLAGGER,
    ]),
  ).toEqual(TARGET);
});

test("a service path that no database target declares is refused, since its bucket is unknown and the shared one never holds it", () => {
  for (const from of [
    `corekraft/platform/svc/other/${PARTITIONS}`,
    `corekraft/platform/svc/flagger/${PARTITIONS.replace("flag-service-db", "other-db")}`,
  ]) {
    expect(() => targetOf(from, [FLAGGER])).toThrow(
      /no backup\.databaseTargets entry in the nonprod overlay names .*so its bucket is unknown; .*nothing was read, decrypted or written/,
    );
  }
  expect(() =>
    targetOf(`corekraft/platform/svc/flagger/${PARTITIONS}`),
  ).toThrow("so its bucket is unknown");
});
