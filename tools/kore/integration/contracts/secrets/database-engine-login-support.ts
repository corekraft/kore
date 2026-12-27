import {
  at,
  type EngineLoginClaim,
  isRecord,
  managedRolesOf,
  type RenderedDocument,
  renderDocuments,
} from "./database-engine-login-render.js";

export interface EngineLogin {
  name: string;
  createRole: boolean;
  superuser: boolean;
  adminOptionOn: string[];
  passwordSecret: string | undefined;
}

export type EngineLoginRender = (
  claim: EngineLoginClaim,
) => Promise<RenderedDocument[]>;

export const engineLoginContractRules = {
  canCreateRoles:
    "a database claim with the flag on makes a login that can create roles",
  noSuperuser: "a database claim refuses a login with superuser rights",
  adminOption: "the login holds ADMIN OPTION on the claim's owner role",
  noSecret: "the composition writes no Secret for the login",
  noPassword: "the composition gives the login no password",
  flagOff: "with the flag off, the composition renders no login",
} as const;

export const flagOnClaim: EngineLoginClaim = {
  database: "acme_billing",
  ownerRole: "acme_billing_owner",
  flagOn: true,
};

export const flagOffClaim: EngineLoginClaim = { ...flagOnClaim, flagOn: false };

const adminOptionGrant =
  /^GRANT\s+(\S+)\s+TO\s+(\S+)\s+WITH\s+ADMIN\s+OPTION\s*;?$/i;

const initdbStatements = (cluster: RenderedDocument): string[] =>
  ["postInitSQL", "postInitApplicationSQL"].flatMap((key) => {
    const statements = at(cluster, "spec", "bootstrap", "initdb", key);
    return Array.isArray(statements)
      ? statements.filter(
          (statement): statement is string => typeof statement === "string",
        )
      : [];
  });

const adminOptionRolesOf = (
  documents: RenderedDocument[],
  login: string,
): string[] =>
  documents
    .filter((doc) => doc.kind === "Cluster")
    .flatMap(initdbStatements)
    .flatMap((statement) => {
      const match = adminOptionGrant.exec(statement.trim());
      const granted = match?.[1];
      return match?.[2] === login && granted !== undefined ? [granted] : [];
    });

export function engineLoginOf(
  documents: RenderedDocument[],
): EngineLogin | undefined {
  const role = managedRolesOf(documents).find((item) => "createrole" in item);
  if (role === undefined) {
    return undefined;
  }
  if (typeof role.name !== "string") {
    throw new Error(
      "A managed role that sets createrole has no name. Name the login in spec.managed.roles of the Cluster in infra/apis/postgresql, for example <database>_engine.",
    );
  }
  const passwordSecret = at(role, "passwordSecret", "name");
  return {
    name: role.name,
    createRole: role.createrole === true,
    superuser: role.superuser === true,
    adminOptionOn: adminOptionRolesOf(documents, role.name),
    passwordSecret:
      typeof passwordSecret === "string" ? passwordSecret : undefined,
  };
}

const decoded = (value: unknown): string | undefined =>
  typeof value === "string"
    ? Buffer.from(value, "base64").toString("utf8")
    : undefined;

const writesSecretFor = (
  documents: RenderedDocument[],
  login: EngineLogin,
): boolean =>
  documents.some(
    (doc) =>
      doc.kind === "Secret" &&
      (at(doc, "metadata", "name") === login.name ||
        at(doc, "stringData", "username") === login.name ||
        decoded(at(doc, "data", "username")) === login.name),
  );

export async function checkEngineLoginContract(
  render: EngineLoginRender,
): Promise<string[]> {
  const declared = await render(flagOnClaim);
  const login = engineLoginOf(declared);
  const undeclared = await render(flagOffClaim);
  const holds: ReadonlyArray<[string, boolean]> = [
    [engineLoginContractRules.canCreateRoles, login?.createRole === true],
    [
      engineLoginContractRules.noSuperuser,
      login !== undefined && !login.superuser,
    ],
    [
      engineLoginContractRules.adminOption,
      login?.adminOptionOn.includes(flagOnClaim.ownerRole) === true,
    ],
    [
      engineLoginContractRules.noSecret,
      login !== undefined && !writesSecretFor(declared, login),
    ],
    [
      engineLoginContractRules.noPassword,
      login !== undefined && login.passwordSecret === undefined,
    ],
    [engineLoginContractRules.flagOff, engineLoginOf(undeclared) === undefined],
  ];
  return holds.filter(([, ok]) => !ok).map(([rule]) => rule);
}

interface ManagedRole {
  name: string;
  ensure: string;
  login: boolean;
  createrole: boolean;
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
];
