import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { featureEnabled, type Repository } from "../config/index.js";
import { errorMessage } from "./probe.js";
import { platformUpVersionFenceFlag } from "./version-fence-read.js";

export interface ResetMarker {
  by: string;
  reason: string;
  recordedCommit: string;
}

const markerFileName = "record-reset.yaml";
const COMMIT_ID = /^[0-9a-f]{40}$/;
const KEY_LINE = /^([A-Za-z]+):\s*(.*)$/;

export async function readResetMarker(
  repository: Repository,
): Promise<ResetMarker | undefined> {
  if (!featureEnabled(repository.environment, platformUpVersionFenceFlag)) {
    return undefined;
  }
  const path = join(
    repository.root,
    "infra",
    "environments",
    repository.environment.name,
    markerFileName,
  );
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw new Error(
      `the record-reset marker ${path} cannot be read while the flag \`${platformUpVersionFenceFlag}\` is on: ${errorMessage(error)}. Fix the file's permissions, then rerun platform up.`,
    );
  }
  const values = parseKeys(path, text);
  const recordedCommit = requireKey(values, "recordedCommit", path);
  if (!COMMIT_ID.test(recordedCommit)) {
    throw new Error(
      `the \`recordedCommit\` value ${recordedCommit} in ${path} is not a full commit id. Write the 40-character commit that the version record holds, then rerun platform up.`,
    );
  }
  return {
    by: requireKey(values, "by", path),
    reason: requireKey(values, "reason", path),
    recordedCommit,
  };
}

export function resetNote(repository: Repository, marker: ResetMarker): string {
  return `the version record on ${repository.environment.name} is reset by ${marker.by}, reason: ${marker.reason}. platform up writes the record at generation plus one, and this run's commit may be older than ${marker.recordedCommit}, the commit the record holds.`;
}

function parseKeys(path: string, text: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const line of text.split("\n")) {
    if (line.trim() === "") {
      continue;
    }
    const match = KEY_LINE.exec(line);
    if (match === null) {
      throw new Error(
        `the record-reset marker ${path} has a line that is not key: value, so platform up cannot read it: ${line}. Write each line as key: value, with the keys by, reason and recordedCommit, then rerun platform up.`,
      );
    }
    const [, key = "", value = ""] = match;
    values.set(key, value.trim());
  }
  return values;
}

function requireKey(
  values: Map<string, string>,
  key: string,
  path: string,
): string {
  const value = values.get(key);
  if (value === undefined || value === "") {
    throw new Error(
      `the record-reset marker ${path} has no \`${key}\` key. platform up prints the by and reason keys, so the marker must carry them. Add a \`${key}:\` line with its value, then rerun platform up.`,
    );
  }
  return value;
}
