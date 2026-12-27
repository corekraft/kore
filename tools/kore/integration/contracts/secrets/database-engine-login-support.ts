import {
  at,
  type EngineLoginClaim,
  managedRolesOf,
  type RenderedDocument,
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
  oneLogin: "with the flag on, the composition declares one login, not two",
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

const compositionRoles: ReadonlySet<string> = new Set([
  "app_ddl",
  "app_dml",
  "app_backup",
]);

const isLogin = (role: Record<string, unknown>): boolean =>
  typeof role.name !== "string" || !compositionRoles.has(role.name);

const loginRolesOf = (
  documents: RenderedDocument[],
): Record<string, unknown>[] => managedRolesOf(documents).filter(isLogin);

export function engineLoginOf(
  documents: RenderedDocument[],
): EngineLogin | undefined {
  const role = loginRolesOf(documents)[0];
  if (role === undefined) {
    return undefined;
  }
  if (typeof role.name !== "string") {
    throw new Error(
      "A managed role of the Cluster has no name. Name it in spec.managed.roles of the Cluster in infra/apis/postgresql, for example <database>_engine.",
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
      login !== undefined &&
        !writesSecretFor(declared, login) &&
        generatorsAddedByFlag(declared, undeclared).length === 0,
    ],
    [
      engineLoginContractRules.noPassword,
      login !== undefined && login.passwordSecret === undefined,
    ],
    [engineLoginContractRules.flagOff, engineLoginOf(undeclared) === undefined],
    [engineLoginContractRules.oneLogin, loginRolesOf(declared).length <= 1],
  ];
  return holds.filter(([, ok]) => !ok).map(([rule]) => rule);
}
