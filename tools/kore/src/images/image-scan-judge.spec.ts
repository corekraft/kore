import { expect, test } from "vitest";
import type { ImageScanIgnoreEntry } from "./image-scan-ignore.js";
import {
  databaseCause,
  databaseProblem,
  judgeImageScan,
  parseGrypeFindings,
  renderImageScanVerdict,
  type DatabaseCheck,
  type TargetScan,
} from "./image-scan-judge.js";

const now = "2027-01-10T06:00:00Z";
const freshDatabase: DatabaseCheck = {
  status: {
    schemaVersion: "v6.1.3",
    built: "2027-01-09T12:00:00Z",
    from: "https://example.invalid/vulnerability-db.tar.zst",
  },
};
const fixedCritical = {
  target: "reference",
  id: "CVE-2026-0001",
  severity: "Critical" as const,
  fixed: true,
};
const unfixedHigh = {
  target: "reference",
  id: "CVE-2026-0002",
  severity: "High" as const,
  fixed: false,
};
const scanned = (findings: TargetScan["findings"]): TargetScan => ({
  target: "reference",
  status: "scanned",
  findings,
});
const accepted: ImageScanIgnoreEntry = {
  vulnerability: "CVE-2026-0001",
  reason:
    "The fixed version needs a major upgrade, scheduled for the next release",
  expires: "2027-02-01",
};

function grypeReport(
  ...matches: [id: string, severity: string, state: string][]
) {
  return JSON.stringify({
    matches: matches.map(([id, severity, state]) => ({
      vulnerability: { id, severity, fix: { state, versions: [] } },
    })),
  });
}

test("reads each Critical and High match of a Grype report with whether a fix exists", () => {
  const report = grypeReport(
    ["CVE-2026-0001", "Critical", "fixed"],
    ["CVE-2026-0002", "High", "not-fixed"],
    ["CVE-2026-0003", "Medium", "fixed"],
  );
  expect(parseGrypeFindings("reference", report)).toEqual([
    fixedCritical,
    unfixedHigh,
  ]);
});

test("reads a Grype report with no match list as an incomplete scan", () => {
  expect(parseGrypeFindings("reference", "{}")).toBeUndefined();
});

test("names a fixed Critical finding with no accepted entry as blocking after the switch", () => {
  const verdict = judgeImageScan({
    now,
    database: freshDatabase,
    scans: [scanned([fixedCritical])],
    ignore: [],
  });
  expect(verdict.blocking).toEqual([
    "reference: CVE-2026-0001 has a fix and no accepted entry. Fix the image, or accept the finding with a reason and an expiry date in infra/catalog/image-scan-ignore.json.",
  ]);
});

test("lists a High finding with no fix and no accepted entry as missing, and blocks nothing for it", () => {
  const verdict = judgeImageScan({
    now,
    database: freshDatabase,
    scans: [scanned([unfixedHigh])],
    ignore: [],
  });
  expect(verdict.missing).toEqual([unfixedHigh]);
  expect(verdict.blocking).toEqual([]);
});

test("accepts a fixed finding that an active entry names", () => {
  const verdict = judgeImageScan({
    now,
    database: freshDatabase,
    scans: [scanned([fixedCritical])],
    ignore: [accepted],
  });
  expect(verdict.blocking).toEqual([]);
  expect(verdict.missing).toEqual([]);
});

test("names an expired entry as blocking when a built image still has its finding", () => {
  const verdict = judgeImageScan({
    now,
    database: freshDatabase,
    scans: [scanned([fixedCritical])],
    ignore: [{ ...accepted, expires: "2027-01-01" }],
  });
  expect(verdict.expired).toEqual([{ ...accepted, expires: "2027-01-01" }]);
  expect(verdict.blocking).toContainEqual(
    expect.stringContaining("Ignore entry CVE-2026-0001 expired on 2027-01-01"),
  );
});

test("does not block on an expired entry that no built image has as a finding", () => {
  const verdict = judgeImageScan({
    now,
    database: freshDatabase,
    scans: [scanned([])],
    ignore: [{ ...accepted, expires: "2027-01-01" }],
  });
  expect(verdict.expired).toHaveLength(1);
  expect(verdict.blocking).toEqual([]);
});

test("names a database built more than five days before the scan as blocking", () => {
  expect(
    databaseProblem(
      { status: { ...freshDatabase.status!, built: "2027-01-04T05:59:59Z" } },
      now,
    ),
  ).toContain("more than five days before this scan");
});

test("accepts a database built exactly five days before the scan", () => {
  expect(
    databaseProblem(
      { status: { ...freshDatabase.status!, built: "2027-01-05T06:00:00Z" } },
      now,
    ),
  ).toBeUndefined();
});

test("names a database that cannot be read as blocking, with its problem and one fix for its cause", () => {
  const verdict = judgeImageScan({
    now,
    database: {
      problem: "grype db status failed: no database.",
    },
    scans: [scanned([])],
    ignore: [],
  });
  expect(verdict.blocking).toEqual([
    "grype db status failed: no database. Run grype db update, then scan again.",
  ]);
});

test("names a database built more than five days before the scan as blocking, with one fix for its cause", () => {
  const verdict = judgeImageScan({
    now,
    database: {
      status: { ...freshDatabase.status!, built: "2027-01-04T05:59:59Z" },
    },
    scans: [scanned([])],
    ignore: [],
  });
  expect(verdict.blocking).toEqual([
    "The vulnerability database was built 2027-01-04T05:59:59Z, more than five days before this scan. Run grype db update, then scan again.",
  ]);
});

test("states a database problem without a fix, which the judge adds for its cause", () => {
  expect(
    databaseProblem(
      { status: { ...freshDatabase.status!, built: "2027-01-04T05:59:59Z" } },
      now,
    ),
  ).toBe(
    "The vulnerability database was built 2027-01-04T05:59:59Z, more than five days before this scan.",
  );
});

test("names an empty list of scans as blocking, with its fix", () => {
  const verdict = judgeImageScan({
    now,
    database: freshDatabase,
    scans: [],
    ignore: [],
  });
  expect(verdict.blocking).toEqual([
    "No image was scanned, so nothing is checked. Build the images in the release job, then scan again.",
  ]);
});

test("names an ignore file that cannot be read as blocking", () => {
  const verdict = judgeImageScan({
    now,
    database: freshDatabase,
    scans: [scanned([])],
    ignore: [],
    ignoreProblem:
      "The image scan ignore file cannot be read. Restore infra/catalog/image-scan-ignore.json, then scan again.",
  });
  expect(verdict.blocking).toEqual([
    "The image scan ignore file cannot be read. Restore infra/catalog/image-scan-ignore.json, then scan again.",
  ]);
});

test("names a failed scan as blocking, with its problem and a fix for its cause", () => {
  const verdict = judgeImageScan({
    now,
    database: freshDatabase,
    scans: [
      {
        target: "backstage",
        status: "failed",
        findings: [],
        problem: "Syft exited with code 1.",
        cause: "image not readable",
      },
    ],
    ignore: [],
  });
  expect(verdict.blocking).toEqual([
    "backstage: scan failed: Syft exited with code 1. Build the image locally, then scan again.",
  ]);
});

test("names an incomplete scan as blocking, with its problem and a fix for its cause", () => {
  const verdict = judgeImageScan({
    now,
    database: freshDatabase,
    scans: [
      {
        target: "kore-backup",
        status: "incomplete",
        findings: [],
        problem: "the SBOM lists no package.",
        cause: "scan incomplete",
      },
    ],
    ignore: [],
  });
  expect(verdict.blocking).toEqual([
    "kore-backup: scan incomplete: the SBOM lists no package. Read the scan step log, fix the image or the scanner, then scan again.",
  ]);
});

test("reads the cause database out of date for a database built more than five days before the scan", () => {
  expect(
    databaseCause(
      {
        status: {
          schemaVersion: "v6.1.3",
          built: "2026-12-01T00:00:00Z",
          from: "https://example.invalid/vulnerability-db.tar.zst",
        },
      },
      now,
    ),
  ).toBe("database out of date");
});

test("reads no cause for a database built within five days before the scan", () => {
  expect(databaseCause(freshDatabase, now)).toBeUndefined();
});

test("keeps the cause that a database check names, whatever its build date", () => {
  expect(
    databaseCause({ cause: "database missing", problem: "No database." }, now),
  ).toBe("database missing");
});

test("refuses no release in audit mode, even with blocking findings", () => {
  const verdict = judgeImageScan({
    now,
    database: freshDatabase,
    scans: [scanned([fixedCritical])],
    ignore: [],
  });
  expect(verdict.mode).toBe("audit");
  expect(verdict.refuses).toBe(false);
  expect(verdict.blocking).toHaveLength(1);
});

test("renders each finding, missing entry, expired entry and the database record", () => {
  const text = renderImageScanVerdict(
    judgeImageScan({
      now,
      database: freshDatabase,
      scans: [scanned([fixedCritical, unfixedHigh])],
      ignore: [{ ...accepted, expires: "2027-01-01" }],
    }),
    freshDatabase,
  );
  expect(text).toContain("CVE-2026-0001 in reference: Critical, fixed");
  expect(text).toContain("CVE-2026-0002 in reference: High, no fix");
  expect(text).toContain("## Missing accepted entries");
  expect(text).toContain("Ignore entry CVE-2026-0001 expired on 2027-01-01");
  expect(text).toContain("# Release image vulnerability report");
  expect(text).toContain("schemaVersion v6.1.3, built 2027-01-09T12:00:00Z");
  expect(text).toContain("Mode: audit. Nothing is refused.");
});
