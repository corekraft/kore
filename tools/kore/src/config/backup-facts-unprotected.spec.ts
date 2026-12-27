import { beforeEach, expect, test, vi } from "vitest";
import { backedUpDatabases } from "./database-backup.js";
import { unprotectedDatabaseNames } from "./backup-facts.js";

vi.mock("./database-backup.js", () => ({ backedUpDatabases: vi.fn() }));
vi.mock("./service-data.js", () => ({ serviceHasData: vi.fn(() => true) }));

beforeEach(() => {
  vi.mocked(backedUpDatabases).mockReturnValue([]);
});

test("names each declared database that the backup does not protect", () => {
  vi.mocked(backedUpDatabases).mockReturnValue([
    { name: "leads-db", version: 1, size: "1Gi", retentionPolicy: "Retain" },
  ]);
  const records = [
    {
      name: "leads",
      manifest: {
        spec: {
          databases: [
            { name: "leads-db", backup: true },
            { name: "reports-db", backup: false },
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
