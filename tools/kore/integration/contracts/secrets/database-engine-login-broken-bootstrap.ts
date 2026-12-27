import { renderDocuments } from "./database-engine-login-render.js";
import {
  grantingEngineLoginRender,
  loginNameOf,
  loginRender,
  ownerOf,
  withInitdbField,
  withInitdbStatements,
} from "./database-engine-login-fixtures.js";
import {
  type EngineLoginRender,
  engineLoginContractRules,
  engineLoginDdlRole,
} from "./database-engine-login-support.js";

const rules = engineLoginContractRules;

export const brokenBootstrapRenders: ReadonlyArray<{
  description: string;
  render: EngineLoginRender;
  violations: string[];
}> = [
  {
    description:
      "creates the login a second time, with SUPERUSER rights and a password",
    render: loginRender((login) => ({
      later: [`CREATE ROLE ${login} LOGIN SUPERUSER PASSWORD x`],
    })),
    violations: [rules.oneLoginCreate],
  },
  {
    description:
      "grants app_ddl WITH ADMIN OPTION to another role, beside the login's grant",
    render: loginRender((login) => ({
      grants: [
        `GRANT ${engineLoginDdlRole} TO ${login} WITH ADMIN OPTION`,
        `GRANT ${engineLoginDdlRole} TO app_dml WITH ADMIN OPTION`,
      ],
    })),
    violations: [rules.adminGrantToLogin, rules.onlyKnownBootstrapStatements],
  },
  {
    description:
      "lists the grant of app_ddl to the login in postInitSQL and again in postInitApplicationSQL",
    render: async (claim) => {
      const documents = await grantingEngineLoginRender(claim);
      return claim.flagOn
        ? withInitdbField(documents, "postInitApplicationSQL", [
            `GRANT ${engineLoginDdlRole} TO ${loginNameOf(claim)} WITH ADMIN OPTION`,
          ])
        : documents;
    },
    violations: [rules.noRepeatedEntry],
  },
  {
    description:
      "grants app_ddl WITH ADMIN OPTION to a login that no entry creates",
    render: async (claim) => {
      const documents = await renderDocuments(claim);
      return claim.flagOn
        ? withInitdbStatements(documents, [
            `CREATE ROLE ${engineLoginDdlRole}`,
            `GRANT ${ownerOf(documents)} TO ${engineLoginDdlRole}`,
            `GRANT ${engineLoginDdlRole} TO ${loginNameOf(claim)} WITH ADMIN OPTION`,
          ])
        : documents;
    },
    violations: [
      rules.canCreateRoles,
      rules.noSuperuser,
      rules.adminOption,
      rules.onlyDdlRoleGranted,
      rules.noSecret,
      rules.noPassword,
      rules.adminGrantToLogin,
      rules.onlyKnownBootstrapStatements,
    ],
  },
];
