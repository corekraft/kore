import assert from "node:assert/strict";
import { test } from "vitest";
import {
  loadRepository,
  type Environment,
  type Repository,
} from "../../../src/config/index.js";
import {
  backupCopyDocuments,
  type BackedUpDatabase,
} from "../../../src/security/index.js";
import {
  assertCopyDocuments,
  copyFacts,
  renderPlatformConfig,
  vpsRepository,
} from "./backup-copy-support.js";

const databases: BackedUpDatabase[] = [
  { database: "orders", claimNamespace: "orders-app" },
  { database: "ledger", claimNamespace: "ledger-app" },
];

function withBackups(repository: Repository): Environment {
  return {
    ...repository.environment,
    features: { ...repository.environment.features, "database-backups": true },
  };
}

const serviceAccount = {
  apiVersion: "v1",
  kind: "ServiceAccount",
  metadata: { name: "kore-backup-copy", namespace: "kore-backup" },
  automountServiceAccountToken: false,
};

const ordersDocuments = [
  {
    apiVersion: "rbac.authorization.k8s.io/v1",
    kind: "Role",
    metadata: { name: "orders-backup-copy", namespace: "orders-app" },
    rules: [
      {
        apiGroups: [""],
        resources: ["secrets"],
        resourceNames: ["orders-backup"],
        verbs: ["get"],
      },
    ],
  },
  {
    apiVersion: "rbac.authorization.k8s.io/v1",
    kind: "RoleBinding",
    metadata: { name: "orders-backup-copy", namespace: "orders-app" },
    roleRef: {
      apiGroup: "rbac.authorization.k8s.io",
      kind: "Role",
      name: "orders-backup-copy",
    },
    subjects: [
      {
        kind: "ServiceAccount",
        name: "kore-backup-copy",
        namespace: "kore-backup",
      },
    ],
  },
  {
    apiVersion: "external-secrets.io/v1",
    kind: "SecretStore",
    metadata: { name: "orders-backup", namespace: "kore-backup" },
    spec: {
      provider: {
        kubernetes: {
          remoteNamespace: "orders-app",
          server: {
            url: "https://kubernetes.default.svc",
            caProvider: {
              type: "ConfigMap",
              name: "kube-root-ca.crt",
              key: "ca.crt",
              namespace: "kore-backup",
            },
          },
          auth: { serviceAccount: { name: "kore-backup-copy" } },
        },
      },
    },
  },
  {
    apiVersion: "external-secrets.io/v1",
    kind: "ExternalSecret",
    metadata: { name: "orders-backup", namespace: "kore-backup" },
    spec: {
      secretStoreRef: { kind: "SecretStore", name: "orders-backup" },
      target: { name: "orders-backup", creationPolicy: "Owner" },
      data: [
        {
          secretKey: "password",
          remoteRef: { key: "orders-backup", property: "password" },
        },
      ],
    },
  },
];

for (const environment of ["local", "vps", "managed-example"]) {
  test(`database-backups is off in the ${environment} overlay, so the copy renders nothing there`, async () => {
    const repository = await loadRepository(environment);
    assert.equal(repository.environment.features?.["database-backups"], false);
    assert.deepEqual(
      backupCopyDocuments(repository.environment, databases),
      [],
    );
  });
}

test("with database-backups on, the copy is the kore-backup-copy ServiceAccount, then each database's Role, RoleBinding, SecretStore and ExternalSecret, exactly as the contract names them", async () => {
  const repository = await loadRepository("vps");
  assert.deepEqual(
    backupCopyDocuments(withBackups(repository), [databases[0]!]),
    [serviceAccount, ...ordersDocuments],
  );
});

test("each database's read grant names its one Secret by resourceNames and the get verb alone, never a whole namespace", async () => {
  const repository = await loadRepository("vps");
  const documents = backupCopyDocuments(withBackups(repository), databases);
  const roles = documents.filter((document) => document.kind === "Role");
  assert.equal(roles.length, 2, "one Role per database");
  for (const role of roles as {
    rules: { resourceNames?: string[]; verbs: string[] }[];
  }[]) {
    for (const rule of role.rules) {
      assert.ok(rule.resourceNames?.length, "every rule names its Secrets");
      assert.deepEqual(rule.verbs, ["get"]);
    }
  }
  assert.equal(
    documents.filter((document) => String(document.kind).startsWith("Cluster"))
      .length,
    0,
    "no cluster-wide grant",
  );
});

test("each database's store reads exactly its one claim namespace and authenticates as kore-backup-copy in kore-backup", async () => {
  const repository = await loadRepository("vps");
  const stores = backupCopyDocuments(withBackups(repository), databases).filter(
    (document) => document.kind === "SecretStore",
  ) as {
    metadata: { namespace: string };
    spec: {
      provider: {
        kubernetes: {
          remoteNamespace: string;
          auth: { serviceAccount: { name: string; namespace?: string } };
        };
      };
    };
  }[];
  assert.deepEqual(
    stores.map((store) => store.spec.provider.kubernetes.remoteNamespace),
    ["orders-app", "ledger-app"],
  );
  for (const store of stores) {
    assert.equal(store.metadata.namespace, "kore-backup");
    assert.equal(
      store.spec.provider.kubernetes.auth.serviceAccount.name,
      "kore-backup-copy",
    );
  }
});

test("the copy writes one Secret per database into kore-backup, named <database>-backup, carrying only the password key", async () => {
  const repository = await loadRepository("vps");
  const copies = backupCopyDocuments(withBackups(repository), databases).filter(
    (document) => document.kind === "ExternalSecret",
  ) as {
    metadata: { name: string; namespace: string };
    spec: { target: { name: string }; data: { secretKey: string }[] };
  }[];
  assert.deepEqual(
    copies.map((copy) => [copy.metadata.namespace, copy.spec.target.name]),
    [
      ["kore-backup", "orders-backup"],
      ["kore-backup", "ledger-backup"],
    ],
  );
  for (const copy of copies) {
    assert.deepEqual(
      copy.spec.data.map((entry) => entry.secretKey),
      ["password"],
    );
  }
});

test("the platform-config chart renders exactly the stub's documents for the service databases, and for the platform-owned keycloak-db once the chart renders its backup copy and canary-db, each kind in the stub's order (Helm sorts manifests by kind)", async () => {
  const repository = await vpsRepository(true, copyFacts, true);
  const rendered = renderPlatformConfig(repository);
  const claims: BackedUpDatabase[] = [
    { database: "leads-db", claimNamespace: "leads--vps" },
    { database: "shop-db", claimNamespace: "shop--vps" },
  ];
  if (rendered.includes("keycloak-db-backup-copy")) {
    claims.push({ database: "keycloak-db", claimNamespace: "keycloak" });
  }
  claims.push({ database: "canary-db", claimNamespace: "backup-canary" });
  assertCopyDocuments(
    rendered,
    backupCopyDocuments(repository.environment, claims),
  );
});
