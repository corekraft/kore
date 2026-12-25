import { beforeEach, expect, test, vi } from "vitest";
import { backedUpDatabases } from "./database-backup.js";
import { backupFacts, backupGaps } from "./backup-facts.js";
import { serviceHasData } from "./service-data.js";

vi.mock("./service-data.js", () => ({ serviceHasData: vi.fn(() => false) }));
vi.mock("./database-backup.js", () => ({ backedUpDatabases: vi.fn() }));

const leads = { spec: { databases: [{ name: "leads-db" }] } };
const shop = { spec: { organization: "platform" } };

beforeEach(() => {
  vi.mocked(serviceHasData).mockReset();
  vi.mocked(serviceHasData).mockReturnValue(false);
  vi.mocked(backedUpDatabases).mockReset();
  vi.mocked(backedUpDatabases).mockReturnValue([]);
});

test("the facts publish the target kind the overlay declares, interim or off-host", () => {
  expect(backupFacts("interim", []).targetKind).toBe("interim");
  expect(backupFacts("off-host", []).targetKind).toBe("off-host");
});

test("the facts publish, for each service, the answer of the has-data rule to its own spec file", () => {
  vi.mocked(serviceHasData)
    .mockReturnValueOnce(true)
    .mockReturnValueOnce(false);
  const facts = backupFacts("interim", [
    { name: "leads", manifest: leads },
    { name: "shop", manifest: shop },
  ]);
  expect(serviceHasData).toHaveBeenNthCalledWith(1, leads);
  expect(serviceHasData).toHaveBeenNthCalledWith(2, shop);
  expect(facts.services.leads).toMatchObject({ hasData: true });
  expect(facts.services.shop).toMatchObject({ hasData: false });
});

test("the facts publish, for each service, the names of the databases the backup rule selects from its own spec file, and only the names", () => {
  vi.mocked(backedUpDatabases)
    .mockReturnValueOnce([
      { name: "leads-db", version: 16, size: "1Gi", retentionPolicy: "Retain" },
    ])
    .mockReturnValueOnce([]);
  const facts = backupFacts("interim", [
    { name: "leads", manifest: leads },
    { name: "shop", manifest: shop },
  ]);
  expect(backedUpDatabases).toHaveBeenNthCalledWith(1, {
    databases: leads.spec.databases,
  });
  expect(facts.services).toEqual({
    leads: { hasData: false, backedUpDatabases: ["leads-db"] },
    shop: { hasData: false, backedUpDatabases: [] },
  });
});

test("a record whose spec cannot be read publishes no database list, so the job can refuse it while it has data", () => {
  vi.mocked(serviceHasData).mockReturnValueOnce(true);
  const facts = backupFacts("interim", [{ name: "shop", manifest: undefined }]);
  expect(serviceHasData).toHaveBeenCalledWith(undefined);
  expect(backedUpDatabases).not.toHaveBeenCalled();
  expect(facts.services).toEqual({ shop: { hasData: true } });
  expect(facts.services.shop).not.toHaveProperty("backedUpDatabases");
});

test("with no service records the facts carry the kind and no services, and neither rule is asked", () => {
  expect(backupFacts("off-host", [])).toEqual({
    targetKind: "off-host",
    services: {},
  });
  expect(serviceHasData).not.toHaveBeenCalled();
  expect(backedUpDatabases).not.toHaveBeenCalled();
});

test("a record that sets backup true on a database the facts do not hold is a gap, naming the service and the database", () => {
  const records = [
    {
      name: "leads",
      manifest: { spec: { databases: [{ name: "leads-db", backup: true }] } },
    },
  ];
  const gaps = backupGaps(records, {
    targetKind: "interim",
    services: { leads: { hasData: true, backedUpDatabases: [] } },
  });
  expect(gaps).toEqual([
    expect.stringContaining(
      "the backup facts do not hold database leads-db of service leads",
    ),
  ]);
});

test("a database the facts hold, or one whose record sets no backup true, is no gap", () => {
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
  expect(
    backupGaps(records, {
      targetKind: "interim",
      services: { leads: { hasData: true, backedUpDatabases: ["leads-db"] } },
    }),
  ).toEqual([]);
});
