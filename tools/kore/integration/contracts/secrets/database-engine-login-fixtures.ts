import {
  type EngineLoginClaim,
  isRecord,
  type RenderedDocument,
  renderDocuments,
} from "./database-engine-login-render.js";
import {
  type EngineLoginRender,
  engineLoginContractRules,
} from "./database-engine-login-support.js";

interface ManagedRole {
  name: string;
  ensure: string;
  login: boolean;
  createrole?: boolean;
  superuser: boolean;
  passwordSecret?: { name: string };
}

const referenceLogin = (claim: EngineLoginClaim): ManagedRole => ({
  name: `${claim.database}_engine`,
  ensure: "present",
  login: true,
  createrole: true,
  superuser: false,
});

const withoutCreaterole = (role: ManagedRole): ManagedRole => ({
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

function withManagedRole(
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

const declaringLogin =
  (change: (role: ManagedRole) => ManagedRole): EngineLoginRender =>
  async (claim) => {
    const documents = await renderDocuments(claim);
    return claim.flagOn
      ? withManagedRole(documents, change(referenceLogin(claim)))
      : documents;
  };

const declaringLoginGranting =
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

const declaringLoginWithGeneratedSecret =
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

export const brokenEngineLoginRenders: ReadonlyArray<{
  description: string;
  render: EngineLoginRender;
  violations: string[];
}> = [
  {
    description: "grants the login SUPERUSER rights",
    render: declaringLogin((role) => ({ ...role, superuser: true })),
    violations: [
      engineLoginContractRules.noSuperuser,
      engineLoginContractRules.adminOption,
    ],
  },
  {
    description: "leaves the login without CREATEROLE",
    render: declaringLogin((role) => ({ ...role, createrole: false })),
    violations: [
      engineLoginContractRules.canCreateRoles,
      engineLoginContractRules.adminOption,
    ],
  },
  {
    description: "writes a real Secret for the login",
    render: async (claim) => {
      const documents = await renderDocuments(claim);
      if (!claim.flagOn) {
        return documents;
      }
      const login = referenceLogin(claim);
      return [
        ...withManagedRole(documents, login),
        {
          apiVersion: "v1",
          kind: "Secret",
          metadata: {
            name: `${claim.database}-engine-password`,
            namespace: "kore-contract",
          },
          type: "Opaque",
          stringData: { username: login.name },
        },
      ];
    },
    violations: [
      engineLoginContractRules.adminOption,
      engineLoginContractRules.noSecret,
    ],
  },
  {
    description:
      "points the login at an existing password Secret, and writes none",
    render: declaringLogin((role) => ({
      ...role,
      passwordSecret: { name: `${role.name}-password` },
    })),
    violations: [
      engineLoginContractRules.adminOption,
      engineLoginContractRules.noPassword,
    ],
  },
  {
    description: "renders the login while the flag is off",
    render: async (claim) =>
      withManagedRole(
        await renderDocuments({ ...claim, flagOn: true }),
        referenceLogin(claim),
      ),
    violations: [
      engineLoginContractRules.adminOption,
      engineLoginContractRules.flagOff,
    ],
  },
  {
    description: "grants the owner role to the login without WITH ADMIN OPTION",
    render: declaringLoginGranting(
      (claim) => `GRANT ${claim.ownerRole} TO ${referenceLogin(claim).name}`,
    ),
    violations: [engineLoginContractRules.adminOption],
  },
  {
    description:
      "makes the login's Secret through an ExternalSecret whose templated username is the login's",
    render: declaringLoginWithGeneratedSecret((claim) => ({
      target: `${claim.database}-engine-secret`,
      username: referenceLogin(claim).name,
    })),
    violations: [
      engineLoginContractRules.adminOption,
      engineLoginContractRules.noSecret,
    ],
  },
  {
    description:
      "makes the login's Secret through an ExternalSecret whose target is the login's name",
    render: declaringLoginWithGeneratedSecret((claim) => ({
      target: referenceLogin(claim).name,
      username: `${claim.database}_generated`,
    })),
    violations: [
      engineLoginContractRules.adminOption,
      engineLoginContractRules.noSecret,
    ],
  },
  {
    description:
      "adds a generated password and an ExternalSecret with the flag, naming the login in neither",
    render: declaringLoginWithGeneratedSecret((claim) => ({
      target: `${claim.database}-generated`,
      username: `${claim.database}_generated`,
    })),
    violations: [
      engineLoginContractRules.adminOption,
      engineLoginContractRules.noSecret,
    ],
  },
  {
    description: "declares the login without createrole, with the flag on",
    render: declaringLogin(withoutCreaterole),
    violations: [
      engineLoginContractRules.canCreateRoles,
      engineLoginContractRules.adminOption,
    ],
  },
  {
    description:
      "renders a login without createrole and with superuser rights while the flag is off",
    render: async (claim) =>
      withManagedRole(await renderDocuments({ ...claim, flagOn: true }), {
        ...withoutCreaterole(referenceLogin(claim)),
        superuser: true,
      }),
    violations: [
      engineLoginContractRules.canCreateRoles,
      engineLoginContractRules.noSuperuser,
      engineLoginContractRules.adminOption,
      engineLoginContractRules.flagOff,
    ],
  },
];
