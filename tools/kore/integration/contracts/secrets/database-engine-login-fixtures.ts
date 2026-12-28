import {
  at,
  type EngineLoginClaim,
  isRecord,
  type RenderedDocument,
  renderDocuments,
} from "./database-engine-login-render.js";
import {
  type EngineLoginRender,
  engineLoginDdlRole,
} from "./database-engine-login-support.js";

interface ManagedRole {
  name: string;
  ensure: string;
  login: boolean;
  superuser: boolean;
}

export interface LoginStatementOptions {
  attributes?: string;
  grants?: string[];
  ddlInOwner?: boolean;
  later?: string[];
}

export const loginNameOf = (claim: EngineLoginClaim): string =>
  `${claim.database}_engine`;

export const ownerOf = (documents: RenderedDocument[]): string => {
  const owner = documents
    .filter((doc) => doc.kind === "Cluster")
    .map((cluster) => at(cluster, "spec", "bootstrap", "initdb", "owner"))
    .find((name) => typeof name === "string");
  if (typeof owner !== "string") {
    throw new Error(
      "The Cluster renders no bootstrap.initdb.owner. Read the Cluster in infra/apis/postgresql/templates/composition.yaml.",
    );
  }
  return owner;
};

export const engineLoginStatements = (
  login: string,
  owner: string,
  options: LoginStatementOptions = {},
): string[] => {
  const {
    attributes = "LOGIN CREATEROLE NOSUPERUSER",
    grants = [`GRANT ${engineLoginDdlRole} TO ${login} WITH ADMIN OPTION`],
    ddlInOwner = true,
    later = [],
  } = options;
  return [
    `CREATE ROLE ${engineLoginDdlRole}`,
    ...(ddlInOwner ? [`GRANT ${owner} TO ${engineLoginDdlRole}`] : []),
    `CREATE ROLE ${login} ${attributes}`,
    ...grants,
    ...later,
  ];
};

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

export function withInitdbStatements(
  documents: RenderedDocument[],
  statements: string[],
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
          initdb: {
            ...initdb,
            postInitSQL: [...postInitSQL, ...statements],
          },
        },
      },
    };
  });
}

export function withInitdbField(
  documents: RenderedDocument[],
  field: string,
  value: unknown,
): RenderedDocument[] {
  return withCluster(documents, (cluster) => {
    const spec = isRecord(cluster.spec) ? cluster.spec : {};
    const bootstrap = isRecord(spec.bootstrap) ? spec.bootstrap : {};
    const initdb = isRecord(bootstrap.initdb) ? bootstrap.initdb : {};
    return {
      ...cluster,
      spec: {
        ...spec,
        bootstrap: { ...bootstrap, initdb: { ...initdb, [field]: value } },
      },
    };
  });
}

export const loginRender =
  (
    options: (login: string, owner: string) => LoginStatementOptions,
    { always = false }: { always?: boolean } = {},
  ): EngineLoginRender =>
  async (claim) => {
    const documents = await renderDocuments(
      always ? { ...claim, flagOn: true } : claim,
    );
    if (!always && !claim.flagOn) {
      return documents;
    }
    const login = loginNameOf(claim);
    const owner = ownerOf(documents);
    return withInitdbStatements(
      documents,
      engineLoginStatements(login, owner, options(login, owner)),
    );
  };

export const grantingEngineLoginRender = loginRender(() => ({}));

export const declaringLogin = (attributes: string): EngineLoginRender =>
  loginRender(() => ({ attributes }));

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
    const documents = await grantingEngineLoginRender(claim);
    if (!claim.flagOn) {
      return documents;
    }
    const { target, username } = secret(claim);
    return [
      ...documents,
      ...generatedSecretFor(claim.database, target, username),
    ];
  };

export const renamedOwnerRender: EngineLoginRender = async (claim) => {
  const documents = await renderDocuments(claim);
  if (!claim.flagOn) {
    return documents;
  }
  const renamed = withCluster(documents, (cluster) => {
    const spec = isRecord(cluster.spec) ? cluster.spec : {};
    const bootstrap = isRecord(spec.bootstrap) ? spec.bootstrap : {};
    const initdb = isRecord(bootstrap.initdb) ? bootstrap.initdb : {};
    return {
      ...cluster,
      spec: {
        ...spec,
        bootstrap: { ...bootstrap, initdb: { ...initdb, owner: "acme_owner" } },
      },
    };
  });
  return withInitdbStatements(
    renamed,
    engineLoginStatements(loginNameOf(claim), "acme_owner"),
  );
};

export const semicolonLoginRender: EngineLoginRender = async (claim) => {
  const documents = await renderDocuments(claim);
  if (!claim.flagOn) {
    return documents;
  }
  const login = loginNameOf(claim);
  const statements = engineLoginStatements(login, ownerOf(documents)).map(
    (statement) =>
      statement.startsWith(`CREATE ROLE ${login} `)
        ? `${statement};`
        : statement,
  );
  return withInitdbStatements(documents, statements);
};

export const refsLoginRender: EngineLoginRender = async (claim) => {
  const documents = await renderDocuments(claim);
  if (!claim.flagOn) {
    return documents;
  }
  return withInitdbField(documents, "postInitApplicationSQLRefs", {
    configMapRefs: [{ name: "engine-bootstrap", key: "sql" }],
  });
};

export const managedRoleNamingLogin =
  (): EngineLoginRender => async (claim) => {
    const documents = await grantingEngineLoginRender(claim);
    return claim.flagOn
      ? withManagedRole(documents, {
          name: loginNameOf(claim),
          ensure: "present",
          login: true,
          superuser: false,
        })
      : documents;
  };
