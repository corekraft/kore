import { expect, test, vi } from "vitest";
import { featureEnabled, type Repository } from "../config/index.js";
import { parseBackupObject } from "./backup-layout.js";
import type { BackupManifest } from "./backup-manifest.js";
import {
  assertManifestDescribes,
  checkTargetRestore,
  type TargetRestoreOptions,
} from "./restore-target-checks.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));
vi.mock("./backup-layout.js", async (importOriginal) => ({
  ...(await importOriginal()),
  parseBackupObject: vi.fn(),
}));

const OBJECT = "vps/golden-path/pg-main/app/2026-11-23T04-05-06Z.sql.age";
const LINK =
  '"A database with its own backup target has no allowed key source" (https://github.com/corekraft/kore/issues/8927)';
const PARSED = {
  environment: "vps",
  namespace: "golden-path",
  cluster: "pg-main",
  database: "app",
  file: "2026-11-23T04-05-06Z.sql.age",
  object: OBJECT,
  manifest: `${OBJECT}.manifest.json`,
};
const TARGET = {
  endpoint: "https://s3.example.com",
  bucket: "backups",
  region: "eu-west-1",
  pathStyle: true,
  kind: "interim",
  credentials: { secret: "backup-write" },
};

function repository(backup: boolean = true): Repository {
  return {
    root: "/repo",
    environment: {
      name: "vps",
      ...(backup ? { backup: { target: TARGET } } : {}),
    },
  } as unknown as Repository;
}

function options(
  overrides: Partial<TargetRestoreOptions> = {},
): TargetRestoreOptions {
  return {
    from: OBJECT,
    identity: "/keys/controller.txt",
    overwriteData: false,
    yes: false,
    inCluster: false,
    env: {},
    ...overrides,
  };
}

function enabled(): void {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(parseBackupObject).mockReturnValue(PARSED);
}

test("a restore with no backup target declared is refused, naming the overlay to declare it in", () => {
  enabled();
  expect(() => checkTargetRestore(repository(false), options())).toThrow(
    "no backup.target is declared for vps, so there is no backup to restore; declare backup.target in the vps overlay (ADR 0155)",
  );
});

test("a restore with database-backups off reads nothing, and says so", () => {
  enabled();
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(() => checkTargetRestore(repository(), options())).toThrow(
    "database-backups is off in vps; restore from the backup target runs only where that flag is on, so nothing was read, decrypted or written (ADR 0155)",
  );
  expect(parseBackupObject).not.toHaveBeenCalled();
});

test("a restore from a job or a pod is refused before the key is read", () => {
  enabled();
  expect(() =>
    checkTargetRestore(repository(), options({ inCluster: true })),
  ).toThrow(
    "kore data restore from the backup target never runs from a job or a pod",
  );
  expect(parseBackupObject).not.toHaveBeenCalled();
});

test("a scratch name that is not a plain database name is refused", () => {
  enabled();
  expect(() =>
    checkTargetRestore(repository(), options({ into: "app drill" })),
  ).toThrow('--into "app drill" is not a database name');
});

test("a scratch name that is the live database the backup belongs to is refused, naming a different scratch name or dropping --into", () => {
  enabled();
  expect(() =>
    checkTargetRestore(repository(), options({ into: "app" })),
  ).toThrow(
    '--into "app" names the live database app, which CloudNativePG owns: pass a different scratch name, or drop --into to restore into app itself; nothing was read, decrypted or written',
  );
});

test("--overwrite-data without --yes is refused", () => {
  enabled();
  expect(() =>
    checkTargetRestore(repository(), options({ overwriteData: true })),
  ).toThrow(
    "--overwrite-data replaces the existing database and requires --yes",
  );
});

test("a restore with no identity names the two ways to give one, and reads no key", () => {
  enabled();
  expect(() =>
    checkTargetRestore(repository(), options({ identity: undefined, env: {} })),
  ).toThrow("restore needs your age identity");
});

test("the identity falls back to SOPS_AGE_KEY_FILE, and the checked restore names its object and target", () => {
  enabled();
  const checked = checkTargetRestore(
    repository(),
    options({
      identity: undefined,
      env: { SOPS_AGE_KEY_FILE: "/keys/sops.txt" },
    }),
  );
  expect(checked).toEqual({
    object: PARSED,
    identity: "/keys/sops.txt",
    target: TARGET,
  });
});

function manifestFor(overrides: Partial<BackupManifest> = {}): BackupManifest {
  return {
    version: 1,
    environment: "vps",
    createdAt: "2026-11-23T04:05:06.000Z",
    recipient: "age1vps",
    contents: {
      kind: "cnpg-database",
      namespace: "golden-path",
      cluster: "pg-main",
      database: "app",
      format: "pg_dump-plain",
    },
    artifact: {
      file: "2026-11-23T04-05-06Z.sql.age",
      sha256: "digest",
      bytes: 10,
    },
    target: { kind: "interim" },
    recipients: ["age1vps"],
    dump: { tool: "pg_dump", version: "18.1", postgresMajor: 17 },
    ...overrides,
  };
}

test("a manifest that names the object it was fetched beside is accepted", () => {
  expect(() => assertManifestDescribes(manifestFor(), PARSED)).not.toThrow();
});

test("a manifest that names another environment, file, cluster or database is refused before anything is decrypted", () => {
  const object = PARSED;
  const other = [
    manifestFor({ environment: "prod" }),
    manifestFor({
      artifact: { file: "other.sql.age", sha256: "d", bytes: 1 },
    }),
    manifestFor({
      contents: { ...manifestFor().contents, cluster: "pg-other" },
    }),
    manifestFor({
      contents: { ...manifestFor().contents, database: "other" },
    }),
  ];
  for (const manifest of other) {
    expect(() => assertManifestDescribes(manifest, object)).toThrow(
      `the manifest at ${PARSED.manifest} does not describe ${OBJECT}; nothing was decrypted. Pass the object key of a backup whose manifest matches it: the backup job writes each manifest beside its object under the same name`,
    );
  }
});

const SERVICE_OBJECT = {
  organization: "corekraft",
  suborganization: "platform",
  service: "flagger",
  environment: "nonprod",
  database: "flag-service-db",
  file: "2026-11-23T04-05-06Z.sql.age",
  object: "service-key",
  manifest: "service-key.manifest.json",
};

function serviceManifest(cluster: string): BackupManifest {
  return {
    environment: "nonprod",
    artifact: { file: SERVICE_OBJECT.file },
    contents: { namespace: "flag-service--nonprod", cluster, database: "app" },
  } as unknown as BackupManifest;
}

test("a manifest beside a service path describes the object when its cluster is the database that the path names", () => {
  expect(() =>
    assertManifestDescribes(serviceManifest("flag-service-db"), SERVICE_OBJECT),
  ).not.toThrow();
});

test("a manifest of another database beside a service path is refused", () => {
  expect(() =>
    assertManifestDescribes(serviceManifest("other-db"), SERVICE_OBJECT),
  ).toThrow(
    "the manifest at service-key.manifest.json does not describe service-key",
  );
});

test("a service path is refused, naming the ticket that refuses an own backup target, even when --into names its cluster, before any identity is read", () => {
  enabled();
  vi.mocked(parseBackupObject).mockReturnValue(SERVICE_OBJECT);
  const declaring = {
    environment: {
      name: "nonprod",
      backup: {
        target: TARGET,
        databaseTargets: [
          {
            database: "flag-service-db",
            bucket: "kore-flagger-backups",
            credentials: { secret: "flagger-backup-write" },
            servicePath: {
              organization: "corekraft",
              suborganization: "platform",
              service: "flagger",
            },
          },
        ],
      },
    },
  } as unknown as Repository;
  expect(() =>
    checkTargetRestore(
      declaring,
      options({ into: "flag-service-db", identity: undefined, env: {} }),
    ),
  ).toThrow(LINK);
});
