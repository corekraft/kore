import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  applicationAdmissionDenyFlag,
  databaseBackupsFlag,
  featureEnabled,
} from "./features.js";
import type { Environment } from "./types.js";

export const admissionDenyValuesFile =
  "infra/environments/common/values/gatekeeper-admission-deny.yaml";

const backupNamespaces = ["kore-backup", "kore-backup-freshness"];

export async function readAdmissionDenyValues(root: string): Promise<string> {
  try {
    return await readFile(join(root, admissionDenyValuesFile), "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return "";
    }
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `cannot read ${admissionDenyValuesFile}: ${reason}. Make that file readable by this user, then rerun the command.`,
    );
  }
}

export function admissionDenyErrors(
  environment: Environment,
  denyValues: string,
): string[] {
  if (
    !featureEnabled(environment, applicationAdmissionDenyFlag) ||
    !featureEnabled(environment, databaseBackupsFlag)
  ) {
    return [];
  }
  const missing = backupNamespaces.filter(
    (name) => !denyValues.includes(`"${name}"`),
  );
  if (missing.length === 0) {
    return [];
  }
  const quoted = missing.map((name) => `"${name}"`).join(" and ");
  return [
    `${environment.name} turns on ${applicationAdmissionDenyFlag} and ${databaseBackupsFlag}, but ${admissionDenyValuesFile} does not name ${quoted} in its exemption list. Add ${quoted} to that list, or turn ${applicationAdmissionDenyFlag} or ${databaseBackupsFlag} off in the ${environment.name} overlay.`,
  ];
}
