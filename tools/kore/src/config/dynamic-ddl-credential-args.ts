import { featureEnabled } from "./features.js";
import type { Environment } from "./types.js";

const dynamicDdlCredentialFlag = "dynamic-ddl-credential";

export function dynamicDdlCredentialArgs(
  environment: Environment,
  component: string,
): string[] {
  if (
    component !== "kore-postgresql-api" ||
    !featureEnabled(environment, dynamicDdlCredentialFlag)
  ) {
    return [];
  }
  return ["--set", "dynamicDdlCredential=true"];
}
