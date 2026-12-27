import {
  at,
  type EngineLoginClaim,
  isRecord,
  type RenderedDocument,
  managedRolesOf,
} from "./database-engine-login-render.js";

export const engineLoginDdlRole = "app_ddl";

export interface EngineLogin {
  name: string;
  createRole: boolean;
  superuser: boolean;
  password: boolean;
  grantedRoles: string[];
  adminOptionOn: string[];
}

export type EngineLoginRender = (
  claim: EngineLoginClaim,
) => Promise<RenderedDocument[]>;

export const engineLoginContractRules = {
  canCreateRoles:
    "a database claim with the flag on makes a login that can create roles",
  noSuperuser: "a database claim refuses a login with superuser rights",
  adminOption: "the login holds ADMIN OPTION on app_ddl, the DDL role",
  onlyDdlRoleGranted:
    "the login holds no grant of any role but app_ddl, the owner role included",
  ddlRoleInOwner:
    "the bootstrap makes app_ddl a member of the owner role that bootstrap.initdb.owner names",
  notManagedRole: "spec.managed.roles does not name the login",
  noSecret: "the composition writes no Secret for the login",
  noPassword: "the composition gives the login no password",
  flagOff: "with the flag off, the composition renders no login",
  oneLogin: "with the flag on, the composition declares one login, not two",
  onlyKnownBootstrapStatements:
    "each entry of postInitSQL and postInitApplicationSQL is one of the four engine-login statements, and no other text",
  onlyReadBootstrapKeys:
    "the bootstrap runs SQL only from postInitSQL and postInitApplicationSQL, with no postInitTemplateSQL, no key ending in Refs and no initdb.import",
} as const;

export const flagOnClaim: EngineLoginClaim = {
  database: "acme_billing",
  ownerRole: "acme_billing_owner",
  flagOn: true,
};

export const flagOffClaim: EngineLoginClaim = { ...flagOnClaim, flagOn: false };

const compositionRoles: ReadonlySet<string> = new Set([
  "app_ddl",
  "app_dml",
  "app_backup",
]);

const identifier = "[A-Za-z0-9_]+";
const createRoleStatement = new RegExp(
  `^CREATE ROLE (${identifier})(?: ([^;]*))?$`,
);
const grantStatement = new RegExp(
  `^GRANT (${identifier}) TO (${identifier})( WITH ADMIN OPTION)?$`,
);
const loginAttribute =
  "(?:CREATEROLE|NOCREATEROLE|SUPERUSER|NOSUPERUSER|PASSWORD NULL|PASSWORD [A-Za-z0-9_]+)";
const loginCreateStatement = new RegExp(
  `^CREATE ROLE (${identifier}) LOGIN((?: ${loginAttribute})*)$`,
);
const adminGrantStatement = new RegExp(
  `^GRANT ${engineLoginDdlRole} TO (${identifier}) WITH ADMIN OPTION$`,
);
const readBootstrapKeys = ["postInitSQL", "postInitApplicationSQL"];

interface Grant {
  role: string;
  grantee: string;
  adminOption: boolean;
}

const bootstrapStatements = (documents: RenderedDocument[]): string[] =>
  documents
    .filter((doc) => doc.kind === "Cluster")
    .flatMap((cluster) =>
      readBootstrapKeys.flatMap((key) => {
        const statements = at(cluster, "spec", "bootstrap", "initdb", key);
        return Array.isArray(statements)
          ? statements
              .filter((s): s is string => typeof s === "string")
              .map((s) => s.trim())
          : [];
      }),
    );

const isKnownStatement = (
  statement: string,
  owner: string | undefined,
): boolean => {
  if (statement === `CREATE ROLE ${engineLoginDdlRole}`) {
    return true;
  }
  if (
    owner !== undefined &&
    statement === `GRANT ${owner} TO ${engineLoginDdlRole}`
  ) {
    return true;
  }
  const login = loginCreateStatement.exec(statement)?.[1];
  if (login !== undefined) {
    return login !== engineLoginDdlRole;
  }
  const grantee = adminGrantStatement.exec(statement)?.[1];
  return grantee !== undefined && grantee !== engineLoginDdlRole;
};

const everyBootstrapEntryIsKnown = (documents: RenderedDocument[]): boolean => {
  const owner = initdbOwnerOf(documents);
  return documents
    .filter((doc) => doc.kind === "Cluster")
    .every((cluster) =>
      readBootstrapKeys.every((key) => {
        const entries = at(cluster, "spec", "bootstrap", "initdb", key);
        return (
          entries === undefined ||
          (Array.isArray(entries) &&
            entries.every(
              (entry) =>
                typeof entry === "string" &&
                isKnownStatement(entry.trim(), owner),
            ))
        );
      }),
    );
};

const bootstrapRunsOnlyReadKeys = (documents: RenderedDocument[]): boolean =>
  documents
    .filter((doc) => doc.kind === "Cluster")
    .every((cluster) => {
      const initdb = at(cluster, "spec", "bootstrap", "initdb");
      return (
        !isRecord(initdb) ||
        Object.keys(initdb).every(
          (key) =>
            key !== "postInitTemplateSQL" &&
            key !== "import" &&
            !key.endsWith("Refs"),
        )
      );
    });

const grantsOf = (documents: RenderedDocument[]): Grant[] =>
  bootstrapStatements(documents).flatMap((statement) => {
    const match = grantStatement.exec(statement);
    return match?.[1] !== undefined && match[2] !== undefined
      ? [
          {
            role: match[1],
            grantee: match[2],
            adminOption: match[3] !== undefined,
          },
        ]
      : [];
  });

const createdRolesOf = (
  documents: RenderedDocument[],
): { name: string; attributes: string }[] =>
  bootstrapStatements(documents).flatMap((statement) => {
    const match = createRoleStatement.exec(statement);
    return match?.[1] !== undefined
      ? [{ name: match[1], attributes: match[2] ?? "" }]
      : [];
  });

export const initdbOwnerOf = (
  documents: RenderedDocument[],
): string | undefined => {
  const owner = documents
    .filter((doc) => doc.kind === "Cluster")
    .map((cluster) => at(cluster, "spec", "bootstrap", "initdb", "owner"))
    .find((name) => typeof name === "string");
  return typeof owner === "string" ? owner : undefined;
};

export function engineLoginOf(
  documents: RenderedDocument[],
): EngineLogin | undefined {
  const created = createdRolesOf(documents).find(
    (role) => role.name !== engineLoginDdlRole,
  );
  if (created === undefined) {
    return undefined;
  }
  const granted = grantsOf(documents).filter(
    (grant) => grant.grantee === created.name,
  );
  return {
    name: created.name,
    createRole: /\bCREATEROLE\b/i.test(created.attributes),
    superuser: /\bSUPERUSER\b/i.test(created.attributes),
    password: /\bPASSWORD\s+(?!NULL\b)\S/i.test(created.attributes),
    grantedRoles: granted.map((grant) => grant.role),
    adminOptionOn: granted
      .filter((grant) => grant.adminOption)
      .map((grant) => grant.role),
  };
}

const loginNamesOf = (documents: RenderedDocument[]): Set<string> => {
  const created = createdRolesOf(documents)
    .map((role) => role.name)
    .filter((name) => name !== engineLoginDdlRole);
  const managed = managedRolesOf(documents)
    .map((role) => role.name)
    .filter(
      (name): name is string =>
        typeof name === "string" && !compositionRoles.has(name),
    );
  return new Set([...created, ...managed]);
};

const managedRoleNames = (documents: RenderedDocument[]): string[] =>
  managedRolesOf(documents)
    .map((role) => role.name)
    .filter((name): name is string => typeof name === "string");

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
      (doc.kind === "Secret" &&
        (at(doc, "metadata", "name") === login.name ||
          at(doc, "stringData", "username") === login.name ||
          decoded(at(doc, "data", "username")) === login.name)) ||
      (doc.kind === "ExternalSecret" &&
        (at(doc, "spec", "target", "name") === login.name ||
          at(doc, "spec", "target", "template", "data", "username") ===
            login.name)),
  );

const generatorKeys = (documents: RenderedDocument[]): string[] =>
  documents
    .filter((doc) => doc.kind === "Password" || doc.kind === "ExternalSecret")
    .map((doc) => `${String(doc.kind)} ${String(at(doc, "metadata", "name"))}`);

const generatorsAddedByFlag = (
  declared: RenderedDocument[],
  undeclared: RenderedDocument[],
): string[] => {
  const before = new Set(generatorKeys(undeclared));
  return generatorKeys(declared).filter((key) => !before.has(key));
};

export async function checkEngineLoginContract(
  render: EngineLoginRender,
): Promise<string[]> {
  const declared = await render(flagOnClaim);
  const login = engineLoginOf(declared);
  const undeclared = await render(flagOffClaim);
  const owner = initdbOwnerOf(declared);
  const holds: ReadonlyArray<[string, boolean]> = [
    [engineLoginContractRules.canCreateRoles, login?.createRole === true],
    [
      engineLoginContractRules.noSuperuser,
      login !== undefined && !login.superuser,
    ],
    [
      engineLoginContractRules.adminOption,
      login?.adminOptionOn.includes(engineLoginDdlRole) === true,
    ],
    [
      engineLoginContractRules.onlyDdlRoleGranted,
      login !== undefined &&
        login.grantedRoles.every((role) => role === engineLoginDdlRole),
    ],
    [
      engineLoginContractRules.ddlRoleInOwner,
      owner !== undefined &&
        grantsOf(declared).some(
          (grant) =>
            grant.role === owner && grant.grantee === engineLoginDdlRole,
        ),
    ],
    [
      engineLoginContractRules.notManagedRole,
      login === undefined || !managedRoleNames(declared).includes(login.name),
    ],
    [
      engineLoginContractRules.noSecret,
      login !== undefined &&
        !writesSecretFor(declared, login) &&
        generatorsAddedByFlag(declared, undeclared).length === 0,
    ],
    [
      engineLoginContractRules.noPassword,
      login !== undefined && !login.password,
    ],
    [engineLoginContractRules.flagOff, engineLoginOf(undeclared) === undefined],
    [engineLoginContractRules.oneLogin, loginNamesOf(declared).size <= 1],
    [
      engineLoginContractRules.onlyKnownBootstrapStatements,
      everyBootstrapEntryIsKnown(declared),
    ],
    [
      engineLoginContractRules.onlyReadBootstrapKeys,
      bootstrapRunsOnlyReadKeys(declared),
    ],
  ];
  return holds.filter(([, ok]) => !ok).map(([rule]) => rule);
}
