import { expect, test } from "vitest";
import { at, renderDocuments } from "./database-engine-login-render.js";
import { brokenEngineLoginRenders } from "./database-engine-login-broken.js";
import {
  grantingEngineLoginRender,
  refsLoginRender,
  renamedOwnerRender,
  semicolonLoginRender,
} from "./database-engine-login-fixtures.js";
import {
  checkEngineLoginContract,
  engineLoginContractRuns,
  engineLoginContractRules,
  engineLoginOf,
  flagOffClaim,
  flagOnClaim,
} from "./database-engine-login-support.js";

const contractRunsOnChart = engineLoginContractRuns(
  await renderDocuments(flagOnClaim),
  await renderDocuments(flagOffClaim),
);

const createLogin =
  "CREATE ROLE acme_billing_engine LOGIN CREATEROLE NOSUPERUSER";
const grant = "GRANT app_ddl TO acme_billing_engine WITH ADMIN OPTION";

const clusterWithInitdb = (initdb: Record<string, unknown>) => ({
  kind: "Cluster",
  spec: { bootstrap: { initdb: { owner: "app", ...initdb } } },
});

test("the adapter reads the login from the CREATE ROLE statement of the bootstrap SQL, with CREATEROLE and no superuser rights", () => {
  expect(
    engineLoginOf([clusterWithInitdb({ postInitSQL: [createLogin] })]),
  ).toEqual({
    name: "acme_billing_engine",
    createRole: true,
    superuser: false,
    password: false,
    grantedRoles: [],
    adminOptionOn: [],
  });
});

test("the adapter reads the ADMIN OPTION grant from the bootstrap's postInitSQL and from its postInitApplicationSQL", () => {
  expect(
    engineLoginOf([clusterWithInitdb({ postInitSQL: [createLogin, grant] })])
      ?.adminOptionOn,
  ).toEqual(["app_ddl"]);
  expect(
    engineLoginOf([
      clusterWithInitdb({ postInitApplicationSQL: [createLogin, grant] }),
    ])?.adminOptionOn,
  ).toEqual(["app_ddl"]);
});

test("the adapter reads a grant that omits WITH ADMIN OPTION as a grant, and not as ADMIN OPTION", () => {
  const login = engineLoginOf([
    clusterWithInitdb({
      postInitSQL: [createLogin, "GRANT app_ddl TO acme_billing_engine"],
    }),
  ]);
  expect(login?.grantedRoles).toEqual(["app_ddl"]);
  expect(login?.adminOptionOn).toEqual([]);
});

test("the adapter reads a PASSWORD clause that names a value as a password, and PASSWORD NULL as none", () => {
  expect(
    engineLoginOf([
      clusterWithInitdb({
        postInitSQL: [
          "CREATE ROLE acme_billing_engine LOGIN PASSWORD engine_password",
        ],
      }),
    ])?.password,
  ).toBe(true);
  expect(
    engineLoginOf([
      clusterWithInitdb({
        postInitSQL: ["CREATE ROLE acme_billing_engine LOGIN PASSWORD NULL"],
      }),
    ])?.password,
  ).toBe(false);
});

test("the adapter reads no login from spec.managed.roles, even a role that omits createrole", () => {
  expect(
    engineLoginOf([
      {
        kind: "Cluster",
        spec: {
          managed: {
            roles: [
              { name: "acme_billing_engine", ensure: "present", login: true },
            ],
          },
        },
      },
    ]),
  ).toBeUndefined();
});

test("the adapter reads none of the composition's own roles app_ddl, app_dml and app_backup as the login", () => {
  expect(
    engineLoginOf([
      {
        kind: "Cluster",
        spec: {
          managed: {
            roles: [
              {
                name: "app_ddl",
                ensure: "present",
                login: true,
                inRoles: ["app"],
              },
              {
                name: "app_dml",
                ensure: "present",
                login: true,
                passwordSecret: { name: "acme-dml" },
              },
              {
                name: "app_backup",
                ensure: "present",
                login: true,
                passwordSecret: { name: "acme-backup" },
              },
            ],
          },
        },
      },
    ]),
  ).toBeUndefined();
});

test("the composition renders no login with the flag off", async () => {
  expect(engineLoginOf(await renderDocuments(flagOffClaim))).toBeUndefined();
});

test("with the flag on, the adapter takes no composition role as the login, and the flag-off render declares none", async () => {
  expect(engineLoginOf(await renderDocuments(flagOffClaim))).toBeUndefined();
  const flagOnLogin = engineLoginOf(await renderDocuments(flagOnClaim));
  expect(["app_ddl", "app_dml", "app_backup"]).not.toContain(flagOnLogin?.name);
});

const generatorNamesOf = (
  documents: Awaited<ReturnType<typeof renderDocuments>>,
) =>
  documents
    .filter((doc) => doc.kind === "Password" || doc.kind === "ExternalSecret")
    .map((doc) => String(at(doc, "metadata", "name")));

test("with the flag on, the real composition adds no Password or ExternalSecret that the flag-off render lacks", async () => {
  const flagOffNames = generatorNamesOf(await renderDocuments(flagOffClaim));
  const added = generatorNamesOf(await renderDocuments(flagOnClaim)).filter(
    (name) => !flagOffNames.includes(name),
  );
  expect(added).toEqual([]);
});

test("the contract passes a composition whose bootstrap grants app_ddl WITH ADMIN OPTION", async () => {
  expect(await checkEngineLoginContract(grantingEngineLoginRender)).toEqual([]);
});

test("the contract reads the owner role from the render's bootstrap.initdb.owner, so a render with another owner passes", async () => {
  expect(await checkEngineLoginContract(renamedOwnerRender)).toEqual([]);
});

test.each(brokenEngineLoginRenders)(
  "the contract fails a composition that $description",
  async ({ render, violations }) => {
    expect(await checkEngineLoginContract(render)).toEqual(violations);
  },
);

test("the contract runs when the flag-on render names a role in spec.managed.roles that the flag-off render lacks", () => {
  const flagOff = [clusterWithInitdb({})];
  const flagOn = [
    {
      kind: "Cluster",
      spec: {
        bootstrap: { initdb: { owner: "app" } },
        managed: {
          roles: [
            { name: "acme_billing_engine", ensure: "present", login: true },
          ],
        },
      },
    },
  ];
  expect(engineLoginContractRuns(flagOn, flagOff)).toBe(true);
});

test("the contract runs when the flag-on render adds a CREATE ROLE entry that ends in a semicolon", () => {
  expect(
    engineLoginContractRuns(
      [clusterWithInitdb({ postInitSQL: [`${createLogin};`] })],
      [clusterWithInitdb({})],
    ),
  ).toBe(true);
});

test("the contract skips when the flag-on render equals the flag-off render", () => {
  expect(
    engineLoginContractRuns(
      [clusterWithInitdb({ postInitSQL: [createLogin, grant] })],
      [clusterWithInitdb({ postInitSQL: [createLogin, grant] })],
    ),
  ).toBe(false);
});

test("the contract skips when the flag-on render only changes the entry of a role that the flag-off render already names", () => {
  const roleEntry = {
    name: "app_ddl",
    ensure: "present",
    login: true,
    passwordSecret: { name: "acme-ddl" },
  };
  expect(
    engineLoginContractRuns(
      [
        {
          kind: "Cluster",
          spec: {
            bootstrap: { initdb: { owner: "app" } },
            managed: {
              roles: [
                {
                  name: "app_ddl",
                  ensure: "present",
                  login: true,
                  disablePassword: true,
                },
              ],
            },
          },
        },
      ],
      [
        {
          kind: "Cluster",
          spec: {
            bootstrap: { initdb: { owner: "app" } },
            managed: { roles: [roleEntry] },
          },
        },
      ],
    ),
  ).toBe(false);
});

test("the contract runs when the flag-on render repeats a bootstrap entry that the flag-off render has once", () => {
  expect(
    engineLoginContractRuns(
      [clusterWithInitdb({ postInitSQL: [createLogin, createLogin] })],
      [clusterWithInitdb({ postInitSQL: [createLogin] })],
    ),
  ).toBe(true);
});

test("the contract runs for a chart render that declares its login through postInitApplicationSQLRefs", async () => {
  expect(
    engineLoginContractRuns(
      await refsLoginRender(flagOnClaim),
      await refsLoginRender(flagOffClaim),
    ),
  ).toBe(true);
});

test("the contract runs when the flag-on render changes spec.bootstrap, even with no statement and no managed role", () => {
  expect(
    engineLoginContractRuns(
      [clusterWithInitdb({ owner: "acme_owner" })],
      [clusterWithInitdb({ owner: "app" })],
    ),
  ).toBe(true);
});

test.each(["postInitTemplateSQL", "import", "postInitApplicationSQLRefs"])(
  "the contract runs when both renders use the %s key that the contract cannot read",
  (key) => {
    const initdb = { [key]: key === "import" ? { type: "microservice" } : [] };
    expect(
      engineLoginContractRuns(
        [clusterWithInitdb(initdb)],
        [clusterWithInitdb(initdb)],
      ),
    ).toBe(true);
  },
);

test("the contract skips when both renders use only the database and owner keys of the chart", () => {
  expect(
    engineLoginContractRuns(
      [clusterWithInitdb({ database: "app" })],
      [clusterWithInitdb({ database: "app" })],
    ),
  ).toBe(false);
});

test("the contract runs for a chart render that ends its login's CREATE ROLE in a semicolon, and fails that render", async () => {
  expect(
    engineLoginContractRuns(
      await semicolonLoginRender(flagOnClaim),
      await semicolonLoginRender(flagOffClaim),
    ),
  ).toBe(true);
  expect(await checkEngineLoginContract(semicolonLoginRender)).toContain(
    engineLoginContractRules.canCreateRoles,
  );
});

test.skipIf(!contractRunsOnChart)(
  "the composition's flag-on login passes the contract, skipped while the flag-on render adds no bootstrap entry or managed role",
  async () => {
    expect(await checkEngineLoginContract(renderDocuments)).toEqual([]);
  },
);

test.todo(
  "a live proof checks the ADMIN OPTION grant on the PostgreSQL major version in use, once the composition declares the login",
);
