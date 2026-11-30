// The secret scan over a body before it is posted: the scan task's TruffleHog check, on stdin (ADR 0030, ADR 0195).

/** The arguments of `mise run scan-secrets`'s check, run over the body on standard input. */
export const SCAN_ARGS = [
  "stdin",
  "--results=verified,unknown,unverified",
  "--no-update",
  "--fail",
  "--no-color",
  "--json",
] as const;

/** The exit code TruffleHog gives for a finding under --fail. */
export const FINDINGS_EXIT = 183;

/** One finding: the detector that named it and the text it matched. The text is never shown. */
export interface Finding {
  detector: string;
  raw: string;
}

/** The findings in the scanner's JSON output; its log lines carry no detector and are skipped. */
export function findingsOf(stdout: string): Finding[] {
  const found: Finding[] = [];
  for (const line of stdout.split("\n")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    const record = parsed as Record<string, unknown> | null;
    if (
      typeof record === "object" &&
      record !== null &&
      typeof record["DetectorName"] === "string" &&
      typeof record["Raw"] === "string"
    ) {
      found.push({ detector: record["DetectorName"], raw: record["Raw"] });
    }
  }
  return found;
}

/**
 * Says where a finding is in the body, by line, and never repeats the secret. The line is
 * found by locating the matched text in the body, in this process; the text is not printed.
 */
export function findingMessage(body: string, finding: Finding): string {
  const at = finding.raw === "" ? -1 : body.indexOf(finding.raw);
  const where =
    at < 0
      ? "at a line the scan could not place"
      : `at line ${body.slice(0, at).split("\n").length} of the body`;
  return `The evidence matched a secret the scan flags (${finding.detector}) ${where}, so nothing was posted. Remove the secret from the command or its output, then rerun harness pr evidence.`;
}
