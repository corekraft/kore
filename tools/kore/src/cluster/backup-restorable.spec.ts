import { describe, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import type { DrillEvidence, DrillEvidenceRecord } from "./backup-evidence.js";
import { restorableBackup } from "./backup-restorable.js";
import type { FreshnessRecord } from "./backup-records.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

const NOW = new Date("2026-12-06T12:00:00.000Z");

const FRESHNESS: FreshnessRecord = {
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

interface CaseOverrides {
  freshness?: FreshnessRecord | undefined;
  manifest?: { digest: string; sizeBytes: number } | undefined;
  drills?: readonly DrillEvidenceRecord[];
  flagOff?: boolean;
}

interface RestorableCase {
  case: string;
  overrides: CaseOverrides;
  restorable: boolean;
  reason?: string;
}

const CASES: readonly RestorableCase[] = [
  {
    case: "the manifest digest and size match, the backup is under 24 hours old, and a passing drill is under 30 days old",
    overrides: {},
    restorable: true,
  },
  {
    case: "database-backups is off in the environment, even when the backup and the drill would pass",
    overrides: { flagOff: true },
    restorable: false,
    reason: "database-backups is off",
  },
  {
    case: "the manifest digest differs from the freshness record",
    overrides: { manifest: { digest: "ffff0000", sizeBytes: 4096 } },
    restorable: false,
    reason: "digest",
  },
  {
    case: "the manifest size differs from the freshness record",
    overrides: { manifest: { digest: "ab12cd34", sizeBytes: 4097 } },
    restorable: false,
    reason: "size",
  },
  {
    case: "the newest backup is 25 hours old",
    overrides: {
      freshness: { ...FRESHNESS, time: "2026-12-05T11:00:00.000Z" },
    },
    restorable: false,
    reason: "24 hours",
  },
  {
    case: "there is no passing drill in the evidence",
    overrides: { drills: [] },
    restorable: false,
    reason: "no passing restore drill",
  },
  {
    case: "the only passing drill is 31 days old",
    overrides: {
      drills: [{ ...PASSING_DRILL, time: "2026-11-05T12:00:00.000Z" }],
    },
    restorable: false,
    reason: "no passing restore drill",
  },
  {
    case: "the only drill is a failed one",
    overrides: { drills: [{ ...PASSING_DRILL, result: "failed" }] },
    restorable: false,
    reason: "no passing restore drill",
  },
  {
    case: "the only drill is dated after now, so it is a stray record and not a drill that ran",
    overrides: {
      drills: [{ ...PASSING_DRILL, time: "2026-12-07T12:00:00.000Z" }],
    },
    restorable: false,
    reason: "no passing restore drill",
  },
  {
    case: "the database has no freshness record",
    overrides: { freshness: undefined },
    restorable: false,
    reason: "no freshness record",
  },
  {
    case: "the manifest is missing",
    overrides: { manifest: undefined },
    restorable: false,
    reason: "no manifest was given",
  },
];

function evidenceOf(drills: readonly DrillEvidenceRecord[]): DrillEvidence {
  return {
    append: vi.fn(async () => undefined),
    read: vi.fn(async () => drills),
  };
}

function inputsFor(overrides: CaseOverrides) {
  vi.mocked(featureEnabled).mockReturnValue(overrides.flagOff !== true);
  return {
    now: NOW,
    environment: { name: "app-env", features: {} },
    freshness: "freshness" in overrides ? overrides.freshness : FRESHNESS,
    manifest:
      "manifest" in overrides
        ? overrides.manifest
        : { digest: "ab12cd34", sizeBytes: 4096 },
    evidence: evidenceOf(overrides.drills ?? [PASSING_DRILL]),
  };
}

describe("the restorable rule answers restorable only when all three hold", () => {
  test.each(CASES)(
    "restorable is $restorable when $case",
    async ({ overrides, restorable, reason }) => {
      const verdict = await restorableBackup("app", inputsFor(overrides));
      if (restorable) {
        expect(verdict).toEqual({ restorable: true, database: "app" });
        return;
      }
      expect(verdict).toEqual({
        restorable: false,
        database: "app",
        reason: expect.stringContaining(reason ?? ""),
      });
    },
  );

  test("the rule reads the database-backups flag of the environment through featureEnabled", async () => {
    const inputs = inputsFor({});
    await restorableBackup("app", inputs);
    expect(featureEnabled).toHaveBeenCalledWith(
      inputs.environment,
      "database-backups",
    );
  });

  test("a freshness record for another database does not make this database restorable", async () => {
    const verdict = await restorableBackup("billing", inputsFor({}));
    expect(verdict).toEqual({
      restorable: false,
      database: "billing",
      reason: expect.stringContaining("no freshness record"),
    });
  });

  test("an unreadable freshness time fails closed, so the backup is not restorable", async () => {
    const verdict = await restorableBackup(
      "app",
      inputsFor({ freshness: { ...FRESHNESS, time: "not a time" } }),
    );
    expect(verdict.restorable).toBe(false);
  });
});
