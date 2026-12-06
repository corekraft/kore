import { databaseBackupsFlag, featureEnabled } from "./features.js";
import type { Environment } from "./types.js";

export function databaseBackupsArgs(
  environment: Environment,
  component: string,
): string[] {
  if (
    (component !== "kore-postgresql-api" &&
      component !== "kore-postgresql-rbac") ||
    !featureEnabled(environment, databaseBackupsFlag)
  ) {
    return [];
  }
  return ["--set", "databaseBackups=true"];
}
