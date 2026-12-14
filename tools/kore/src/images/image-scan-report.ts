export type ImageSeries = "kore-built" | "mirrored";

export interface ExpiredIgnoreEntry {
  vulnerability: string;
  reason: string;
  expires: string;
}

export interface ScanTarget {
  name: string;
  series: ImageSeries;
  reference: string;
}

export interface TargetFindings {
  target: ScanTarget;
  high: number;
  critical: number;
}

export interface ImageScanReportInput {
  databaseBuilt: string;
  findings: TargetFindings[];
  expired: ExpiredIgnoreEntry[];
}

interface LockedEntry {
  image?: string;
  digest?: string;
  mirror?: string;
}

const seriesHeadings: Record<ImageSeries, string> = {
  "kore-built": "Kore-built images",
  mirrored: "Mirrored images",
};

const seriesOrder = Object.keys(seriesHeadings) as ImageSeries[];

export function targetsFromLock(
  lockText: string,
  series: ImageSeries,
): ScanTarget[] {
  const lock = JSON.parse(lockText) as { entries: Record<string, LockedEntry> };
  return Object.entries(lock.entries).map(([name, entry]) => ({
    name,
    series,
    reference: referenceOf(name, entry),
  }));
}

function referenceOf(name: string, entry: LockedEntry): string {
  const reference =
    entry.mirror ??
    (entry.image && entry.digest ? `${entry.image}@${entry.digest}` : "");
  if (!reference.includes("@sha256:")) {
    throw new Error(
      `Locked entry ${name} has no digest. Pin it by digest in the release lock, then scan again.`,
    );
  }
  return reference;
}

export function countHighAndCritical(grypeReport: string): {
  high: number;
  critical: number;
} {
  const { matches } = JSON.parse(grypeReport) as {
    matches: { vulnerability: { severity: string } }[];
  };
  return {
    high: matches.filter((match) => match.vulnerability.severity === "High")
      .length,
    critical: matches.filter(
      (match) => match.vulnerability.severity === "Critical",
    ).length,
  };
}

export function renderImageScanReport(input: ImageScanReportInput): string {
  const lines = [
    "# Image vulnerability report",
    "",
    "Mode: audit. A finding warns and fails no job or merge.",
    `Vulnerability database built: ${input.databaseBuilt}`,
    "",
  ];
  for (const series of seriesOrder) {
    lines.push(
      `## ${seriesHeadings[series]}`,
      "",
      "| Image | Reference | High | Critical |",
      "| --- | --- | ---: | ---: |",
    );
    for (const finding of inSeries(input.findings, series)) {
      lines.push(
        `| ${finding.target.name} | ${finding.target.reference} | ${finding.high} | ${finding.critical} |`,
      );
    }
    lines.push("");
  }
  lines.push("## Expired ignore entries", "");
  if (input.expired.length === 0) {
    lines.push("None.");
  }
  for (const entry of input.expired) {
    lines.push(
      `- ${entry.vulnerability} expired on ${entry.expires} and is no longer ignored.`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

export function imageScanWarnings(input: {
  findings: TargetFindings[];
  expired: ExpiredIgnoreEntry[];
}): string[] {
  const warnings: string[] = [];
  for (const series of seriesOrder) {
    const rows = inSeries(input.findings, series);
    const high = rows.reduce((sum, row) => sum + row.high, 0);
    const critical = rows.reduce((sum, row) => sum + row.critical, 0);
    if (high + critical > 0) {
      warnings.push(
        `::warning title=Image scan::${seriesHeadings[series]} have ${high} High and ${critical} Critical findings. Read the image scan report.`,
      );
    }
  }
  for (const entry of input.expired) {
    warnings.push(
      `::warning title=Image scan::Ignore entry ${entry.vulnerability} expired on ${entry.expires} and is no longer ignored. Renew it with a reason and a new date, or remove it.`,
    );
  }
  return warnings;
}

function inSeries(findings: TargetFindings[], series: ImageSeries) {
  return findings.filter((finding) => finding.target.series === series);
}
