import {
  backupCopyNamespace,
  featureEnabled,
  type Environment,
} from "../config/index.js";

export { backupCopyNamespace };
export const backupCopyFlag = "database-backups";
export const backupCopyServiceAccount = "kore-backup-copy";
export const backupCopyPasswordKey = "password";

const storeUrl = "https://kubernetes.default.svc";

export interface BackedUpDatabase {
  readonly database: string;
  readonly claimNamespace: string;
}

export type BackupCopyDocument = Record<string, unknown>;

function copySecretName(database: string): string {
  return `${database}-backup`;
}

function assertDistinct(databases: readonly BackedUpDatabase[]): void {
  const seen = new Set<string>();
  for (const { database, claimNamespace } of databases) {
    if (claimNamespace === backupCopyNamespace) {
      throw new Error(
        `the database "${database}" claims ${backupCopyNamespace}, the copy destination; give it its own claim namespace (ADR 0155)`,
      );
    }
    if (seen.has(database)) {
      throw new Error(
        `two backed-up databases are named "${database}"; each database needs its own copy in ${backupCopyNamespace}, so rename one (ADR 0155)`,
      );
    }
    seen.add(database);
  }
}

function serviceAccount(): BackupCopyDocument {
  return {
    apiVersion: "v1",
    kind: "ServiceAccount",
    metadata: {
      name: backupCopyServiceAccount,
      namespace: backupCopyNamespace,
    },
    automountServiceAccountToken: false,
  };
}

function readGrantDocuments({
  database,
  claimNamespace,
}: BackedUpDatabase): BackupCopyDocument[] {
  const secret = copySecretName(database);
  const grant = `${database}-backup-copy`;
  return [
    {
      apiVersion: "rbac.authorization.k8s.io/v1",
      kind: "Role",
      metadata: { name: grant, namespace: claimNamespace },
      rules: [
        {
          apiGroups: [""],
          resources: ["secrets"],
          resourceNames: [secret],
          verbs: ["get"],
        },
      ],
    },
    {
      apiVersion: "rbac.authorization.k8s.io/v1",
      kind: "RoleBinding",
      metadata: { name: grant, namespace: claimNamespace },
      roleRef: {
        apiGroup: "rbac.authorization.k8s.io",
        kind: "Role",
        name: grant,
      },
      subjects: [
        {
          kind: "ServiceAccount",
          name: backupCopyServiceAccount,
          namespace: backupCopyNamespace,
        },
      ],
    },
  ];
}

function copyDocuments({
  database,
  claimNamespace,
}: BackedUpDatabase): BackupCopyDocument[] {
  const secret = copySecretName(database);
  return [
    {
      apiVersion: "external-secrets.io/v1",
      kind: "SecretStore",
      metadata: { name: secret, namespace: backupCopyNamespace },
      spec: {
        provider: {
          kubernetes: {
            remoteNamespace: claimNamespace,
            server: {
              url: storeUrl,
              caProvider: {
                type: "ConfigMap",
                name: "kube-root-ca.crt",
                key: "ca.crt",
                namespace: backupCopyNamespace,
              },
            },
            auth: {
              serviceAccount: { name: backupCopyServiceAccount },
            },
          },
        },
      },
    },
    {
      apiVersion: "external-secrets.io/v1",
      kind: "ExternalSecret",
      metadata: { name: secret, namespace: backupCopyNamespace },
      spec: {
        secretStoreRef: { kind: "SecretStore", name: secret },
        target: { name: secret, creationPolicy: "Owner" },
        data: [
          {
            secretKey: backupCopyPasswordKey,
            remoteRef: { key: secret, property: backupCopyPasswordKey },
          },
        ],
      },
    },
  ];
}

export function backupCopyDocuments(
  environment: Pick<Environment, "features">,
  databases: readonly BackedUpDatabase[],
): BackupCopyDocument[] {
  if (!featureEnabled(environment, backupCopyFlag)) {
    return [];
  }
  assertDistinct(databases);
  return [
    serviceAccount(),
    ...databases.flatMap((database) => [
      ...readGrantDocuments(database),
      ...copyDocuments(database),
    ]),
  ];
}
