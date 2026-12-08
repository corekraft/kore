import { beforeEach, expect, test, vi } from "vitest";
import type { BackupFacts, Component, Repository } from "../config/index.js";
import { platformOwnedClaims } from "../config/index.js";
import { backupCopyDocuments } from "../security/index.js";
import { backupJobInputs } from "./backup-job-inputs.js";
import {
  backupFactsHelmArgs,
  backupFactsValueText,
} from "./backup-facts-values.js";

vi.mock("./backup-job-inputs.js", () => ({ backupJobInputs: vi.fn() }));
vi.mock("../security/index.js", () => ({ backupCopyDocuments: vi.fn() }));
vi.mock("../config/index.js", () => ({
  databaseBackupsFlag: "database-backups",
  platformOwnedClaims: vi.fn(() => []),
  serviceNamespace: vi.fn(
    (service: string, environment: string) => `${service}--${environment}`,
  ),
}));

const facts: BackupFacts = {
  targetKind: "interim",
  services: { leads: { hasData: true } },
};

const jobInputs = {
  schedule: "03:30",
  credentialSecret: "kore-backup-target",
  recipients: ["age1vps", "age1recovery"],
  image: "ghcr.io/corekraft/kore/kore-backup@sha256:abc",
  target: {
    endpoint: "https://s3.example.com",
    bucket: "kore-backups",
    region: "eu-west-1",
    pathStyle: true,
    kind: "off-host" as const,
  },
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
};

const copyDocuments = [{ kind: "ServiceAccount" }];

const platformConfig = { name: "kore-platform-config" } as Component;
const other = { name: "kore-platform-backstage" } as Component;

function repository(backupFacts?: BackupFacts): Repository {
  return {
    backupFacts,
    environment: {
      name: "vps",
      features: { "database-backups": true },
    },
  } as unknown as Repository;
}

beforeEach(() => {
  vi.mocked(backupJobInputs).mockReset();
  vi.mocked(backupJobInputs).mockReturnValue(jobInputs);
  vi.mocked(backupCopyDocuments).mockReset();
  vi.mocked(backupCopyDocuments).mockReturnValue(copyDocuments);
  vi.mocked(platformOwnedClaims).mockReset();
  vi.mocked(platformOwnedClaims).mockReturnValue([]);
});

test("the chart takes the facts, the job's inputs and the copy documents as one values document, only for kore-platform-config while the facts are loaded", () => {
  expect(backupFactsValueText(repository(facts), platformConfig)).toBe(
    JSON.stringify({
      backupFacts: facts,
      backupJob: jobInputs,
      backupCopyDocuments: copyDocuments,
    }),
  );
});

test("no values document is handed to any other component, or while no facts are loaded", () => {
  expect(backupFactsValueText(repository(facts), other)).toBeUndefined();
  expect(backupFactsValueText(repository(), platformConfig)).toBeUndefined();
});

test("with database-backups off, facts handed in still hand nothing to the job or the copy, and neither is read", () => {
  const off = {
    ...repository(facts),
    environment: { name: "vps", features: { "database-backups": false } },
  } as unknown as Repository;
  expect(backupFactsValueText(off, platformConfig)).toBeUndefined();
  expect(backupFactsHelmArgs(off, platformConfig)).toEqual([]);
  expect(backupJobInputs).not.toHaveBeenCalled();
  expect(backupCopyDocuments).not.toHaveBeenCalled();
});

test("the job's inputs are not read while database-backups is off, so no input is refused and no values are handed", () => {
  backupFactsValueText(repository(), platformConfig);
  backupFactsHelmArgs(repository(), platformConfig);
  backupFactsHelmArgs(repository(facts), other);
  expect(backupJobInputs).not.toHaveBeenCalled();
});

test("a job input that is refused stops the hand-off, and the refusal names the input", () => {
  vi.mocked(backupJobInputs).mockImplementation(() => {
    throw new Error("backup.schedule is missing");
  });
  expect(() => backupFactsValueText(repository(facts), platformConfig)).toThrow(
    "backup.schedule",
  );
  expect(() => backupFactsHelmArgs(repository(facts), platformConfig)).toThrow(
    "backup.schedule",
  );
});

test("the copy documents are the stub's output for every backed-up database of every service, each in its service's claim namespace, in service order", () => {
  const backedUp: BackupFacts = {
    targetKind: "interim",
    services: {
      leads: { hasData: true, backedUpDatabases: ["leads-db"] },
      shop: { hasData: false, backedUpDatabases: ["shop-db", "cache-db"] },
      reports: { hasData: false, backedUpDatabases: [] },
    },
  };
  const environment = { name: "vps", features: { "database-backups": true } };
  backupFactsValueText(repository(backedUp), platformConfig);
  expect(backupCopyDocuments).toHaveBeenCalledWith(environment, [
    { database: "leads-db", claimNamespace: "leads--vps" },
    { database: "shop-db", claimNamespace: "shop--vps" },
    { database: "cache-db", claimNamespace: "shop--vps" },
  ]);
});

test("a service with no backed-up database list contributes no copy, and a stub refusal stops the hand-off naming the refusal", () => {
  backupFactsValueText(repository(facts), platformConfig);
  expect(backupCopyDocuments).toHaveBeenCalledWith(expect.anything(), []);
  vi.mocked(backupCopyDocuments).mockImplementation(() => {
    throw new Error(
      'two backed-up databases are named "orders"; each database needs its own copy in kore-backup, so rename one (ADR 0155)',
    );
  });
  expect(() => backupFactsValueText(repository(facts), platformConfig)).toThrow(
    'two backed-up databases are named "orders"',
  );
});

test("a platform-owned database is copied after the services' databases, into its own claim namespace, with the listed databases named to the claims", () => {
  const backedUp: BackupFacts = {
    targetKind: "interim",
    services: { leads: { hasData: true, backedUpDatabases: ["leads-db"] } },
  };
  vi.mocked(platformOwnedClaims).mockReturnValue([
    { service: "keycloak", cluster: "keycloak-db", namespace: "keycloak" },
  ]);
  backupFactsValueText(repository(backedUp), platformConfig);
  expect(platformOwnedClaims).toHaveBeenCalledWith(
    expect.objectContaining({
      environment: { name: "vps", features: { "database-backups": true } },
    }),
    ["leads-db"],
  );
  expect(backupCopyDocuments).toHaveBeenCalledWith(
    { name: "vps", features: { "database-backups": true } },
    [
      { database: "leads-db", claimNamespace: "leads--vps" },
      { database: "keycloak-db", claimNamespace: "keycloak" },
    ],
  );
});

test("the Helm path passes the facts, the job's inputs and the copy documents as three --set-json arguments to kore-platform-config, and none otherwise", () => {
  expect(backupFactsHelmArgs(repository(facts), platformConfig)).toEqual([
    "--set-json",
    `backupFacts=${JSON.stringify(facts)}`,
    "--set-json",
    `backupJob=${JSON.stringify(jobInputs)}`,
    "--set-json",
    `backupCopyDocuments=${JSON.stringify(copyDocuments)}`,
  ]);
  expect(backupFactsHelmArgs(repository(facts), other)).toEqual([]);
  expect(backupFactsHelmArgs(repository(), platformConfig)).toEqual([]);
});
