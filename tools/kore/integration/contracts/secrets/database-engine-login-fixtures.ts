import {
  type EngineLoginClaim,
  isRecord,
  type RenderedDocument,
  renderDocuments,
} from "./database-engine-login-render.js";
import type { EngineLoginRender } from "./database-engine-login-support.js";

interface ManagedRole {
  name: string;
  ensure: string;
  login: boolean;
  createrole?: boolean;
  superuser: boolean;
  passwordSecret?: { name: string };
}

export const referenceLogin = (claim: EngineLoginClaim): ManagedRole => ({
  name: `${claim.database}_engine`,
  ensure: "present",
  login: true,
  createrole: true,
  superuser: false,
});

export const withoutCreaterole = (role: ManagedRole): ManagedRole => ({
  name: role.name,
  ensure: role.ensure,
  login: role.login,
  superuser: role.superuser,
});

function withCluster(
  documents: RenderedDocument[],
  change: (cluster: RenderedDocument) => RenderedDocument,
): RenderedDocument[] {
  return documents.map((doc) => (doc.kind === "Cluster" ? change(doc) : doc));
}

export function withManagedRole(
  documents: RenderedDocument[],
  role: ManagedRole,
): RenderedDocument[] {
  return withCluster(documents, (cluster) => {
    const spec = isRecord(cluster.spec) ? cluster.spec : {};
    const managed = isRecord(spec.managed) ? spec.managed : {};
    const roles = Array.isArray(managed.roles) ? managed.roles : [];
    return {
      ...cluster,
      spec: { ...spec, managed: { ...managed, roles: [...roles, role] } },
    };
  });
}

function withInitdbStatement(
  documents: RenderedDocument[],
  statement: string,
): RenderedDocument[] {
  return withCluster(documents, (cluster) => {
    const spec = isRecord(cluster.spec) ? cluster.spec : {};
    const bootstrap = isRecord(spec.bootstrap) ? spec.bootstrap : {};
    const initdb = isRecord(bootstrap.initdb) ? bootstrap.initdb : {};
    const postInitSQL = Array.isArray(initdb.postInitSQL)
      ? initdb.postInitSQL
      : [];
    return {
      ...cluster,
      spec: {
        ...spec,
        bootstrap: {
          ...bootstrap,
          initdb: { ...initdb, postInitSQL: [...postInitSQL, statement] },
        },
      },
    };
  });
}

export const declaringLogin =
  (change: (role: ManagedRole) => ManagedRole): EngineLoginRender =>
  async (claim) => {
    const documents = await renderDocuments(claim);
    return claim.flagOn
      ? withManagedRole(documents, change(referenceLogin(claim)))
      : documents;
  };

export const declaringLoginGranting =
  (grant: (claim: EngineLoginClaim) => string): EngineLoginRender =>
  async (claim) => {
    const documents = await renderDocuments(claim);
    return claim.flagOn
      ? withInitdbStatement(
          withManagedRole(documents, referenceLogin(claim)),
          grant(claim),
        )
      : documents;
  };

export const grantingEngineLoginRender = declaringLoginGranting(
  (claim) =>
    `GRANT ${claim.ownerRole} TO ${referenceLogin(claim).name} WITH ADMIN OPTION`,
);

const generatedSecretFor = (
  database: string,
  target: string,
  username: string,
): RenderedDocument[] => [
  {
    apiVersion: "generators.external-secrets.io/v1alpha1",
    kind: "Password",
    metadata: {
      name: `${database}-engine-password`,
      namespace: "kore-contract",
    },
    spec: { length: 48, digits: 12, symbols: 0 },
  },
  {
    apiVersion: "external-secrets.io/v1",
    kind: "ExternalSecret",
    metadata: { name: `${database}-engine`, namespace: "kore-contract" },
    spec: {
      dataFrom: [
        {
          sourceRef: {
            generatorRef: {
              apiVersion: "generators.external-secrets.io/v1alpha1",
              kind: "Password",
              name: `${database}-engine-password`,
            },
          },
        },
      ],
      target: {
        name: target,
        creationPolicy: "Owner",
        template: {
          type: "kubernetes.io/basic-auth",
          data: { username, password: "{{ .password }}" },
        },
      },
    },
  },
];

export const declaringLoginWithGeneratedSecret =
  (
    secret: (claim: EngineLoginClaim) => { target: string; username: string },
  ): EngineLoginRender =>
  async (claim) => {
    const documents = await renderDocuments(claim);
    if (!claim.flagOn) {
      return documents;
    }
    const { target, username } = secret(claim);
    return [
      ...withManagedRole(documents, referenceLogin(claim)),
      ...generatedSecretFor(claim.database, target, username),
    ];
  };
