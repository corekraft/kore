import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { backedUpDatabases } from "./backup-databases.js";
import { fakeRepository, fakeRunner } from "./cluster-support.js";

vi.mock("../config/database-backup.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/database-backup.js")>()),
  platformOwnedDatabases: [],
}));

test("a list with nothing declared and nothing backed up refuses rather than returning empty", async () => {
  const repository = Object.assign(fakeRepository(), {
    backupFacts: {
      targetKind: "interim",
      services: { reference: { hasData: false, backedUpDatabases: [] } },
    },
  }) as Repository;
  const { runner } = fakeRunner(() => JSON.stringify({ items: [] }));
  await expect(backedUpDatabases(repository, runner)).rejects.toThrow(
    /no database is backed up in local/,
  );
});
