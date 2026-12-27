import { isDeepStrictEqual } from "node:util";
import {
  adminGrantsBindToLogin,
  bootstrapRunsOnlyReadKeys,
  createdLoginsOf,
  createdRolesOf,
  engineLoginDdlRole,
  entriesStandTwice,
  everyBootstrapEntryIsKnown,
  grantsFollowTheirCreates,
  grantsOf,
  initdbOwnerOf,
} from "./database-engine-login-bootstrap.js";
import {
  at,
  type EngineLoginClaim,
  isRecord,
  type RenderedDocument,
  managedRolesOf,
} from "./database-engine-login-render.js";

export { engineLoginDdlRole };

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
  oneLoginCreate:
    "at most one entry of postInitSQL and postInitApplicationSQL creates a login",
  noRepeatedEntry:
    "no entry of postInitSQL and postInitApplicationSQL stands two times",
  adminGrantToLogin:
    "each GRANT of app_ddl WITH ADMIN OPTION names the login that a create entry names, and fails with no create entry",
  onlyKnownBootstrapStatements:
    "each entry of postInitSQL and postInitApplicationSQL is one of the four engine-login statements, and no other text",
  createBeforeGrant:
    "an earlier entry creates each role that a GRANT names, except the owner role, and the entries are read in order: postInitSQL, then postInitApplicationSQL",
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
  const managed = managedRolesOf(documents)
    .map((role) => role.name)
    .filter(
      (name): name is string =>
        typeof name === "string" && !compositionRoles.has(name),
    );
  return new Set([...createdLoginsOf(documents), ...managed]);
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

const valuesAddedTo = (declared: string[], undeclared: string[]): string[] => {
  const remaining = [...undeclared];
  return declared.filter((value) => {
    const index = remaining.indexOf(value);
    if (index === -1) {
      return true;
    }
    remaining.splice(index, 1);
    return false;
  });
};

const roleNameOf = (role: Record<string, unknown>): string =>
  typeof role.name === "string" ? role.name : JSON.stringify(role);

const bootstrapOf = (documents: RenderedDocument[]): unknown[] =>
  documents
    .filter((doc) => doc.kind === "Cluster")
    .map((cluster) => at(cluster, "spec", "bootstrap"));

const keysThatCarryNoSql = new Set([
  "owner",
  "database",
  "postInitSQL",
  "postInitApplicationSQL",
]);

const usesUnreadBootstrapKey = (documents: RenderedDocument[]): boolean =>
  documents
    .filter((doc) => doc.kind === "Cluster")
    .some((cluster) => {
      const initdb = at(cluster, "spec", "bootstrap", "initdb");
      return (
        isRecord(initdb) &&
        Object.keys(initdb).some((key) => !keysThatCarryNoSql.has(key))
      );
    });

export function engineLoginContractRuns(
  declared: RenderedDocument[],
  undeclared: RenderedDocument[],
): boolean {
  const bootstrapChanged = !isDeepStrictEqual(
    bootstrapOf(declared),
    bootstrapOf(undeclared),
  );
  const roles = valuesAddedTo(
    managedRolesOf(declared).map(roleNameOf),
    managedRolesOf(undeclared).map(roleNameOf),
  );
  return (
    bootstrapChanged || roles.length > 0 || usesUnreadBootstrapKey(declared)
  );
}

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
      engineLoginContractRules.oneLoginCreate,
      createdLoginsOf(declared).length <= 1,
    ],
    [engineLoginContractRules.noRepeatedEntry, !entriesStandTwice(declared)],
    [
      engineLoginContractRules.adminGrantToLogin,
      adminGrantsBindToLogin(declared),
    ],
    [
      engineLoginContractRules.onlyKnownBootstrapStatements,
      everyBootstrapEntryIsKnown(declared),
    ],
    [
      engineLoginContractRules.onlyReadBootstrapKeys,
      bootstrapRunsOnlyReadKeys(declared),
    ],
    [
      engineLoginContractRules.createBeforeGrant,
      grantsFollowTheirCreates(declared),
    ],
  ];
  return holds.filter(([, ok]) => !ok).map(([rule]) => rule);
}
