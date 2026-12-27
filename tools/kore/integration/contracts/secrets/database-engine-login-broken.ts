import { renderDocuments } from "./database-engine-login-render.js";
import {
  declaringLogin,
  declaringLoginGranting,
  declaringLoginWithGeneratedSecret,
  grantingEngineLoginRender,
  referenceLogin,
  withManagedRole,
  withoutCreaterole,
} from "./database-engine-login-fixtures.js";
import {
  type EngineLoginRender,
  engineLoginContractRules,
} from "./database-engine-login-support.js";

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
    violations: [engineLoginContractRules.oneLogin],
  },
];
