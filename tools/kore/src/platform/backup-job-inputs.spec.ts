import { beforeEach, expect, test, vi } from "vitest";
import type {
  ApprovedImageManifest,
  BackupFacts,
  Environment,
  Repository,
} from "../config/index.js";
import { platformOwnedClaims } from "../config/index.js";
import { backupJobInputs } from "./backup-job-inputs.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  isAgeRecipient: (value: string) => value.startsWith("age1"),
  PLACEHOLDER_RECIPIENT: "AGE-RECIPIENT-MUST-BE-CONFIGURED",
  platformOwnedClaims: vi.fn(),
  serviceNamespace: (service: string, environment: string) =>
    `${service}--${environment}`,
}));

beforeEach(() => {
  vi.mocked(platformOwnedClaims).mockReturnValue([]);
});

const vpsRecipient =
  "age12mqechtl4xrs0mtl9ase7ayup36t8ad7f3ut85v7hgcnwm9f0p6sgg8hrx";
const recoveryRecipient =
  "age1q8yhuawfmjlqmtjq5mq3lulz3fru6u75323f0gdxfj4u4s80t95q9elfcf";
const digest =
  "f14a740bf3c4a4e461bd8fcbf73ecb7c6cd6318c55497a02d0522fbfe17fe448";
const image = `ghcr.io/corekraft/kore/kore-backup@sha256:${digest}`;
const declared = {
  schedule: "03:30",
  target: {
    endpoint: "https://s3.example.com",
    bucket: "kore-backups",
    region: "eu-west-1",
    pathStyle: true,
    kind: "off-host",
    credentials: { secret: "kore-backup-target" },
  },
};

const declaredTarget = {
  endpoint: "https://s3.example.com",
  bucket: "kore-backups",
  region: "eu-west-1",
  pathStyle: true,
  kind: "off-host",
};

const declaredFacts: BackupFacts = {
  targetKind: "interim",
  services: {
    leads: { hasData: true, backedUpDatabases: ["leads-db"] },
    shop: { hasData: false, backedUpDatabases: [] },
  },
};

function repository(options: {
  backup?: unknown;
  recipients?: string[] | undefined;
  images?: unknown[];
  backupFacts?: BackupFacts | undefined;
}): Pick<
  Repository,
  "catalog" | "environment" | "sopsRecipients" | "approved" | "backupFacts"
> {
  return {
    catalog: { components: [] } as unknown as Repository["catalog"],
    environment: {
      name: "vps",
      backup: "backup" in options ? options.backup : declared,
    } as unknown as Environment,
    sopsRecipients:
      "recipients" in options
        ? options.recipients
        : [vpsRecipient, recoveryRecipient],
    approved: {
      images: options.images ?? [
        { name: "kore-backup", image, component: "kore-postgresql-api" },
      ],
    } as unknown as ApprovedImageManifest,
    backupFacts: "backupFacts" in options ? options.backupFacts : declaredFacts,
  };
}

test("each job input comes from its declared source: schedule, credential Secret and target from the overlay, recipients from .sops.yaml, image from the approved kore-backup entry, databases from each service's backed-up list in the facts", () => {
  expect(backupJobInputs(repository({}))).toEqual({
    schedule: "03:30",
    credentialSecret: "kore-backup-target",
    recipients: [vpsRecipient, recoveryRecipient],
    image,
    target: declaredTarget,
    databases: [
      {
        service: "leads",
        database: "leads-db",
        namespace: "leads--vps",
        cluster: "leads-db",
        postgresDatabase: "app",
        host: "leads-db-dump.leads--vps.svc",
        user: "app_backup",
        passwordSecret: "leads-db-backup",
      },
    ],
  });
});

test("the job's target is the overlay's declared target, with its endpoint, bucket, region, path style and kind, and no credential or CA bundle, since the job reads its keys from its own Secret", () => {
  expect(backupJobInputs(repository({})).target).toEqual(declaredTarget);
});

test("a missing backup target is refused by name, since the job cannot reach a bucket it was never given", () => {
  expect(() =>
    backupJobInputs(repository({ backup: { schedule: "03:30" } })),
  ).toThrow("backup.target must be declared in the vps overlay");
});

test("each database names its claim namespace from its service, its cluster from the declared database name, and the PostgreSQL database, user, host and password Secret the dump reads", () => {
  const inputs = backupJobInputs(
    repository({
      backupFacts: {
        targetKind: "off-host",
        services: {
          orders: { hasData: true, backedUpDatabases: ["orders-db"] },
        },
      },
    }),
  );
  expect(inputs.databases).toEqual([
    {
      service: "orders",
      database: "orders-db",
      namespace: "orders--vps",
      cluster: "orders-db",
      postgresDatabase: "app",
      host: "orders-db-dump.orders--vps.svc",
      user: "app_backup",
      passwordSecret: "orders-db-backup",
    },
  ]);
});

test("the job's databases are every service's backed-up databases, as service and database pairs in the order the facts list them", () => {
  const inputs = backupJobInputs(
    repository({
      backupFacts: {
        targetKind: "off-host",
        services: {
          orders: {
            hasData: true,
            backedUpDatabases: ["orders-db", "ledger-db"],
          },
          leads: { hasData: true, backedUpDatabases: ["leads-db"] },
          shop: { hasData: false, backedUpDatabases: [] },
        },
      },
    }),
  );
  expect(
    inputs.databases.map(({ service, database }) => [service, database]),
  ).toEqual([
    ["orders", "orders-db"],
    ["orders", "ledger-db"],
    ["leads", "leads-db"],
  ]);
  expect(inputs.databases.map((entry) => entry.namespace)).toEqual([
    "orders--vps",
    "orders--vps",
    "leads--vps",
  ]);
});

test("a service with no data and no database list adds nothing to the job and is not refused, since it has nothing to dump", () => {
  const inputs = backupJobInputs(
    repository({
      backupFacts: {
        targetKind: "interim",
        services: { shop: { hasData: false } },
      },
    }),
  );
  expect(inputs.databases).toEqual([]);
});

test("a service with data and no database list is refused by name, since kore cannot tell which of its databases to dump", () => {
  expect(() =>
    backupJobInputs(
      repository({
        backupFacts: {
          targetKind: "interim",
          services: { leads: { hasData: true } },
        },
      }),
    ),
  ).toThrow(/leads[\s\S]*backed-up database list/);
});

test("facts that were never handed in are refused by name, so the job never runs with an empty database list", () => {
  expect(() => backupJobInputs(repository({ backupFacts: undefined }))).toThrow(
    "backupFacts",
  );
});

test("kore hands no CPU or memory to the job, since the platform-config chart values declare its resources", () => {
  const inputs = backupJobInputs(repository({}));
  expect(Object.keys(inputs)).not.toContain("resources");
});

test("the job's recipients keep the order .sops.yaml lists them in", () => {
  const inputs = backupJobInputs(
    repository({ recipients: [recoveryRecipient, vpsRecipient] }),
  );
  expect(inputs.recipients).toEqual([recoveryRecipient, vpsRecipient]);
});

test("a missing schedule is refused by name, and so is a schedule that is not HH:MM", () => {
  expect(() =>
    backupJobInputs(
      repository({ backup: { ...declared, schedule: undefined } }),
    ),
  ).toThrow("backup.schedule");
  expect(() =>
    backupJobInputs(repository({ backup: { ...declared, schedule: "3am" } })),
  ).toThrow("backup.schedule");
});

test("a missing credential Secret name is refused by name", () => {
  expect(() =>
    backupJobInputs(repository({ backup: { schedule: "03:30", target: {} } })),
  ).toThrow("backup.target.credentials.secret");
});

test("fewer than two public recipients is refused by name, since a backup needs the vps and the recovery recipient", () => {
  expect(() =>
    backupJobInputs(repository({ recipients: [vpsRecipient] })),
  ).toThrow("recovery recipient");
});

test("a placeholder recipient, or one that is not an age public key, is refused by name", () => {
  expect(() =>
    backupJobInputs(
      repository({
        recipients: ["AGE-RECIPIENT-MUST-BE-CONFIGURED", recoveryRecipient],
      }),
    ),
  ).toThrow("recipients");
  expect(() =>
    backupJobInputs(
      repository({ recipients: ["not-a-key", recoveryRecipient] }),
    ),
  ).toThrow("recipients");
});

test("two identical recipients are refused, since the recovery recipient must differ from the vps one", () => {
  expect(() =>
    backupJobInputs(repository({ recipients: [vpsRecipient, vpsRecipient] })),
  ).toThrow("list the same recipient twice");
});

test("a kore-backup image the approved list does not carry is refused by name", () => {
  expect(() => backupJobInputs(repository({ images: [] }))).toThrow(
    "kore-backup",
  );
});

test("a kore-backup image that is not pinned by digest is refused by name, since the job runs by signed digest", () => {
  expect(() =>
    backupJobInputs(
      repository({
        images: [
          {
            name: "kore-backup",
            image: "ghcr.io/corekraft/kore/kore-backup:v0.26.0",
            component: "kore-postgresql-api",
          },
        ],
      }),
    ),
  ).toThrow("digest");
});

test("a platform-owned database is handed to the job after the services' databases, with its claim namespace, its dump host and its password Secret", () => {
  vi.mocked(platformOwnedClaims).mockReturnValue([
    { service: "keycloak", cluster: "keycloak-db", namespace: "keycloak" },
  ]);
  expect(backupJobInputs(repository({})).databases).toEqual([
    {
      service: "leads",
      database: "leads-db",
      namespace: "leads--vps",
      cluster: "leads-db",
      postgresDatabase: "app",
      host: "leads-db-dump.leads--vps.svc",
      user: "app_backup",
      passwordSecret: "leads-db-backup",
    },
    {
      service: "keycloak",
      database: "keycloak-db",
      namespace: "keycloak",
      cluster: "keycloak-db",
      postgresDatabase: "app",
      host: "keycloak-db-dump.keycloak.svc",
      user: "app_backup",
      passwordSecret: "keycloak-db-backup",
    },
  ]);
  expect(platformOwnedClaims).toHaveBeenCalledWith(
    expect.objectContaining({
      environment: expect.objectContaining({ name: "vps" }),
    }),
    ["leads-db"],
  );
});

test("every missing input is named in one refusal, so one fix clears them all", () => {
  expect(() =>
    backupJobInputs(
      repository({ backup: undefined, recipients: [], images: [] }),
    ),
  ).toThrow(
    /backup\.schedule[\s\S]*backup\.target\.credentials\.secret[\s\S]*recipients[\s\S]*kore-backup/,
  );
});
