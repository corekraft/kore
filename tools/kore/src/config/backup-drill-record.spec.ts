import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import {
  recordRestoreDrill,
  restorableBackup,
  type DrillEvidence,
  type DrillEvidenceRecord,
} from "../cluster/index.js";

const NOW = new Date("2026-12-06T12:00:00.000Z");

const DIGEST = "ab12cd34".repeat(8);

const ENVIRONMENT = {
  name: "vps",
  features: { "database-backups": true },
};

const FLAG_OFF = {
  name: "vps",
  features: { "database-backups": false },
};

const FRESHNESS = {
  database: "app",
  manifestDigest: DIGEST,
  sizeBytes: 4096,
  time: "2026-12-06T04:00:00.000Z",
  uploadDigest: DIGEST,
  uploadSizeBytes: 4096,
};

function drillStore() {
  const records: DrillEvidenceRecord[] = [];
  const evidence: DrillEvidence = {
    append: async (record) => {
      records.push(record);
    },
    read: async () => [...records],
  };
  return { evidence, records };
}

const SRC_ROOT = fileURLToPath(new URL("../", import.meta.url));

async function sourceFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await sourceFiles(path)));
    } else if (entry.name.endsWith(".ts")) {
      files.push(path);
    }
  }
  return files;
}

async function filesMatching(pattern: RegExp): Promise<string[]> {
  const matches: string[] = [];
  for (const path of await sourceFiles(SRC_ROOT)) {
    if (pattern.test(await readFile(path, "utf8"))) {
      matches.push(relative(SRC_ROOT, path));
    }
  }
  return matches.sort();
}

test("a passing controller drill recorded by the writer makes the matching backup restorable, through the rule", async () => {
  const { evidence, records } = drillStore();
  const outcome = await recordRestoreDrill(
    { database: "app", source: "controller", result: "passed" },
    { environment: ENVIRONMENT, now: NOW, evidence },
  );
  expect(outcome).toEqual({
    recorded: true,
    record: {
      source: "controller",
      time: "2026-12-06T12:00:00.000Z",
      database: "app",
      result: "passed",
    },
  });
  expect(records).toEqual([
    {
      source: "controller",
      time: "2026-12-06T12:00:00.000Z",
      database: "app",
      result: "passed",
    },
  ]);
  const verdict = await restorableBackup("app", {
    environment: ENVIRONMENT,
    now: NOW,
    freshness: FRESHNESS,
    evidence,
  });
  expect(verdict).toEqual({ restorable: true, database: "app" });
});

test("a passing weekly-canary drill of another database also makes the backup restorable, because the mechanism is what it proves", async () => {
  const { evidence } = drillStore();
  await recordRestoreDrill(
    { database: "canary", source: "weekly-canary", result: "passed" },
    { environment: ENVIRONMENT, now: NOW, evidence },
  );
  const verdict = await restorableBackup("app", {
    environment: ENVIRONMENT,
    now: NOW,
    freshness: FRESHNESS,
    evidence,
  });
  expect(verdict).toEqual({ restorable: true, database: "app" });
});

test("a failed drill recorded by the writer does not make the backup restorable, and the rule names the missing passing drill", async () => {
  const { evidence, records } = drillStore();
  await recordRestoreDrill(
    { database: "app", source: "controller", result: "failed" },
    { environment: ENVIRONMENT, now: NOW, evidence },
  );
  expect(records.map((record) => record.result)).toEqual(["failed"]);
  const verdict = await restorableBackup("app", {
    environment: ENVIRONMENT,
    now: NOW,
    freshness: FRESHNESS,
    evidence,
  });
  expect(verdict).toEqual({
    restorable: false,
    database: "app",
    reason: expect.stringContaining("no passing restore drill of any database"),
  });
});

test("with database-backups off, the writer records nothing and the rule refuses the backup", async () => {
  const { evidence, records } = drillStore();
  const outcome = await recordRestoreDrill(
    { database: "app", source: "controller", result: "passed" },
    { environment: FLAG_OFF, now: NOW, evidence },
  );
  expect(outcome.recorded).toBe(false);
  expect(records).toEqual([]);
  const verdict = await restorableBackup("app", {
    environment: FLAG_OFF,
    now: NOW,
    freshness: FRESHNESS,
    evidence,
  });
  expect(verdict.restorable).toBe(false);
});

test("only the drill record writer in tools/kore/src calls append, and only the named drill files import the writer or the write-capable drill evidence store", async () => {
  expect(await filesMatching(/\.append\(/)).toEqual([
    "cluster/backup-drill-record.ts",
  ]);
  expect(
    await filesMatching(/\brecordRestoreDrill\b|backup-drill-record/),
  ).toEqual([
    "cluster/backup-drill-evidence-store.spec.ts",
    "cluster/backup-drill-record.spec.ts",
    "cluster/backup-drill-record.ts",
    "cluster/backup-drill.spec.ts",
    "cluster/backup-drill.ts",
    "cluster/index.spec.ts",
    "cluster/index.ts",
    "config/backup-drill-record.spec.ts",
  ]);
  expect(await filesMatching(/\bDrillEvidence\b/)).toEqual([
    "cluster/backup-drill-evidence-store.ts",
    "cluster/backup-drill-record.spec.ts",
    "cluster/backup-drill-record.ts",
    "cluster/backup-drill.ts",
    "cluster/backup-evidence.spec.ts",
    "cluster/backup-evidence.ts",
    "cluster/backup-main-weekly-drill.spec.ts",
    "cluster/index.ts",
    "config/backup-drill-record.spec.ts",
  ]);
});
