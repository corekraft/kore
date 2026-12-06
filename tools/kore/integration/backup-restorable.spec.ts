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

function readOnlyEvidence(records: DrillEvidenceRecord[]): DrillEvidence {
  const read = vi.fn(async () => [...records]);
  return { read } as unknown as DrillEvidence;
}

test("a matching backup under 24 hours old with a passing drill under 30 days old is restorable, reading only the drill evidence", async () => {
  const verdict = await restorableBackup("app", {
    now: NOW,
    freshness: FRESHNESS,
    manifest: { digest: "ab12cd34", sizeBytes: 4096 },
    evidence: readOnlyEvidence([PASSING_DRILL]),
  });
  expect(verdict).toEqual({ restorable: true, database: "app" });
});

test("the rule fetches no object, never reaches decryption, and writes no drill record, whether the backup passes or is refused", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal("fetch", fetch);
  try {
    const passing = await restorableBackup("app", {
      now: NOW,
      freshness: FRESHNESS,
      manifest: { digest: "ab12cd34", sizeBytes: 4096 },
      evidence: readOnlyEvidence([PASSING_DRILL]),
    });
    const refused = await restorableBackup("app", {
      now: NOW,
      freshness: FRESHNESS,
      manifest: { digest: "ffff0000", sizeBytes: 4096 },
      evidence: readOnlyEvidence([PASSING_DRILL]),
    });
    expect(passing.restorable).toBe(true);
    expect(refused.restorable).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect(decryptBackup).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
