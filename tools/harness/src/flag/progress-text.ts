import type { FlagRow, ProgressReport } from "./progress.js";

const PROOF_TEXT: Record<FlagRow["proof"], string> = {
  "live-run": "live run recorded",
  "owner-waiver": "owner waiver only, not a live run",
  "release-gate-clearance": "release gate clearance of local proof",
  "nonprod-clearance": "green run on nonprod, clears prod",
  measurement: "measuring in local, no live run yet",
  none: "no live run",
};

function rowLine(row: FlagRow): string {
  const waits =
    row.waitsOn.length === 0 ? "" : `, waits on ${row.waitsOn.join(", ")}`;
  return `  ${row.flag}: ${row.on ? "on" : "off"}, ${PROOF_TEXT[row.proof]}${waits}`;
}

function group(title: string, lines: string[]): string[] {
  return [title, ...(lines.length === 0 ? ["  none."] : lines), ""];
}

function countLine(label: string, rows: FlagRow[]): string {
  const on = rows.filter((row) => row.on).length;
  const proven = rows.filter((row) => row.proof === "live-run").length;
  return `${label} on: ${on} of ${rows.length}, with a live run: ${proven}.`;
}

function nextLine(report: ProgressReport): string {
  if (report.next !== null) {
    return `Next flag to prove: ${report.next.flag} (${report.next.kind} flag).`;
  }
  const unproven = [...report.environmentFlags, ...report.features].some(
    (row) => row.proof !== "live-run",
  );
  return unproven
    ? "Next flag to prove: none; every flag still to prove waits on a flag that is off."
    : "Next flag to prove: none; every applicable flag has a live run.";
}

export function renderProgress(report: ProgressReport): string {
  const production = report.production
    ? "yes, so an owner waiver is not proof (ADR 0147)"
    : "no";
  const lines = [
    `Flag progress for ${report.environment} (${report.path})`,
    `Production: ${production}.`,
    "",
    ...group(
      "Environment flags (activated, not counted as features):",
      report.environmentFlags.map(rowLine),
    ),
    ...group("Feature flags:", report.features.map(rowLine)),
    ...group(
      "Excluded:",
      report.excluded.map(
        (flag) => `  ${flag.flag}: ${flag.status}, ${flag.reason}`,
      ),
    ),
    countLine("Environment flags", report.environmentFlags),
    countLine("Feature flags", report.features),
    `Every applicable feature flag is on: ${report.everyApplicableFlagOn ? "yes" : "no"}.`,
    nextLine(report),
  ];
  return `${lines.join("\n")}\n`;
}
