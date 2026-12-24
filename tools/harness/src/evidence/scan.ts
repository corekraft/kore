import { existsSync } from "node:fs";
import { join } from "node:path";

export const SCAN_ARGS = [
  "stdin",
  "--results=verified,unknown,unverified",
  "--no-update",
  "--no-verification",
  "--no-ignore-tag",
  "--fail",
  "--no-color",
  "--json",
] as const;

export const RULE_FILE = "tools/image-secret-scan/rules.yaml";

export function scanArgs(
  root: string,
  exists: (path: string) => boolean = existsSync,
): string[] {
  const rules = join(root, RULE_FILE);
  if (!exists(rules)) {
    throw new Error(
      `The secret scan has no rule file at ${rules}, so nothing is scanned. Restore it with git checkout -- ${RULE_FILE}, then rerun the scan.`,
    );
  }
  return [...SCAN_ARGS, `--config=${rules}`];
}

export const FINDINGS_EXIT = 183;

export interface Finding {
  detector: string;
  raw: string;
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
    if (
      typeof record === "object" &&
      record !== null &&
      typeof record["DetectorName"] === "string" &&
      typeof record["Raw"] === "string"
    ) {
      const extra = record["ExtraData"] as
        Record<string, unknown> | null | undefined;
      const custom =
        record["DetectorName"] === "CustomRegex" ? extra?.["name"] : undefined;
      found.push({
        detector: typeof custom === "string" ? custom : record["DetectorName"],
        raw: record["Raw"],
      });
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
