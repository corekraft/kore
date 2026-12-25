import { expect, test } from "vitest";
import type { Repository } from "../config/index.js";
import { checkTargetRestore } from "./restore-target-checks.js";

const FILE = "2026-12-23T04-05-06Z.sql.age";
const LINK =
  '"A database with its own backup target has no allowed key source" (https://github.com/corekraft/kore/issues/8927)';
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

test("a backup under a service path is refused, naming the ticket that refuses an own backup target, when its database has an own target", () => {
  expect(() =>
    targetOf(`corekraft/platform/svc/flagger/${PARTITIONS}`, [FLAGGER]),
  ).toThrow(LINK);
});

test("the restore refusal of a service path says nobody restores under it, and names the shared key form", () => {
  expect(() =>
    targetOf(`corekraft/platform/svc/flagger/${PARTITIONS}`, [FLAGGER]),
  ).toThrow(
    "only an own backup target writes a service path, and validation refuses own backup targets for good",
  );
  expect(() =>
    targetOf(`corekraft/platform/svc/flagger/${PARTITIONS}`, [FLAGGER]),
  ).toThrow(
    "pass --from a key of that target, if one exists, in the form <environment>/<namespace>/<cluster>/<database>/<UTC timestamp>.sql.age",
  );
});

test("a restore of a service path refuses before the identity is read, so no key of the own target is touched", () => {
  const repository = {
    root: "/repo",
    environment: {
      name: "nonprod",
      features: { "database-backups": true },
      backup: { target: TARGET, databaseTargets: [FLAGGER] },
    },
  } as unknown as Repository;
  expect(() =>
    checkTargetRestore(repository, {
      from: `corekraft/platform/svc/flagger/${PARTITIONS}`,
      overwriteData: false,
      yes: false,
      inCluster: false,
      env: {},
    }),
  ).toThrow(LINK);
});

test("a backup under the shared path is read from the shared bucket, also when its database now has its own target", () => {
  expect(
    targetOf(`nonprod/flag-service--nonprod/flag-service-db/app/${FILE}`, [
      FLAGGER,
    ]),
  ).toEqual(TARGET);
});

test("a service path is refused, naming the ticket that refuses an own backup target, whether or not a database target declares it, and the shared target never holds it", () => {
  for (const from of [
    `corekraft/platform/svc/other/${PARTITIONS}`,
    `corekraft/platform/svc/flagger/${PARTITIONS.replace("flag-service-db", "other-db")}`,
    `corekraft/platform/svc/flagger/${PARTITIONS}`,
  ]) {
    expect(() => targetOf(from, [FLAGGER])).toThrow(LINK);
  }
  expect(() =>
    targetOf(`corekraft/platform/svc/flagger/${PARTITIONS}`),
  ).toThrow(LINK);
});
