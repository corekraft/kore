import { describe, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import type {
  DrillEvidenceReader,
  DrillEvidenceRecord,
} from "./backup-evidence.js";
import { restorableBackup } from "./backup-restorable.js";
import { freshnessNamespace } from "./backup-records.js";
import type { FreshnessRecord } from "./backup-records.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

const NOW = new Date("2026-12-06T12:00:00.000Z");

const DIGEST = "ab12cd34".repeat(8);
const OTHER_DIGEST = "ffff0000".repeat(8);

const TIME = "2026-12-06T04:00:00.000Z";

const FRESHNESS: FreshnessRecord = {
  database: "app",
  manifestDigest: DIGEST,
  sizeBytes: 4096,
  time: TIME,
  uploadDigest: DIGEST,
  uploadSizeBytes: 4096,
};

const PASSING_DRILL: DrillEvidenceRecord = {
  source: "controller",
  time: "2026-12-01T12:00:00.000Z",
  database: "app",
  result: "passed",
};

const CANARY_DRILL: DrillEvidenceRecord = {
  source: "weekly-canary",
  time: "2026-12-05T12:00:00.000Z",
  database: "canary",
  result: "passed",
};

interface CaseOverrides {
  freshness?: FreshnessRecord | undefined;
  drills?: readonly DrillEvidenceRecord[];
  flagOff?: boolean;
}

interface RestorableCase {
  case: string;
  overrides: CaseOverrides;
  restorable: boolean;
  reason?: string;
}

const withUpload = (uploadDigest: string): FreshnessRecord => ({
  ...FRESHNESS,
  uploadDigest,
});

const CASES: readonly RestorableCase[] = [
  {
    case: "the manifest pair and the upload pair agree, the backup is under 24 hours old, and a passing drill is under 30 days old",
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
    case: "the manifest digest differs from the upload digest",
    overrides: { freshness: { ...FRESHNESS, manifestDigest: OTHER_DIGEST } },
    restorable: false,
    reason: "differs from the upload the job recorded",
  },
  {
    case: "the manifest size differs from the upload size",
    overrides: { freshness: { ...FRESHNESS, sizeBytes: 4097 } },
    restorable: false,
    reason: "differs from the upload the job recorded",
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
    reason: "no passing restore drill of any database",
  },
  {
    case: "the only passing drill is 31 days old and of billing",
    overrides: {
      drills: [
        {
          ...PASSING_DRILL,
          database: "billing",
          time: "2026-11-05T12:00:00.000Z",
        },
      ],
    },
    restorable: false,
    reason: "billing",
  },
  {
    case: "the only drill is a failed one",
    overrides: { drills: [{ ...PASSING_DRILL, result: "failed" }] },
    restorable: false,
    reason: "no passing restore drill of any database",
  },
  {
    case: "the only drill is dated after now, so it is a stray record and not a drill that ran",
    overrides: {
      drills: [{ ...PASSING_DRILL, time: "2026-12-07T12:00:00.000Z" }],
    },
    restorable: false,
    reason: "dated after now",
  },
  {
    case: "a passing controller drill of another database is under 30 days old",
    overrides: { drills: [{ ...PASSING_DRILL, database: "billing" }] },
    restorable: true,
  },
  {
    case: "a passing weekly-canary drill of the canary database is under 30 days old",
    overrides: { drills: [CANARY_DRILL] },
    restorable: true,
  },
  {
    case: "the database has no freshness record",
    overrides: { freshness: undefined },
    restorable: false,
    reason: "no freshness record",
  },
  {
    case: "the freshness record has no upload pair",
    overrides: {
      freshness: {
        database: "app",
        manifestDigest: DIGEST,
        sizeBytes: 4096,
        time: TIME,
      },
    },
    restorable: false,
    reason: "did not record the upload",
  },
  {
    case: "the freshness record has an upload digest but no upload size",
    overrides: {
      freshness: {
        database: "app",
        manifestDigest: DIGEST,
        sizeBytes: 4096,
        time: TIME,
        uploadDigest: DIGEST,
      },
    },
    restorable: false,
    reason: "did not record the upload",
  },
  {
    case: "the freshness record has an upload size but no upload digest",
    overrides: {
      freshness: {
        database: "app",
        manifestDigest: DIGEST,
        sizeBytes: 4096,
        time: TIME,
        uploadSizeBytes: 4096,
      },
    },
    restorable: false,
    reason: "is missing",
  },
  {
    case: "the signed upload digest is UNSIGNED-PAYLOAD",
    overrides: { freshness: withUpload("UNSIGNED-PAYLOAD") },
    restorable: false,
    reason: "UNSIGNED-PAYLOAD",
  },
  {
    case: "the signed upload digest is a streaming token",
    overrides: { freshness: withUpload("STREAMING-AWS4-HMAC-SHA256-PAYLOAD") },
    restorable: false,
    reason: "STREAMING-AWS4-HMAC-SHA256-PAYLOAD",
  },
  {
    case: "the signed upload digest is the right digest in upper case",
    overrides: { freshness: withUpload(DIGEST.toUpperCase()) },
    restorable: false,
    reason: "lowercase hex",
  },
  {
    case: "the signed upload digest is not hex",
    overrides: { freshness: withUpload("not-a-digest") },
    restorable: false,
    reason: "lowercase hex",
  },
];

function evidenceOf(
  drills: readonly DrillEvidenceRecord[],
): DrillEvidenceReader {
  return { read: vi.fn(async () => drills) };
}

function inputsFor(overrides: CaseOverrides) {
  vi.mocked(featureEnabled).mockReturnValue(overrides.flagOff !== true);
  return {
    now: NOW,
    environment: { name: "app-env", features: {} },
    freshness: "freshness" in overrides ? overrides.freshness : FRESHNESS,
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
});

describe("the restorable rule's inputs and refusals", () => {
  test("the rule reads the database-backups flag of the environment through featureEnabled", async () => {
    const inputs = inputsFor({});
    await restorableBackup("app", inputs);
    expect(featureEnabled).toHaveBeenCalledWith(
      inputs.environment,
      "database-backups",
    );
  });

  test("a database with no freshness record is refused, and the refusal names the namespace the record is read from", async () => {
    const verdict = await restorableBackup(
      "app",
      inputsFor({ freshness: undefined }),
    );
    expect(verdict).toEqual({
      restorable: false,
      database: "app",
      reason: expect.stringContaining(freshnessNamespace),
    });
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

  test("a write checksum refusal names the signed header and how to clear it", async () => {
    const verdict = await restorableBackup(
      "app",
      inputsFor({ freshness: withUpload("UNSIGNED-PAYLOAD") }),
    );
    expect(verdict).toEqual({
      restorable: false,
      database: "app",
      reason: expect.stringContaining("x-amz-content-sha256"),
    });
    expect(verdict).toEqual({
      restorable: false,
      database: "app",
      reason: expect.stringContaining("sign the SHA-256 of the exact bytes"),
    });
  });

  test("a drill refusal names the database and source of the newest passing drill", async () => {
    const verdict = await restorableBackup(
      "app",
      inputsFor({
        drills: [{ ...CANARY_DRILL, time: "2026-11-05T12:00:00.000Z" }],
      }),
    );
    expect(verdict).toEqual({
      restorable: false,
      database: "app",
      reason: expect.stringContaining("weekly-canary drill of canary"),
    });
  });
});
