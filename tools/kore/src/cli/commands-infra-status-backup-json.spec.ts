import { expect, test, vi } from "vitest";
import { platformStatusReport } from "../platform/index.js";
import { platformCommand } from "./commands-infra.js";
import { fakeContext } from "./cli-support.js";

vi.mock("../platform/index.js");

const INTERIM_NOTE =
  "The target is interim: the mechanics are proven, the copies are not off-host";

const freshness = {
  name: "backup-freshness",
  namespace: "cluster",
  status: "degraded",
  detail: `leads has no success recorded. Run kore data backup --environment vps. ${INTERIM_NOTE}`,
  backup: {
    targetKind: "interim",
    recoveryPointMinutes: 1440,
    databases: [
      { database: "leads", status: "absent", ageMinutes: null },
      { database: "undercurrent", status: "fresh", ageMinutes: 60 },
    ],
  },
};

const unprotected = {
  name: "backup-unprotected",
  namespace: "cluster",
  status: "degraded",
  detail: `reports-db is declared but not backed up. Set backup: true on each database to protect it. ${INTERIM_NOTE}`,
  unprotected: ["reports-db"],
};

test("--json prints the backup rows it is given unchanged, so the facts each row carries reach the output", async () => {
  const rows = [freshness, unprotected];
  vi.mocked(platformStatusReport).mockResolvedValue(rows as never);
  const written = vi
    .spyOn(process.stdout, "write")
    .mockImplementation(() => true);

  try {
    await platformCommand(
      fakeContext({ command: "platform", action: "status", json: true }),
    );

    const printed = JSON.parse(String(written.mock.calls[0]?.[0]));
    expect(printed).toEqual(rows);
  } finally {
    written.mockRestore();
  }
});
