import { expect, test } from "vitest";
import { unprotectedDatabaseNames } from "./backup-facts.js";

test("names each declared database that backup does not protect, and no protected one", () => {
  const records = [
    {
      name: "leads",
      manifest: {
        spec: {
          databases: [
            { name: "leads-db", backup: true },
            { name: "reports-db", backup: false },
            { name: "keycloak-db" },
          ],
        },
      },
    },
  ];

  expect(unprotectedDatabaseNames(records)).toEqual(["reports-db"]);
});

test("a service with no database list names no database", () => {
  const records = [
    { name: "shop", manifest: { spec: { organization: "platform" } } },
    { name: "broken", manifest: undefined },
  ];

  expect(unprotectedDatabaseNames(records)).toEqual([]);
});
