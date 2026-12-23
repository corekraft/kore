import { join } from "node:path";

const RULE_FILE = "tools/image-secret-scan/rules.yaml";

export const SCAN_ARGS = [
  "stdin",
  `--config=${RULE_FILE}`,
  "--results=verified,unknown,unverified",
  "--no-update",
  "--fail",
  "--no-color",
  "--json",
] as const;

export const FINDINGS_EXIT = 183;

export function scanFix(root: string): string {
  return `The scan reads the rule file ${join(root, RULE_FILE)}: check that the file exists, and install the pinned scanner with \`mise install\``;
}

export interface Finding {
  detector: string;
  raw: string;
}

function detectorOf(record: Record<string, unknown>): unknown {
  const custom = (record["ExtraData"] as { name?: unknown } | null | undefined)
    ?.name;
  return record["DetectorName"] === "CustomRegex" && typeof custom === "string"
    ? custom
    : record["DetectorName"];
}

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
    if (typeof record !== "object" || record === null) {
      continue;
    }
    const detector = detectorOf(record);
    if (typeof detector === "string" && typeof record["Raw"] === "string") {
      found.push({ detector, raw: record["Raw"] });
    }
  }
  return found;
}

export function findingMessage(body: string, finding: Finding): string {
  const at = finding.raw === "" ? -1 : body.indexOf(finding.raw);
  const where =
    at < 0
      ? "at a line the scan could not place"
      : `at line ${body.slice(0, at).split("\n").length} of the body`;
  return `The evidence matched a secret the scan flags (${finding.detector}) ${where}, so nothing was posted. Remove the secret from the command or its output, then rerun harness pr evidence.`;
}
