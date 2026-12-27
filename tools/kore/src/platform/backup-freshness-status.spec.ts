import { expect, test } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError } from "../runtime/index.js";
import { CONTEXT, NOW, cluster, record, repository } from "../testing/index.js";
import {
  backupFreshnessStatus,
  backupFreshnessStatusName,
} from "./backup-freshness-status.js";

const HOUR_MS = 60 * 60 * 1000;
const hoursAgo = (hours: number) =>
  new Date(NOW.getTime() - hours * HOUR_MS).toISOString();

function configMap(...entries: { database: string; hours: number }[]): string {
  return JSON.stringify({
    data: Object.fromEntries(
      entries.map(({ database, hours }) => [
        database,
        JSON.stringify(record(database, hoursAgo(hours))),
      ]),
    ),
  });
}

function vps(
  features: Record<string, boolean> = { "database-backups": true },
  targetKind: "interim" | "off-host" = "off-host",
): Repository {
  const base = repository(features) as unknown as Repository;
  return {
    ...base,
    backupFacts: { ...base.backupFacts, targetKind },
  } as unknown as Repository;
}

test("reports ready when every backed-up database has a success within 24 hours", async () => {
  const { runner } = cluster({
    freshness: [
      configMap(
        { database: "undercurrent", hours: 1 },
        { database: "leads", hours: 2 },
      ),
    ],
  });

  const row = await backupFreshnessStatus(vps(), runner, NOW);

  expect(row).toMatchObject({
    name: backupFreshnessStatusName,
    namespace: "cluster",
    status: "ready",
    backup: {
      targetKind: "off-host",
      databases: [
        { database: "leads", status: "fresh", ageMinutes: 120 },
        { database: "undercurrent", status: "fresh", ageMinutes: 60 },
      ],
    },
  });
});

test("degrades when a backed-up database's newest success is older than 24 hours, naming the age and the fix", async () => {
  const { runner } = cluster({
    freshness: [
      configMap(
        { database: "undercurrent", hours: 30 },
        { database: "leads", hours: 1 },
      ),
    ],
  });

  const row = await backupFreshnessStatus(vps(), runner, NOW);

  expect(row?.status).toBe("degraded");
  expect(row?.detail).toBe(
    "undercurrent's newest success is 1800 minutes old, older than the 1440-minute recovery point. Run kore data backup --environment vps",
  );
  expect(row?.backup?.databases).toContainEqual({
    database: "undercurrent",
    status: "stale",
    ageMinutes: 1800,
  });
});

test("degrades when a backed-up database has no success recorded", async () => {
  const { runner } = cluster({
    freshness: [configMap({ database: "undercurrent", hours: 1 })],
  });

  const row = await backupFreshnessStatus(vps(), runner, NOW);

  expect(row?.status).toBe("degraded");
  expect(row?.detail).toBe(
    "leads has no success recorded. Run kore data backup --environment vps",
  );
  expect(row?.backup?.databases).toContainEqual({
    database: "leads",
    status: "absent",
    ageMinutes: null,
  });
});

test("degrades with every database absent when the freshness record ConfigMap does not exist", async () => {
  const { runner } = cluster({
    freshness: [
      new CommandError("kubectl", ["get", "configmap"], {
        stdout: "",
        stderr:
          'Error from server (NotFound): configmaps "kore-backup-freshness" not found',
        code: 1,
      }),
    ],
  });

  const row = await backupFreshnessStatus(vps(), runner, NOW);

  expect(row?.status).toBe("degraded");
  expect(row?.backup?.databases).toEqual([
    { database: "leads", status: "absent", ageMinutes: null },
    { database: "undercurrent", status: "absent", ageMinutes: null },
  ]);
});

test("degrades naming the read error when the freshness record cannot be read", async () => {
  const { runner } = cluster({
    freshness: [
      new CommandError("kubectl", ["get", "configmap"], {
        stdout: "",
        stderr: "connection refused",
        code: 1,
      }),
    ],
  });

  const row = await backupFreshnessStatus(vps(), runner, NOW);

  expect(row?.status).toBe("degraded");
  expect(row?.detail).toContain(
    `could not read the freshness record in ${CONTEXT}: connection refused`,
  );
  expect(row?.backup?.databases).toContainEqual({
    database: "leads",
    status: "unreadable",
    ageMinutes: null,
  });
});

test("degrades when a database's success time is not a date, never counting it fresh", async () => {
  const { runner } = cluster({
    freshness: [
      JSON.stringify({
        data: {
          leads: JSON.stringify(record("leads", "not-a-date")),
          undercurrent: JSON.stringify(record("undercurrent", hoursAgo(1))),
        },
      }),
    ],
  });

  const row = await backupFreshnessStatus(vps(), runner, NOW);

  expect(row?.status).toBe("degraded");
  expect(row?.detail).toBe(
    "leads's success time is not a date. Run kore data backup --environment vps",
  );
  expect(row?.backup?.databases).toContainEqual({
    database: "leads",
    status: "unreadable",
    ageMinutes: null,
  });
});

test("reads the freshness ConfigMap with one kubectl get and decrypts nothing", async () => {
  const { runner, run } = cluster({
    freshness: [
      configMap(
        { database: "undercurrent", hours: 1 },
        { database: "leads", hours: 1 },
      ),
    ],
  });

  await backupFreshnessStatus(vps(), runner, NOW);

  expect(run).toHaveBeenCalledTimes(1);
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    [
      "--context",
      CONTEXT,
      "get",
      "configmap",
      "kore-backup-freshness",
      "-n",
      "kore-backup-freshness",
      "-o",
      "json",
    ],
    { capture: true },
  );
});

test("says interim in the row whenever the target kind is interim", async () => {
  const { runner } = cluster({
    freshness: [
      configMap(
        { database: "undercurrent", hours: 1 },
        { database: "leads", hours: 1 },
      ),
    ],
  });

  const row = await backupFreshnessStatus(
    vps({ "database-backups": true }, "interim"),
    runner,
    NOW,
  );

  expect(row?.backup?.targetKind).toBe("interim");
  expect(row?.detail).toContain(
    "The target is interim: the mechanics are proven, the copies are not off-host",
  );
});

test("does not say interim for an off-host target", async () => {
  const { runner } = cluster({
    freshness: [
      configMap(
        { database: "undercurrent", hours: 1 },
        { database: "leads", hours: 1 },
      ),
    ],
  });

  const row = await backupFreshnessStatus(vps(), runner, NOW);

  expect(row?.detail).not.toContain("interim");
});

test("degrades when no database is backed up, so nothing can be fresh", async () => {
  const { runner, run } = cluster({ freshness: [configMap()] });
  const empty = {
    ...repository(),
    backupFacts: { targetKind: "off-host", services: {} },
  } as unknown as Repository;

  const row = await backupFreshnessStatus(empty, runner, NOW);

  expect(row?.status).toBe("degraded");
  expect(row?.detail).toBe(
    "no database is backed up in vps: declare backup: true on a database, and a backup.target in the environment overlay",
  );
  expect(run).not.toHaveBeenCalled();
});

test("returns no row, and reads nothing, while database-backups is off", async () => {
  const { runner, run } = cluster({ freshness: [configMap()] });

  const row = await backupFreshnessStatus(
    vps({ "database-backups": false }),
    runner,
    NOW,
  );

  expect(row).toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});
