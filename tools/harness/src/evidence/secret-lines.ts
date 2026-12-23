import type { Runner } from "../runtime/index.js";
import { FINDINGS_EXIT, SCAN_ARGS, findingsOf } from "./scan.js";

export interface SecretLine {
  file: string;
  line: number | null;
  detector: string;
}

function lineOf(text: string, raw: string): number | null {
  const at = raw === "" ? -1 : text.indexOf(raw);
  return at < 0 ? null : text.slice(0, at).split("\n").length;
}

export class SecretScanError extends Error {}

export async function secretLines(
  file: string,
  text: string,
  runner: Runner,
  root: string,
): Promise<SecretLine[]> {
  let done;
  try {
    done = await runner.run("trufflehog", [...SCAN_ARGS], {
      input: text,
      cwd: root,
    });
  } catch (error) {
    throw new SecretScanError(
      `The secret scan could not start trufflehog for ${file}: ${error instanceof Error ? error.message : String(error)}. Install the pinned scanner with mise (mise install), then rerun.`,
    );
  }
  if (done.code !== 0 && done.code !== FINDINGS_EXIT) {
    throw new SecretScanError(
      `The secret scan could not scan ${file} (exit ${done.code}): ${done.stderr.trim() || "no output"}. Install the pinned scanner with mise (mise install), then rerun.`,
    );
  }
  return findingsOf(done.stdout).map((found) => ({
    file,
    line: lineOf(text, found.raw),
    detector: found.detector,
  }));
}

export function secretLineMessage(found: SecretLine): string {
  const where =
    found.line === null
      ? "at a line the scan could not place"
      : `at line ${found.line}`;
  return `${found.file} holds a secret the scan flags (${found.detector}) ${where}. The value is not shown. Remove the value from the file, and rotate it if it is live.`;
}
