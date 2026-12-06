import { readFileSync } from "node:fs";
import { expect, test, vi } from "vitest";
import {
  restorableBackup,
  type DrillEvidence,
  type DrillEvidenceRecord,
} from "../src/cluster/index.js";

const NOW = new Date("2026-12-06T12:00:00.000Z");

const RULE_SOURCE = new URL(
  "../src/cluster/backup-restorable.ts",
  import.meta.url,
);

function drillStore(records: DrillEvidenceRecord[]) {
  const append = vi.fn(async (record: DrillEvidenceRecord) => {
    records.push(record);
  });
  const read = vi.fn(async () => [...records]);
  const evidence: DrillEvidence = { append, read };
  return { evidence, append, read };
}

function specifiersOf(source: string): string[] {
  return [...source.matchAll(/from "([^"]+)"/g)]
    .map((match) => match[1])
    .filter((specifier): specifier is string => specifier !== undefined)
    .sort();
}

test("a matching backup under 24 hours old with a passing drill under 30 days old is restorable, and the rule reads the evidence once and writes none", async () => {
  const { evidence, append, read } = drillStore([
    {
      source: "controller",
      time: "2026-12-01T12:00:00.000Z",
      database: "app",
      result: "passed",
    },
  ]);
  const verdict = await restorableBackup("app", {
    now: NOW,
    freshness: {
      database: "app",
      manifestDigest: "ab12cd34",
      sizeBytes: 4096,
      time: "2026-12-06T04:00:00.000Z",
    },
    manifest: { digest: "ab12cd34", sizeBytes: 4096 },
    evidence,
  });
  expect(verdict).toEqual({ restorable: true, database: "app" });
  expect(read).toHaveBeenCalledTimes(1);
  expect(append).not.toHaveBeenCalled();
});

test("the rule makes no network call and never decrypts, whether the backup passes or is refused", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal("fetch", fetch);
  try {
    const freshness = {
      database: "app",
      manifestDigest: "ab12cd34",
      sizeBytes: 4096,
      time: "2026-12-06T04:00:00.000Z",
    };
    const passing = await restorableBackup("app", {
      now: NOW,
      freshness,
      manifest: { digest: "ab12cd34", sizeBytes: 4096 },
      evidence: drillStore([
        {
          source: "controller",
          time: "2026-12-01T12:00:00.000Z",
          database: "app",
          result: "passed",
        },
      ]).evidence,
    });
    const refused = await restorableBackup("app", {
      now: NOW,
      freshness,
      manifest: { digest: "ffff0000", sizeBytes: 4096 },
      evidence: drillStore([]).evidence,
    });
    expect(passing.restorable).toBe(true);
    expect(refused.restorable).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

test("the rule's module imports only the freshness record and the drill evidence types, and has no dynamic import", () => {
  const source = readFileSync(RULE_SOURCE, "utf8");
  expect(specifiersOf(source)).toEqual([
    "./backup-evidence.js",
    "./backup-records.js",
  ]);
  expect(source).not.toMatch(/\bimport\s*\(/);
});
