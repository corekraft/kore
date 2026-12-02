import { databaseRoleSplitFlag, featureEnabled } from "./features.js";
import type { Environment } from "./types.js";

export function databaseRoleSplitArgs(
  environment: Environment,
  component: string,
): string[] {
  if (
    (component !== "kore-postgresql-api" &&
      component !== "kore-postgresql-rbac") ||
    !featureEnabled(environment, databaseRoleSplitFlag)
  ) {
    return [];
  }
  return ["--set", "databaseRoleSplit=true"];
}
