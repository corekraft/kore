import {
  at,
  isRecord,
  type RenderedDocument,
} from "./database-engine-login-render.js";

export const engineLoginDdlRole = "app_ddl";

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

export const bootstrapStatements = (documents: RenderedDocument[]): string[] =>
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
  logins: string[],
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
  return grantee !== undefined && logins.includes(grantee);
};

export const everyBootstrapEntryIsKnown = (
  documents: RenderedDocument[],
): boolean => {
  const owner = initdbOwnerOf(documents);
  const logins = createdLoginsOf(documents);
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
                isKnownStatement(entry.trim(), owner, logins),
            ))
        );
      }),
    );
};

export const bootstrapRunsOnlyReadKeys = (
  documents: RenderedDocument[],
): boolean =>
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

export const grantsOf = (documents: RenderedDocument[]): Grant[] =>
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

export const createdRolesOf = (
  documents: RenderedDocument[],
): { name: string; attributes: string }[] =>
  bootstrapStatements(documents).flatMap((statement) => {
    const match = createRoleStatement.exec(statement);
    return match?.[1] !== undefined
      ? [{ name: match[1], attributes: match[2] ?? "" }]
      : [];
  });

export const createdLoginsOf = (documents: RenderedDocument[]): string[] =>
  createdRolesOf(documents)
    .map((role) => role.name)
    .filter((name) => name !== engineLoginDdlRole);

export const entriesStandTwice = (documents: RenderedDocument[]): boolean => {
  const statements = bootstrapStatements(documents);
  return new Set(statements).size !== statements.length;
};

export const adminGrantsBindToLogin = (
  documents: RenderedDocument[],
): boolean => {
  const logins = createdLoginsOf(documents);
  return grantsOf(documents)
    .filter((grant) => grant.role === engineLoginDdlRole && grant.adminOption)
    .every((grant) => logins.includes(grant.grantee));
};

const createdNameOf = (statement: string): string | undefined =>
  createRoleStatement.exec(statement)?.[1];

export const grantsFollowTheirCreates = (
  documents: RenderedDocument[],
): boolean => {
  const owner = initdbOwnerOf(documents);
  const statements = bootstrapStatements(documents);
  return statements.every((statement, index) => {
    const match = grantStatement.exec(statement);
    if (match === null) {
      return true;
    }
    const createdBefore = statements.slice(0, index).map(createdNameOf);
    return [match[1], match[2]].every(
      (role) => role === owner || createdBefore.includes(role),
    );
  });
};

export const initdbOwnerOf = (
  documents: RenderedDocument[],
): string | undefined => {
  const owner = documents
    .filter((doc) => doc.kind === "Cluster")
    .map((cluster) => at(cluster, "spec", "bootstrap", "initdb", "owner"))
    .find((name) => typeof name === "string");
  return typeof owner === "string" ? owner : undefined;
};
