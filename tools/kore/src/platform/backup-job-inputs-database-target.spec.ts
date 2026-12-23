import { beforeEach, expect, test, vi } from "vitest";
import { platformOwnedClaims, type Repository } from "../config/index.js";
import { backupJobInputs } from "./backup-job-inputs.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  platformOwnedClaims: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(platformOwnedClaims).mockReturnValue([]);
});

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

function repository(databaseTargets?: unknown[]): Repository {
  return {
    catalog: { components: [] },
    environment: {
      name: "nonprod",
      features: {},
      backup: {
        schedule: "03:30",
        target: {
          endpoint: "https://s3.example.com",
          bucket: "kore-backups",
          region: "auto",
          pathStyle: true,
          kind: "off-host",
          credentials: { secret: "backup-write" },
        },
        databaseTargets,
      },
    },
    sopsRecipients: [
      "age12mqechtl4xrs0mtl9ase7ayup36t8ad7f3ut85v7hgcnwm9f0p6sgg8hrx",
      "age1q8yhuawfmjlqmtjq5mq3lulz3fru6u75323f0gdxfj4u4s80t95q9elfcf",
    ],
    approved: {
      images: [
        {
          name: "kore-backup",
          image: `registry.example/kore-backup@sha256:${"0".repeat(64)}`,
        },
      ],
    },
    backupFacts: {
      targetKind: "off-host",
      services: {
        "flag-service": {
          hasData: true,
          backedUpDatabases: ["flag-service-db"],
        },
        leads: { hasData: true, backedUpDatabases: ["leads-db"] },
      },
    },
  } as unknown as Repository;
}

test("the declared database carries its bucket, the name of its credential Secret and its path, and the other databases carry none of them", () => {
  const { databases, target } = backupJobInputs(repository([FLAGGER]));
  expect(databases[0]).toMatchObject({
    cluster: "flag-service-db",
    bucket: "kore-flagger-backups",
    credentialSecret: "flagger-backup-write",
    servicePath: FLAGGER.servicePath,
  });
  expect(JSON.stringify(databases[1])).not.toMatch(
    /bucket|credentialSecret|servicePath/,
  );
  expect(target.bucket).toBe("kore-backups");
});

test("with no database target the inputs are the same bytes as before the field existed", () => {
  const text = JSON.stringify(backupJobInputs(repository()));
  expect(text).not.toMatch(/servicePath|flagger/);
  expect(JSON.stringify(backupJobInputs(repository([])))).toBe(text);
});

test("a target for a database that the job does not back up is refused by name, so a typing error does not send a backup to the shared bucket", () => {
  expect(() =>
    backupJobInputs(repository([{ ...FLAGGER, database: "flagger-db" }])),
  ).toThrow(
    "backup.databaseTargets names flagger-db, which the nonprod backup job does not back up: use one of flag-service-db, leads-db, set backup: true on the database, or remove the entry",
  );
});

test("a declaration that validation refuses is refused here too", () => {
  expect(() => backupJobInputs(repository([FLAGGER, FLAGGER]))).toThrow(
    "backup.databaseTargets names flag-service-db twice",
  );
});

test("a target whose database name two services share is refused, since the path holds no namespace and their backups would mix", () => {
  const shared = repository([FLAGGER]);
  shared.backupFacts!.services["leads"]!.backedUpDatabases = [
    "flag-service-db",
  ];
  expect(() => backupJobInputs(shared)).toThrow(
    "backup.databaseTargets names flag-service-db, which 2 databases of the nonprod backup job share (flag-service--nonprod, leads--nonprod)",
  );
});

test("a credential Secret with the name of another database's password copy is refused, since one would overwrite the other in the backup namespace", () => {
  expect(() =>
    backupJobInputs(
      repository([{ ...FLAGGER, credentials: { secret: "leads-db-backup" } }]),
    ),
  ).toThrow(
    "backup.databaseTargets gives flag-service-db the Secret leads-db-backup, which is the password copy of leads-db",
  );
});
