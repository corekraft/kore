import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findRoot } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { detectDocument, type Finding } from "./plaintext-document.js";

export interface PlaintextSource {
  trackedPaths(): Promise<string[]>;
  headText(path: string): Promise<string>;
}

export interface PlaintextScanInput {
  runner: Runner;
  dir: string;
}

const TRUFFLEHOG_ARGS = [
  "filesystem",
  "--json",
  "--no-update",
  "--no-verification",
  "--no-color",
];
const RULE_FILE = "tools/image-secret-scan/rules.yaml";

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

async function tokenFindings(
  runner: Runner,
  dir: string,
  paths: string[],
): Promise<Finding[]> {
  if (paths.length === 0) {
    return [];
  }
  const files = new Map(paths.map((path) => [join(dir, path), path]));
  const platform = await findRoot(dirname(fileURLToPath(import.meta.url)));
  let stdout: string;
  try {
    ({ stdout } = await runner.run("trufflehog", [
      ...TRUFFLEHOG_ARGS,
      `--config=${join(platform, RULE_FILE)}`,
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

function toFinding(line: string, files: Map<string, string>): Finding {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    throw new Error(
      "plaintext scan: trufflehog printed a line that is not JSON, so the scan cannot be trusted",
    );
  }
  const filesystem = field(
    field(field(parsed, "SourceMetadata"), "Data"),
    "Filesystem",
  );
  const file = field(filesystem, "file");
  const lineNumber = field(filesystem, "line");
  const detector = detectorOf(parsed);
  const path = typeof file === "string" ? files.get(file) : undefined;
  if (
    path === undefined ||
    typeof lineNumber !== "number" ||
    typeof detector !== "string"
  ) {
    throw new Error(
      "plaintext scan: trufflehog reported a finding with no tracked file, line or detector name, so the scan cannot be trusted",
    );
  }
  return { path, line: lineNumber, rule: `plaintext-secret:${detector}` };
}

function detectorOf(parsed: unknown): unknown {
  const name = field(parsed, "DetectorName");
  const custom = field(field(parsed, "ExtraData"), "name");
  return name === "CustomRegex" && typeof custom === "string" ? custom : name;
}

function field(value: unknown, name: string): unknown {
  return isObject(value) ? value[name] : undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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
