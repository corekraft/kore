import {
  splitByExpiry,
  type ImageScanIgnoreEntry,
} from "./image-scan-ignore.js";

export interface GrypeFinding {
  target: string;
  id: string;
  severity: "Critical" | "High";
  fixed: boolean;
}

export interface TargetScan {
  target: string;
  status: "scanned" | "failed" | "incomplete";
  findings: GrypeFinding[];
  problem?: string;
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
  scans: TargetScan[];
  ignore: ImageScanIgnoreEntry[];
  ignoreProblem?: string | undefined;
}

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
      id: vulnerability.id,
      severity: vulnerability.severity as "Critical" | "High",
      fixed: vulnerability.fix?.state === "fixed",
    }));
}

export function judgeImageScan(input: ImageScanInput): ImageScanVerdict {
  const findings = input.scans.flatMap((scan) => scan.findings);
  const { active, expired } = splitByExpiry(
    input.ignore,
    input.now.slice(0, 10),
  );
  const accepted = new Set(active.map((entry) => entry.vulnerability));
  const blocking: string[] = [];
  if (input.ignoreProblem) {
    blocking.push(input.ignoreProblem);
  }
  for (const scan of input.scans) {
    if (scan.status !== "scanned") {
      blocking.push(
        `${scan.target}: scan ${scan.status}: ${scan.problem ?? "no cause was recorded"} Read the scan step log, then scan again.`,
      );
    }
  }
  for (const finding of findings) {
    if (finding.fixed && !accepted.has(finding.id)) {
      blocking.push(
        `${finding.target}: ${finding.id} has a fix and no accepted entry. Fix the image, or accept the finding with a reason and an expiry date in ${ignoreFile}.`,
      );
    }
  }
  for (const entry of expired) {
    if (findings.some((finding) => finding.id === entry.vulnerability)) {
      blocking.push(
        `Ignore entry ${entry.vulnerability} expired on ${entry.expires}, and a built image still has the finding. Renew the entry with a reason and a new date, or fix the image.`,
      );
    }
  }
  return {
    mode: "audit",
    refuses: false,
    findings,
    missing: findings.filter(
      (finding) => !finding.fixed && !accepted.has(finding.id),
    ),
    expired,
    blocking,
  };
}

export function renderImageScanVerdict(verdict: ImageScanVerdict): string {
  const found = (finding: GrypeFinding) =>
    `- ${finding.id} in ${finding.target}: ${finding.severity}, ${finding.fixed ? "fixed" : "no fix"}`;
  return [
    "# Release image vulnerability report",
    "",
    "Mode: audit. Nothing is refused.",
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
