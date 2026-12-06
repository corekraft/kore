import { expect, test, vi } from "vitest";
import {
  decryptBackup,
  restorableBackup,
  type DrillEvidence,
  type DrillEvidenceRecord,
} from "../src/cluster/index.js";

vi.mock("../src/cluster/backup-restore.js", () => ({
  decryptBackup: vi.fn(),
}));

const NOW = new Date("2026-12-06T12:00:00.000Z");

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
  manifestDigest: "ab12cd34",
  sizeBytes: 4096,
  time: "2026-12-06T04:00:00.000Z",
};

const PASSING_DRILL: DrillEvidenceRecord = {
  source: "controller",
  time: "2026-12-01T12:00:00.000Z",
  database: "app",
  result: "passed",
};

function drillEvidence(records: DrillEvidenceRecord[]) {
  const append = vi.fn(async (record: DrillEvidenceRecord) => {
    records.push(record);
  });
  const read = vi.fn(async () => [...records]);
  const evidence: DrillEvidence = { append, read };
  return { evidence, append, read };
}

test("a matching backup under 24 hours old with a passing drill under 30 days old is restorable, reading the drill evidence once and writing none", async () => {
  const { evidence, append, read } = drillEvidence([PASSING_DRILL]);
  const verdict = await restorableBackup("app", {
    environment: ENVIRONMENT,
    now: NOW,
    freshness: FRESHNESS,
    manifest: { digest: "ab12cd34", sizeBytes: 4096 },
    evidence,
  });
  expect(verdict).toEqual({ restorable: true, database: "app" });
  expect(read).toHaveBeenCalledTimes(1);
  expect(append).not.toHaveBeenCalled();
});

test("the rule fetches no object, never reaches decryption, and writes no drill record, whether the backup passes or is refused", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal("fetch", fetch);
  try {
    const passingStore = drillEvidence([PASSING_DRILL]);
    const refusedStore = drillEvidence([PASSING_DRILL]);
    const passing = await restorableBackup("app", {
      environment: ENVIRONMENT,
      now: NOW,
      freshness: FRESHNESS,
      manifest: { digest: "ab12cd34", sizeBytes: 4096 },
      evidence: passingStore.evidence,
    });
    const refused = await restorableBackup("app", {
      environment: ENVIRONMENT,
      now: NOW,
      freshness: FRESHNESS,
      manifest: { digest: "ffff0000", sizeBytes: 4096 },
      evidence: refusedStore.evidence,
    });
    expect(passing.restorable).toBe(true);
    expect(refused.restorable).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect(decryptBackup).not.toHaveBeenCalled();
    expect(passingStore.append).not.toHaveBeenCalled();
    expect(refusedStore.append).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

test("with database-backups off, the rule refuses before it reads the drill evidence", async () => {
  const { evidence, read } = drillEvidence([PASSING_DRILL]);
  const verdict = await restorableBackup("app", {
    environment: FLAG_OFF,
    now: NOW,
    freshness: FRESHNESS,
    manifest: { digest: "ab12cd34", sizeBytes: 4096 },
    evidence,
  });
  expect(verdict.restorable).toBe(false);
  expect(read).not.toHaveBeenCalled();
});
