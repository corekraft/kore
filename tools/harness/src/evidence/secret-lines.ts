import type { Runner } from "../runtime/index.js";
import { FINDINGS_EXIT, SCAN_ARGS, findingsOf } from "./scan.js";

const SCANNER_NOT_STARTED = 127;

function actionFor(code: number, stderr: string): string {
  if (code === SCANNER_NOT_STARTED) {
    return "Install the pinned scanner with mise (mise install), then rerun.";
  }
  if (stderr.trim() === "") {
    return "Run 'trufflehog --version'; if it fails, run 'mise install'; then rerun.";
  }
  return "Fix the cause the scanner names, then rerun.";
}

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
  const done = await runner.run("trufflehog", [...SCAN_ARGS], {
    input: text,
    cwd: root,
  });
  if (done.code !== 0 && done.code !== FINDINGS_EXIT) {
    throw new SecretScanError(
      `The secret scan could not scan ${file} (exit ${done.code}): ${done.stderr.trim() || "no output"}. ${actionFor(done.code, done.stderr)}`,
    );
  }
  const found = findingsOf(done.stdout);
  if (done.code === FINDINGS_EXIT && found.length === 0) {
    throw new SecretScanError(
      `The secret scan of ${file} exited ${done.code} with no finding it could read, so the file is not called clean. Run 'trufflehog --version'; if it fails, run 'mise install'; then rerun.`,
    );
  }
  return found.map((item) => ({
    file,
    line: lineOf(text, item.raw),
    detector: item.detector,
  }));
}

export function secretLineMessage(found: SecretLine): string {
  const where =
    found.line === null
      ? "at a line the scan could not place"
      : `at line ${found.line}`;
  return `${found.file} holds a secret the scan flags (${found.detector}) ${where}. The value is not shown. Remove the value from the file, and rotate it if it is live.`;
}
