// ADR: 0167
// The plaintext scan of an application repository: an app holds no secret value, encrypted or
// not, so a literal token, a private key, a SOPS document or an encrypted SOPS value is a finding.
// TruffleHog (pinned in .mise.toml) finds literal tokens through the runner; a pure detector finds
// SOPS documents and private-key headers. A finding is reported as path, line and rule, never as
// the value, and TruffleHog's Raw field is never read.
import { join } from "node:path";
import { CommandError, type Runner } from "../runtime/index.js";

/** One finding: the file, the line, and the rule that found it. The value is never part of it. */
export interface Finding {
  path: string;
  line: number;
  rule: string;
}

/** The tracked tree the scan reads: its paths, and each file's text at HEAD. */
export interface PlaintextSource {
  trackedPaths(): Promise<string[]>;
  headText(path: string): Promise<string>;
}

export interface PlaintextScanInput {
  runner: Runner;
  /** The app directory the tracked paths are relative to; TruffleHog reads its files there. */
  dir: string;
}

const TRUFFLEHOG_ARGS = [
  "filesystem",
  "--json",
  "--no-update",
  "--no-verification",
  "--no-color",
];
const PRIVATE_KEY = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY( BLOCK)?-----/;
const SOPS_ENCRYPTED = /\bENC\[[A-Z0-9_]+,/;
const TOP_LEVEL_SOPS = /^sops:\s*$/;
const TOP_LEVEL_KEY = /^[^\s#]/;
const SOPS_METADATA = /^\s+(mac|lastmodified):/;

/** The failures the plaintext scan reports, one per finding, as "<path>:<line>: <rule>". */
export async function plaintextFailures(
  source: PlaintextSource,
  input: PlaintextScanInput,
): Promise<string[]> {
  const paths = await source.trackedPaths();
  const documents: Finding[] = [];
  for (const path of paths) {
    documents.push(...detectDocument(path, await source.headText(path)));
  }
  const tokens = await tokenFindings(input.runner, input.dir, paths);
  return [...tokens, ...documents].sort(byLocation).map(formatFinding);
}

/** The findings a file's text holds by its own shape: private-key headers and SOPS documents. */
export function detectDocument(path: string, text: string): Finding[] {
  const findings: Finding[] = [];
  let sopsLine: number | undefined;
  let inSops = false;
  let sopsMetadata = false;
  text.split("\n").forEach((line, index) => {
    const number = index + 1;
    if (PRIVATE_KEY.test(line)) {
      findings.push({ path, line: number, rule: "private-key" });
    }
    if (SOPS_ENCRYPTED.test(line)) {
      findings.push({ path, line: number, rule: "sops-encrypted-value" });
    }
    if (TOP_LEVEL_SOPS.test(line)) {
      sopsLine = number;
      inSops = true;
    } else if (TOP_LEVEL_KEY.test(line)) {
      inSops = false;
    } else if (inSops && SOPS_METADATA.test(line)) {
      sopsMetadata = true;
    }
  });
  if (sopsLine !== undefined && sopsMetadata) {
    findings.push({ path, line: sopsLine, rule: "sops-document" });
  }
  return findings.sort(byLocation);
}

/** TruffleHog's findings for the tracked files, run once over all of them, with no network. */
async function tokenFindings(
  runner: Runner,
  dir: string,
  paths: string[],
): Promise<Finding[]> {
  if (paths.length === 0) {
    return [];
  }
  const files = new Map(paths.map((path) => [join(dir, path), path]));
  let stdout: string;
  try {
    ({ stdout } = await runner.run("trufflehog", [
      ...TRUFFLEHOG_ARGS,
      ...files.keys(),
    ]));
  } catch (error) {
    throw scanError(error);
  }
  return stdout
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => toFinding(line, files));
}

interface TruffleHogResult {
  DetectorName?: string;
  SourceMetadata?: {
    Data?: { Filesystem?: { file?: string; line?: number } };
  };
}

/** One TruffleHog JSON line as a finding; its Raw value is never read. */
function toFinding(line: string, files: Map<string, string>): Finding {
  let result: TruffleHogResult;
  try {
    result = JSON.parse(line) as TruffleHogResult;
  } catch {
    throw new Error(
      "plaintext scan: trufflehog printed a line that is not JSON, so the scan cannot be trusted",
    );
  }
  const filesystem = result.SourceMetadata?.Data?.Filesystem;
  const path =
    filesystem?.file === undefined ? undefined : files.get(filesystem.file);
  if (
    path === undefined ||
    filesystem?.line === undefined ||
    result.DetectorName === undefined
  ) {
    throw new Error(
      "plaintext scan: trufflehog reported a finding with no tracked file, line or detector name, so the scan cannot be trusted",
    );
  }
  return {
    path,
    line: filesystem.line,
    rule: `plaintext-secret:${result.DetectorName}`,
  };
}

function scanError(error: unknown): Error {
  if (error instanceof CommandError) {
    const stderr = error.result.stderr.trim() || "no output";
    return new Error(
      `plaintext scan: trufflehog 3.99.7 failed (exit ${error.result.code}): ${stderr}`,
    );
  }
  const cause = error instanceof Error ? error.message : String(error);
  return new Error(
    `plaintext scan needs trufflehog 3.99.7 on PATH, pinned in .mise.toml; install it and rerun: ${cause}`,
  );
}

function formatFinding(finding: Finding): string {
  return `${finding.path}:${finding.line}: ${finding.rule}`;
}

function byLocation(a: Finding, b: Finding): number {
  return (
    compareText(a.path, b.path) ||
    a.line - b.line ||
    compareText(a.rule, b.rule)
  );
}

function compareText(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}
