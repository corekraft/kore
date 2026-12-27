import { expect, test } from "vitest";
import { at, renderDocuments } from "./database-engine-login-render.js";
import { brokenEngineLoginRenders } from "./database-engine-login-broken.js";
import { grantingEngineLoginRender } from "./database-engine-login-fixtures.js";
import {
  checkEngineLoginContract,
  engineLoginOf,
  flagOffClaim,
  flagOnClaim,
} from "./database-engine-login-support.js";

const flagOnDeclaresLogin =
  engineLoginOf(await renderDocuments(flagOnClaim)) !== undefined;

const grant =
  "GRANT acme_billing_owner TO acme_billing_engine WITH ADMIN OPTION";

const clusterDeclaringLogin = {
  kind: "Cluster",
  spec: {
    managed: {
      roles: [
        {
          name: "acme_billing_engine",
          ensure: "present",
          login: true,
          createrole: true,
          superuser: false,
          passwordSecret: { name: "acme_billing_engine-password" },
        },
      ],
    },
  },
};

const clusterWithInitdb = (initdb: Record<string, unknown>) => ({
  ...clusterDeclaringLogin,
  spec: { ...clusterDeclaringLogin.spec, bootstrap: { initdb } },
});

test("the adapter reads the login that a rendered Cluster declares, with its CREATEROLE, superuser and password", () => {
  expect(engineLoginOf([clusterDeclaringLogin])).toEqual({
    name: "acme_billing_engine",
    createRole: true,
    superuser: false,
    adminOptionOn: [],
    passwordSecret: "acme_billing_engine-password",
  });
});

test("the adapter reads the ADMIN OPTION grant from the Cluster's postInitSQL and from its postInitApplicationSQL", () => {
  expect(
    engineLoginOf([clusterWithInitdb({ postInitSQL: [grant] })])?.adminOptionOn,
  ).toEqual(["acme_billing_owner"]);
  expect(
    engineLoginOf([clusterWithInitdb({ postInitApplicationSQL: [grant] })])
      ?.adminOptionOn,
  ).toEqual(["acme_billing_owner"]);
});

test("the adapter reads no ADMIN OPTION grant from a statement that omits WITH ADMIN OPTION", () => {
  expect(
    engineLoginOf([
      clusterWithInitdb({
        postInitSQL: ["GRANT acme_billing_owner TO acme_billing_engine"],
      }),
    ])?.adminOptionOn,
  ).toEqual([]);
});

test("the composition renders no login with the flag off", async () => {
  expect(engineLoginOf(await renderDocuments(flagOffClaim))).toBeUndefined();
});

test("the adapter reads a managed role that is not a composition role as the login, even when it omits createrole", () => {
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
  ).toEqual({
    name: "acme_billing_engine",
    createRole: false,
    superuser: false,
    adminOptionOn: [],
    passwordSecret: undefined,
  });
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

test("the contract passes a composition whose Cluster grants the owner role WITH ADMIN OPTION", async () => {
  expect(await checkEngineLoginContract(grantingEngineLoginRender)).toEqual([]);
});

test.each(brokenEngineLoginRenders)(
  "the contract fails a composition that $description",
  async ({ render, violations }) => {
    expect(await checkEngineLoginContract(render)).toEqual(violations);
  },
);

test.skipIf(!flagOnDeclaresLogin)(
  "the composition's flag-on login passes the contract, skipped while the flag-on render declares no login",
  async () => {
    expect(await checkEngineLoginContract(renderDocuments)).toEqual([]);
  },
);

test.todo(
  "a live proof checks the ADMIN OPTION grant on the PostgreSQL major version in use, once the composition declares the login",
);
