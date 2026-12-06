import { expect, test, vi } from "vitest";
import { backedUpDatabases } from "./backup-databases.js";
import { fakeRepository, fakeRunner } from "./cluster-support.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(() => true),
  platformOwnedDatabases: [],
}));

test("a list with nothing declared and nothing backed up refuses rather than returning empty", async () => {
  const repository = Object.assign(fakeRepository(), {
    backupFacts: {
      targetKind: "interim",
      services: { reference: { hasData: false, backedUpDatabases: [] } },
    },
  });
  const { runner } = fakeRunner(() => JSON.stringify({ items: [] }));
  await expect(backedUpDatabases(repository, runner)).rejects.toThrow(
    /no database is backed up in local/,
  );
});
