import {
  splitByExpiry,
  type ImageScanIgnoreEntry,
} from "./image-scan-ignore.js";

export interface GrypeFinding {
  target: string;
  digest?: string;
  id: string;
  severity: "Critical" | "High";
  fixed: boolean;
}

export type ScanCause =
  | "tool missing"
  | "image not readable"
  | "database missing"
  | "database out of date"
  | "scan incomplete";

export const fixByCause: Record<ScanCause, string> = {
  "tool missing": "Install Syft and Grype, then scan again.",
  "image not readable": "Build the image locally, then scan again.",
  "database missing": "Run grype db update, then scan again.",
  "database out of date": "Run grype db update, then scan again.",
  "scan incomplete":
    "Read the scan step log, fix the image or the scanner, then scan again.",
};

export function fixFor(cause: ScanCause | undefined): string {
  return cause ? fixByCause[cause] : "Read the scan step log, then scan again.";
}

export interface TargetScan {
  target: string;
  status: "scanned" | "failed" | "incomplete";
  findings: GrypeFinding[];
  problem?: string;
  cause?: ScanCause;
}

export interface DatabaseStatus {
  schemaVersion: string;
  built: string;
  from: string;
}

export interface DatabaseCheck {
  status?: DatabaseStatus;
  problem?: string;
  cause?: ScanCause;
}

export interface ImageScanVerdict {
  mode: "audit";
  refuses: false;
  findings: GrypeFinding[];
  missing: GrypeFinding[];
  expired: ImageScanIgnoreEntry[];
  blocking: string[];
}

export interface ImageScanInput {
  now: string;
  database: DatabaseCheck;
  scans: TargetScan[];
  ignore: ImageScanIgnoreEntry[];
  ignoreProblem?: string | undefined;
}

const maxDatabaseAgeMs = 5 * 24 * 60 * 60 * 1000;
const ignoreFile = "infra/catalog/image-scan-ignore.json";

interface GrypeMatch {
  vulnerability: {
    id: string;
    severity: string;
    fix?: { state?: string };
  };
}

export function parseGrypeFindings(
  target: string,
  grypeReport: string,
  digest?: string,
): GrypeFinding[] | undefined {
  const { matches } = JSON.parse(grypeReport) as { matches?: GrypeMatch[] };
  if (!Array.isArray(matches)) {
    return undefined;
  }
  return matches
    .filter(({ vulnerability }) =>
      ["Critical", "High"].includes(vulnerability.severity),
    )
    .map(({ vulnerability }) => ({
      target,
      ...(digest ? { digest } : {}),
      id: vulnerability.id,
      severity: vulnerability.severity as "Critical" | "High",
      fixed: vulnerability.fix?.state === "fixed",
    }));
}

export function databaseProblem(
  check: DatabaseCheck,
  now: string,
): string | undefined {
  if (check.problem) {
    return check.problem;
  }
  const built = check.status?.built ?? "";
  const ageMs = Date.parse(now) - Date.parse(built);
  if (Number.isNaN(ageMs)) {
    return "The vulnerability database has no readable build date.";
  }
  if (ageMs > maxDatabaseAgeMs) {
    return `The vulnerability database was built ${built}, more than five days before this scan.`;
  }
  return undefined;
}

export function databaseCause(
  check: DatabaseCheck,
  now: string,
): ScanCause | undefined {
  if (check.cause) {
    return check.cause;
  }
  if (check.problem) {
    return "database missing";
  }
  return databaseProblem(check, now) ? "database out of date" : undefined;
}

export function judgeImageScan(input: ImageScanInput): ImageScanVerdict {
  const findings = input.scans.flatMap((scan) => scan.findings);
  const { active, expired } = splitByExpiry(
    input.ignore,
    input.now.slice(0, 10),
  );
  const accepts = (finding: GrypeFinding) =>
    active.some((entry) => acceptsFinding(entry, finding));
  const blocking: string[] = [];
  if (input.ignoreProblem) {
    blocking.push(input.ignoreProblem);
  }
  if (input.scans.length === 0) {
    blocking.push(
      "No image was scanned, so nothing is checked. Build the images in the release job, then scan again.",
    );
  }
  const database = databaseProblem(input.database, input.now);
  if (database) {
    blocking.push(
      `${database} ${fixFor(databaseCause(input.database, input.now))}`,
    );
  }
  for (const scan of input.scans) {
    if (scan.status !== "scanned") {
      blocking.push(
        `${scan.target}: scan ${scan.status}: ${scan.problem ?? "no cause was recorded"} ${fixFor(scan.cause)}`,
      );
    }
  }
  for (const finding of findings) {
    if (finding.fixed && !accepts(finding)) {
      blocking.push(
        `${finding.target}: ${finding.id} has a fix and no accepted entry. Fix the image, or accept the finding with a reason and an expiry date in ${ignoreFile}.`,
      );
    }
  }
  for (const entry of expired) {
    if (findings.some((finding) => acceptsFinding(entry, finding))) {
      blocking.push(
        `Ignore entry ${entry.vulnerability} expired on ${entry.expires}, and a built image still has the finding. Renew the entry with a reason and a new date, or fix the image.`,
      );
    }
  }
  return {
    mode: "audit",
    refuses: false,
    findings,
    missing: findings.filter((finding) => !finding.fixed && !accepts(finding)),
    expired,
    blocking,
  };
}

function acceptsFinding(
  entry: ImageScanIgnoreEntry,
  finding: GrypeFinding,
): boolean {
  if (entry.vulnerability !== finding.id) {
    return false;
  }
  return (
    entry.image === finding.target ||
    (finding.digest !== undefined && entry.image === finding.digest)
  );
}

export function renderImageScanVerdict(
  verdict: ImageScanVerdict,
  database: DatabaseCheck,
): string {
  const found = (finding: GrypeFinding) =>
    `- ${finding.id} in ${finding.target}: ${finding.severity}, ${finding.fixed ? "fixed" : "no fix"}`;
  const databaseLine = database.status
    ? `Database: schemaVersion ${database.status.schemaVersion}, built ${database.status.built}, from ${database.status.from}`
    : "Database: not read. See the reasons below.";
  return [
    "# Release image vulnerability report",
    "",
    "Mode: audit. Nothing is refused.",
    databaseLine,
    "",
    "## Findings",
    ...section(verdict.findings.map(found)),
    "",
    "## Missing accepted entries",
    ...section(verdict.missing.map(found)),
    "",
    "## Expired ignore entries",
    ...section(
      verdict.expired.map(
        (entry) => `- ${entry.vulnerability} expired on ${entry.expires}.`,
      ),
    ),
    "",
    "## Would stop the release after the switch to enforce",
    ...section(verdict.blocking.map((reason) => `- ${reason}`)),
    "",
  ].join("\n");
}

function section(lines: string[]): string[] {
  return lines.length > 0 ? lines : ["None."];
}
