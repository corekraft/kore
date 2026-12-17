import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { DrillEvidence, DrillEvidenceRecord } from "./backup-evidence.js";

function isMissing(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

function isRecord(value: unknown): value is DrillEvidenceRecord {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    (record["source"] === "controller" ||
      record["source"] === "weekly-canary") &&
    typeof record["time"] === "string" &&
    typeof record["database"] === "string" &&
    (record["result"] === "passed" || record["result"] === "failed")
  );
}

function recordOf(
  line: string,
  path: string,
  number: number,
): DrillEvidenceRecord {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch (error) {
    throw new Error(
      `${path} line ${number} is not a drill record: ${error instanceof Error ? error.message : String(error)}; the file is append-only, so fix that line by hand and nothing was read`,
      { cause: error },
    );
  }
  if (!isRecord(value)) {
    throw new Error(
      `${path} line ${number} is not a drill record: it must name a source (controller or weekly-canary), a time, a database and a result (passed or failed); the file is append-only, so fix that line by hand and nothing was read`,
    );
  }
  return value;
}

export function drillEvidenceStore(path: string): DrillEvidence {
  return {
    async append(record) {
      await mkdir(dirname(path), { recursive: true });
      await appendFile(path, `${JSON.stringify(record)}\n`);
    },
    async read() {
      let text: string;
      try {
        text = await readFile(path, "utf8");
      } catch (error) {
        if (isMissing(error)) {
          return [];
        }
        throw error;
      }
      return text
        .split("\n")
        .filter((line) => line !== "")
        .map((line, index) => recordOf(line, path, index + 1));
    },
  };
}
