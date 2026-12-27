import { brokenBootstrapRenders } from "./database-engine-login-broken-bootstrap.js";
import {
  declaringLogin,
  declaringLoginWithGeneratedSecret,
  grantingEngineLoginRender,
  loginNameOf,
  loginRender,
  managedRoleNamingLogin,
  ownerOf,
  withInitdbField,
  withManagedRole,
} from "./database-engine-login-fixtures.js";
import {
  type EngineLoginRender,
  engineLoginContractRules,
  engineLoginDdlRole,
} from "./database-engine-login-support.js";

const rules = engineLoginContractRules;

const declaredLoginRenders: ReadonlyArray<{
  description: string;
  render: EngineLoginRender;
  violations: string[];
}> = [
  {
    description: "gives the login SUPERUSER rights",
    render: declaringLogin("LOGIN CREATEROLE SUPERUSER"),
    violations: [rules.noSuperuser],
  },
  {
    description: "leaves the login without CREATEROLE",
    render: declaringLogin("LOGIN NOCREATEROLE NOSUPERUSER"),
    violations: [rules.canCreateRoles],
  },
  {
    description: "gives the login a password in the bootstrap SQL",
    render: declaringLogin(
      "LOGIN CREATEROLE NOSUPERUSER PASSWORD engine_password",
    ),
    violations: [rules.noPassword],
  },
  {
    description: "writes a real Secret for the login",
    render: async (claim) => {
      const documents = await grantingEngineLoginRender(claim);
      if (!claim.flagOn) {
        return documents;
      }
      return [
        ...documents,
        {
          apiVersion: "v1",
          kind: "Secret",
          metadata: {
            name: `${claim.database}-engine-password`,
            namespace: "kore-contract",
          },
          type: "Opaque",
          stringData: { username: loginNameOf(claim) },
        },
      ];
    },
    violations: [rules.noSecret],
  },
  {
    description: "names the login in spec.managed.roles",
    render: managedRoleNamingLogin(),
    violations: [rules.notManagedRole],
  },
  {
    description: "renders the login while the flag is off",
    render: loginRender(() => ({}), { always: true }),
    violations: [rules.flagOff],
  },
  {
    description:
      "renders a login without CREATEROLE and with SUPERUSER while the flag is off",
    render: loginRender(
      () => ({ attributes: "LOGIN NOCREATEROLE SUPERUSER" }),
      {
        always: true,
      },
    ),
    violations: [rules.canCreateRoles, rules.noSuperuser, rules.flagOff],
  },
  {
    description:
      "grants the owner role to the login WITH ADMIN OPTION, and not app_ddl",
    render: loginRender((login, owner) => ({
      grants: [`GRANT ${owner} TO ${login} WITH ADMIN OPTION`],
    })),
    violations: [
      rules.adminOption,
      rules.onlyDdlRoleGranted,
      rules.onlyKnownBootstrapStatements,
    ],
  },
  {
    description: "grants app_ddl to the login without WITH ADMIN OPTION",
    render: loginRender((login) => ({
      grants: [`GRANT ${engineLoginDdlRole} TO ${login}`],
    })),
    violations: [rules.adminOption, rules.onlyKnownBootstrapStatements],
  },
  {
    description: "does not make app_ddl a member of the owner role",
    render: loginRender(() => ({ ddlInOwner: false })),
    violations: [rules.ddlRoleInOwner],
  },
  {
    description:
      "makes the login's Secret through an ExternalSecret whose templated username is the login's",
    render: declaringLoginWithGeneratedSecret((claim) => ({
      target: `${claim.database}-engine-secret`,
      username: loginNameOf(claim),
    })),
    violations: [rules.noSecret],
  },
  {
    description:
      "makes the login's Secret through an ExternalSecret whose target is the login's name",
    render: declaringLoginWithGeneratedSecret((claim) => ({
      target: loginNameOf(claim),
      username: `${claim.database}_generated`,
    })),
    violations: [rules.noSecret],
  },
  {
    description:
      "adds a generated password and an ExternalSecret with the flag, naming the login in neither",
    render: declaringLoginWithGeneratedSecret((claim) => ({
      target: `${claim.database}-generated`,
      username: `${claim.database}_generated`,
    })),
    violations: [rules.noSecret],
  },
  {
    description: "declares a second login beside the engine's login",
    render: async (claim) => {
      const documents = await grantingEngineLoginRender(claim);
      return claim.flagOn
        ? withManagedRole(documents, {
            name: `${claim.database}_reporting`,
            ensure: "present",
            login: true,
            superuser: false,
          })
        : documents;
    },
    violations: [rules.oneLogin],
  },
  {
    description:
      "grants the owner role to the login WITH INHERIT TRUE, beside the grant of app_ddl",
    render: loginRender((login, owner) => ({
      grants: [
        `GRANT ${engineLoginDdlRole} TO ${login} WITH ADMIN OPTION`,
        `GRANT ${owner} TO ${login} WITH INHERIT TRUE`,
      ],
    })),
    violations: [rules.onlyKnownBootstrapStatements],
  },
  {
    description:
      "grants the owner role and app_ddl to the login in one GRANT statement",
    render: loginRender((login, owner) => ({
      grants: [
        `GRANT ${engineLoginDdlRole} TO ${login} WITH ADMIN OPTION`,
        `GRANT ${owner}, ${engineLoginDdlRole} TO ${login}`,
      ],
    })),
    violations: [rules.onlyKnownBootstrapStatements],
  },
  {
    description: "creates the login IN ROLE of the owner role",
    render: loginRender(() => ({
      attributes: "LOGIN CREATEROLE NOSUPERUSER IN ROLE app",
    })),
    violations: [rules.onlyKnownBootstrapStatements],
  },
  {
    description: "alters the login to SUPERUSER after the login's create",
    render: loginRender((login) => ({
      later: [`ALTER ROLE ${login} SUPERUSER`],
    })),
    violations: [rules.onlyKnownBootstrapStatements],
  },
  {
    description: "creates a second login with SUPERUSER rights",
    render: loginRender(() => ({
      later: ["CREATE ROLE other LOGIN SUPERUSER"],
    })),
    violations: [rules.oneLogin, rules.oneLoginCreate],
  },
  {
    description:
      "puts the create of app_ddl and the owner grant in one entry, as two statements",
    render: async (claim) => {
      const documents = await grantingEngineLoginRender(claim);
      if (!claim.flagOn) {
        return documents;
      }
      const login = loginNameOf(claim);
      return withInitdbField(documents, "postInitSQL", [
        `CREATE ROLE ${engineLoginDdlRole}; GRANT ${ownerOf(documents)} TO ${engineLoginDdlRole}`,
        `CREATE ROLE ${login} LOGIN CREATEROLE NOSUPERUSER`,
        `GRANT ${engineLoginDdlRole} TO ${login} WITH ADMIN OPTION`,
      ]);
    },
    violations: [
      rules.ddlRoleInOwner,
      rules.onlyKnownBootstrapStatements,
      rules.createBeforeGrant,
    ],
  },
  {
    description: "runs a statement that is none of the four forms",
    render: loginRender(() => ({ later: ["SELECT 1"] })),
    violations: [rules.onlyKnownBootstrapStatements],
  },
  {
    description: "runs the login's ALTER in postInitTemplateSQL",
    render: async (claim) => {
      const documents = await grantingEngineLoginRender(claim);
      return claim.flagOn
        ? withInitdbField(documents, "postInitTemplateSQL", [
            `ALTER ROLE ${loginNameOf(claim)} SUPERUSER`,
          ])
        : documents;
    },
    violations: [rules.onlyReadBootstrapKeys],
  },
  {
    description: "names a Refs key of the bootstrap SQL",
    render: async (claim) => {
      const documents = await grantingEngineLoginRender(claim);
      return claim.flagOn
        ? withInitdbField(documents, "postInitApplicationSQLRefs", {
            configMapRefs: [{ name: "engine-bootstrap", key: "sql" }],
          })
        : documents;
    },
    violations: [rules.onlyReadBootstrapKeys],
  },
  {
    description: "imports a database into the cluster at bootstrap",
    render: async (claim) => {
      const documents = await grantingEngineLoginRender(claim);
      return claim.flagOn
        ? withInitdbField(documents, "import", {
            type: "microservice",
            databases: [claim.database],
            source: { externalCluster: "previous-cluster" },
          })
        : documents;
    },
    violations: [rules.onlyReadBootstrapKeys],
  },
];

export const brokenEngineLoginRenders = [
  ...declaredLoginRenders,
  ...brokenBootstrapRenders,
];
