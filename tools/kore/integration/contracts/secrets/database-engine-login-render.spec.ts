import { expect, test } from "vitest";
import {
  type EngineLoginClaim,
  managedRolesOf,
  type RenderedDocument,
  renderDocuments,
} from "./database-engine-login-render.js";

const flagOff: EngineLoginClaim = {
  database: "acme_billing",
  ownerRole: "acme_billing_owner",
  flagOn: false,
};
const flagOn: EngineLoginClaim = { ...flagOff, flagOn: true };

const roleNamed = (documents: RenderedDocument[], name: string) =>
  managedRolesOf(documents).find((role) => role.name === name);

const generatedPasswordNames = (documents: RenderedDocument[]) =>
  documents
    .filter((doc) => doc.kind === "Password")
    .map((doc) => (doc.metadata as { name: string }).name);

test.each([
  ["the local composition", false],
  ["the database routes composition", true],
])("the flag changes the rendered composition, in %s", async (_, routes) => {
  expect(await renderDocuments(flagOn, routes)).not.toEqual(
    await renderDocuments(flagOff, routes),
  );
});

test.each([
  ["the local composition", false],
  ["the database routes composition", true],
])(
  "the flag gives the DDL role a disabled password instead of a password Secret, in %s",
  async (_, routes) => {
    expect(roleNamed(await renderDocuments(flagOff, routes), "app_ddl")).toEqual(
      {
        name: "app_ddl",
        ensure: "present",
        login: true,
        inRoles: ["app"],
        passwordSecret: { name: "acme_billing-ddl" },
      },
    );
    expect(roleNamed(await renderDocuments(flagOn, routes), "app_ddl")).toEqual(
      {
        name: "app_ddl",
        ensure: "present",
        login: true,
        inRoles: ["app"],
        disablePassword: true,
      },
    );
  },
);

test.each([
  ["the local composition", false],
  ["the database routes composition", true],
])(
  "the flag stops the DDL password from being generated, in %s",
  async (_, routes) => {
    expect(
      generatedPasswordNames(await renderDocuments(flagOff, routes)),
    ).toEqual(["acme_billing-ddl-password", "acme_billing-dml-password"]);
    expect(
      generatedPasswordNames(await renderDocuments(flagOn, routes)),
    ).toEqual(["acme_billing-dml-password"]);
  },
);
