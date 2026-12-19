import { beforeEach, expect, test, vi } from "vitest";
import {
  chartDeliveryValues,
  databaseBackupsDeliveryArgs,
  type ChartDeliveryValues,
} from "./chart-delivery.js";
import {
  enabledComponents,
  featureEnabled,
  gatewayClassName,
} from "./features.js";
import { platformOwnedClaims } from "./backup-claims.js";
import { platformPlan, platformWildcard } from "./platform-domain.js";
import { serviceNamespace } from "./service-namespace.js";
import {
  fakeComponent,
  fakeEnvironment,
  fakeRepository,
} from "./config-support.js";

vi.mock("./features.js");
vi.mock("./platform-domain.js");
vi.mock("./service-namespace.js");
vi.mock("./backup-claims.js", () => ({
  platformOwnedClaims: vi.fn(() => [
    { service: "keycloak", cluster: "keycloak-db", namespace: "keycloak" },
  ]),
}));

const claimNamespaces: Record<string, string> = {
  orders: "orders--local",
  leads: "leads--local",
};

const digest = (n: number) => `sha256:${n.toString(16).repeat(64)}`;
const repository = fakeRepository({
  environment: fakeEnvironment(),
  catalog: {
    components: [
      fakeComponent({
        name: "kore-local-tls",
        namespace: "cert",
        owner: "argocd",
      }),
      fakeComponent({
        name: "opa-authorizer",
        namespace: "opa",
        owner: "argocd",
      }),
    ],
  },
});
const entry = (name: string, n: number) => ({
  chart: `reg.example:5000/charts/${name}`,
  version: "0.0.0-0123456789ab",
  digest: digest(n),
  signer: "s",
});
const lock = () => ({
  version: 1,
  authorizedSigners: ["s"],
  entries: {
    "kore-local-tls": entry("kore-local-tls", 1),
    "opa-authorizer": entry("opa-authorizer", 2),
  },
});

beforeEach(() => {
  vi.mocked(enabledComponents).mockImplementation((r) => r.catalog.components);
  vi.mocked(gatewayClassName).mockReturnValue("istio");
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(platformWildcard).mockReturnValue("*.platform.kore.internal");
  vi.mocked(serviceNamespace).mockImplementation((service) => {
    const namespace = claimNamespaces[service];
    if (namespace === undefined) {
      throw new Error(`no claim namespace fixed for service ${service}`);
    }
    return namespace;
  });
});

test("with database-backups on the values carry kore-backup, each backed-up database's claim namespace once, and the namespace of the platform-owned keycloak-db, sorted; off they carry neither, so the AppProject is unchanged", () => {
  const backedUp = {
    ...repository,
    backupFacts: {
      targetKind: "interim" as const,
      services: {
        orders: { hasData: true, backedUpDatabases: ["orders-db"] },
        leads: {
          hasData: true,
          backedUpDatabases: ["leads-db", "leads-queue"],
        },
        cache: { hasData: false },
        shop: { hasData: true, backedUpDatabases: [] },
      },
    },
  };
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "database-backups",
  );
  try {
    expect(chartDeliveryValues(backedUp, lock())).toMatchObject({
      databaseBackups: true,
      backupNamespaces: [
        "keycloak",
        "kore-backup",
        "kore-backup-freshness",
        "leads--local",
        "orders--local",
      ],
    });
    expect(platformOwnedClaims).toHaveBeenCalledWith(backedUp, [
      "orders-db",
      "leads-db",
      "leads-queue",
    ]);
  } finally {
    vi.mocked(featureEnabled).mockReset();
  }
  const off = chartDeliveryValues(backedUp, lock());
  expect(off).not.toHaveProperty("databaseBackups");
  expect(off).not.toHaveProperty("backupNamespaces");
});

test("with database-backups on and no backup facts handed in, the namespaces are kore-backup and the freshness namespace alone, and the platform-owned claims are not read", () => {
  vi.mocked(platformOwnedClaims).mockClear();
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "database-backups",
  );
  try {
    expect(chartDeliveryValues(repository, lock())).toMatchObject({
      databaseBackups: true,
      backupNamespaces: ["kore-backup", "kore-backup-freshness"],
    });
    expect(platformOwnedClaims).not.toHaveBeenCalled();
  } finally {
    vi.mocked(featureEnabled).mockReset();
  }
});

test("with database-backups on the values carry backupRequests, so the AppProject admits the BackupRequest CustomResourceDefinition kind; off they carry none, so the project is unchanged", () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "database-backups",
  );
  try {
    expect(chartDeliveryValues(repository, lock())).toMatchObject({
      backupRequests: true,
    });
  } finally {
    vi.mocked(featureEnabled).mockReset();
  }
  expect(chartDeliveryValues(repository, lock())).not.toHaveProperty(
    "backupRequests",
  );
});

test("the values carry backupWatcher only while database-backups and backup-request-hook are both on", () => {
  const values = (flags: string[]) => {
    vi.mocked(featureEnabled).mockImplementation(
      (environment, flag) =>
        environment === repository.environment && flags.includes(flag),
    );
    return chartDeliveryValues(repository, lock());
  };
  try {
    expect(values(["database-backups", "backup-request-hook"])).toMatchObject({
      backupWatcher: true,
    });
    expect(featureEnabled).toHaveBeenCalledWith(
      repository.environment,
      "backup-request-hook",
    );
    expect(values(["database-backups"])).not.toHaveProperty("backupWatcher");
    expect(values(["backup-request-hook"])).not.toHaveProperty("backupWatcher");
  } finally {
    vi.mocked(featureEnabled).mockReset();
  }
});

test("the delivery arguments hand the chart the database-backups flag and its namespaces only while it is on", () => {
  const base: ChartDeliveryValues = {
    charts: {},
    namespaces: {},
    gatewayClassName: "istio",
    platformDomain: "kore.internal",
    platformHostname: "*.platform.kore.internal",
  };
  expect(
    databaseBackupsDeliveryArgs({
      ...base,
      databaseBackups: true,
      backupNamespaces: ["kore-backup", "orders--vps"],
    }),
  ).toEqual([
    "--set",
    "databaseBackups=true",
    "--set-json",
    'backupNamespaces=["kore-backup","orders--vps"]',
  ]);
  expect(databaseBackupsDeliveryArgs(base)).toEqual([]);
});
